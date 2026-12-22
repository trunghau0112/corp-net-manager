import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { OnModuleInit } from '@nestjs/common';
import { Server, Socket } from 'socket.io';
import * as jwt from 'jsonwebtoken';
import { ChatService } from './chat.service';
import { PrismaService } from '../prisma/prisma.service';

@WebSocketGateway({ cors: { origin: '*' } })
export class ChatGateway implements OnGatewayConnection, OnGatewayDisconnect, OnModuleInit {
  @WebSocketServer()
  server: Server;

  private onlineSockets = new Map<string, Set<string>>();
  private disconnectTimers = new Map<string, NodeJS.Timeout>();

  constructor(
    private chatService: ChatService,
    private prisma: PrismaService,
  ) {}

  async onModuleInit() {
    await this.prisma.user
      .updateMany({ where: { workStatus: 'ONLINE' }, data: { workStatus: 'OFFLINE' } })
      .catch(() => {});
  }

  async handleConnection(client: Socket) {
    const token = client.handshake.auth?.token;
    if (token) {
      try {
        const payload: any = jwt.verify(
          token,
          process.env.JWT_SECRET || 'lan_hr_super_secret_key_change_in_prod',
        );
        const userId = payload.sub;
        client.data.userId = userId;
        client.join(`user:${userId}`);

        // Auto-join all chat rooms this user belongs to so messages arrive immediately
        const memberships = await this.prisma.chatMember.findMany({
          where: { userId },
          select: { roomId: true },
        });
        for (const m of memberships) {
          client.join(`room:${m.roomId}`);
        }

        if (this.disconnectTimers.has(userId)) {
          clearTimeout(this.disconnectTimers.get(userId)!);
          this.disconnectTimers.delete(userId);
        }
        if (!this.onlineSockets.has(userId)) {
          this.onlineSockets.set(userId, new Set());
        }
        this.onlineSockets.get(userId)!.add(client.id);

        const user = await this.prisma.user.findUnique({ where: { id: userId } });
        if (user && user.workStatus === 'OFFLINE') {
          await this.prisma.user.update({ where: { id: userId }, data: { workStatus: 'ONLINE' } });
          this.server.emit('user_status_changed', { userId, workStatus: 'ONLINE' });
        }
      } catch {
        // Ignore invalid token on socket
      }
    }
  }

  async handleDisconnect(client: Socket) {
    const userId = client.data.userId;
    if (!userId) return;
    const set = this.onlineSockets.get(userId);
    if (set) {
      set.delete(client.id);
      if (set.size === 0) {
        this.onlineSockets.delete(userId);
        const timer = setTimeout(async () => {
          this.disconnectTimers.delete(userId);
          if (this.onlineSockets.has(userId)) return;
          await this.prisma.user
            .update({ where: { id: userId }, data: { workStatus: 'OFFLINE' } })
            .catch(() => {});
          this.server.emit('user_status_changed', { userId, workStatus: 'OFFLINE' });
        }, 3000);
        this.disconnectTimers.set(userId, timer);
      }
    }
  }

  @SubscribeMessage('join_room')
  async handleJoinRoom(@ConnectedSocket() client: Socket, @MessageBody() data: { roomId: string }) {
    const userId = client.data.userId;
    if (!userId || !data?.roomId) return;
    const member = await this.prisma.chatMember.findUnique({
      where: { roomId_userId: { roomId: data.roomId, userId } },
    });
    if (member) {
      client.join(`room:${data.roomId}`);
    }
  }

  async emitNewMessageToRoom(roomId: string, msg: any) {
    this.server.to(`room:${roomId}`).emit('new_message', msg);
    const members = await this.prisma.chatMember.findMany({
      where: { roomId },
      select: { userId: true },
    });
    for (const m of members) {
      this.server.in(`user:${m.userId}`).socketsJoin(`room:${roomId}`);
      if (m.userId !== msg?.senderId) {
        this.server.to(`user:${m.userId}`).emit('new_message', msg);
      }
    }
  }

  @SubscribeMessage('send_message')
  async handleSendMessage(
    @ConnectedSocket() client: Socket,
    @MessageBody()
    data: {
      roomId: string;
      content: string;
      messageType?: string;
      attachmentUrl?: string;
      attachmentName?: string;
      replyToId?: string;
    },
  ) {
    const userId = client.data.userId;
    if (!userId) return;
    const msg = await this.chatService.sendMessage(userId, data);
    await this.emitNewMessageToRoom(data.roomId, msg);
    return msg;
  }

  @SubscribeMessage('typing')
  handleTyping(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { roomId: string; fullName: string },
  ) {
    if (!client.data.userId || !data?.roomId) return;
    client.to(`room:${data.roomId}`).emit('user_typing', {
      roomId: data.roomId,
      userId: client.data.userId,
      fullName: data.fullName,
    });
  }

  // --- Remote IT Support (Consent-First WebRTC Signaling & Input) ---
  @SubscribeMessage('remote_register_agent')
  handleRegisterAgent(@ConnectedSocket() client: Socket) {
    if (client.data.userId) {
      client.join(`agent:${client.data.userId}`);
    }
  }

  @SubscribeMessage('qr_login_watch')
  handleQrLoginWatch(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { sessionToken: string },
  ) {
    if (data?.sessionToken) {
      client.join(`qrlogin:${data.sessionToken}`);
    }
  }

  private async isItOrAdmin(userId?: string): Promise<boolean> {
    if (!userId) return false;
    const u = await this.prisma.user.findUnique({ where: { id: userId }, select: { role: true, isActive: true } });
    return Boolean(u?.isActive && ['IT_HELPDESK', 'SUPER_ADMIN'].includes(u.role));
  }

  @SubscribeMessage('remote_request')
  async handleRemoteRequest(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { targetUserId: string; sessionId: string; itName: string; ticketTitle?: string },
  ) {
    if (!(await this.isItOrAdmin(client.data.userId))) return;
    this.server.to(`agent:${data.targetUserId}`).emit('remote_request', {
      ...data,
      itUserId: client.data.userId,
    });
  }

  @SubscribeMessage('remote_consent')
  handleRemoteConsent(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { itUserId: string; sessionId: string; accepted: boolean },
  ) {
    if (!client.data.userId) return;
    this.server.to(`user:${data.itUserId}`).emit('remote_consent', {
      ...data,
      targetUserId: client.data.userId,
    });
  }

  @SubscribeMessage('remote_signal')
  handleRemoteSignal(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { toUserId: string; toAgent?: boolean; sessionId: string; signal: any },
  ) {
    if (!client.data.userId) return;
    const targetRoom = data.toAgent ? `agent:${data.toUserId}` : `user:${data.toUserId}`;
    this.server.to(targetRoom).emit('remote_signal', {
      fromUserId: client.data.userId,
      sessionId: data.sessionId,
      signal: data.signal,
    });
  }

  @SubscribeMessage('remote_input')
  async handleRemoteInput(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { targetUserId: string; sessionId: string; input: any },
  ) {
    if (!(await this.isItOrAdmin(client.data.userId))) return;
    this.server.to(`agent:${data.targetUserId}`).emit('remote_input', data);
  }

  @SubscribeMessage('remote_stop')
  handleRemoteStop(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { toUserId: string; toAgent?: boolean; sessionId: string },
  ) {
    if (!client.data.userId) return;
    const targetRoom = data.toAgent ? `agent:${data.toUserId}` : `user:${data.toUserId}`;
    this.server.to(targetRoom).emit('remote_stop', data);
  }
}
