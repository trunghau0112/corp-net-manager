import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import * as jwt from 'jsonwebtoken';
import { ChatService } from './chat.service';

@WebSocketGateway({ cors: { origin: '*' } })
export class ChatGateway implements OnGatewayConnection {
  @WebSocketServer()
  server: Server;

  constructor(private chatService: ChatService) {}

  handleConnection(client: Socket) {
    const token = client.handshake.auth?.token;
    if (token) {
      try {
        const payload: any = jwt.verify(
          token,
          process.env.JWT_SECRET || 'lan_hr_super_secret_key_change_in_prod',
        );
        client.data.userId = payload.sub;
        client.join(`user:${payload.sub}`);
      } catch {
        // Ignore invalid token on socket
      }
    }
  }

  @SubscribeMessage('join_room')
  handleJoinRoom(@ConnectedSocket() client: Socket, @MessageBody() data: { roomId: string }) {
    client.join(`room:${data.roomId}`);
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
    this.server.to(`room:${data.roomId}`).emit('new_message', msg);
    return msg;
  }

  @SubscribeMessage('typing')
  handleTyping(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { roomId: string; fullName: string },
  ) {
    client.to(`room:${data.roomId}`).emit('user_typing', data);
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

  @SubscribeMessage('remote_request')
  handleRemoteRequest(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { targetUserId: string; sessionId: string; itName: string; ticketTitle?: string },
  ) {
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
    const targetRoom = data.toAgent ? `agent:${data.toUserId}` : `user:${data.toUserId}`;
    this.server.to(targetRoom).emit('remote_signal', {
      fromUserId: client.data.userId,
      sessionId: data.sessionId,
      signal: data.signal,
    });
  }

  @SubscribeMessage('remote_input')
  handleRemoteInput(
    @ConnectedSocket() _client: Socket,
    @MessageBody() data: { targetUserId: string; sessionId: string; input: any },
  ) {
    this.server.to(`agent:${data.targetUserId}`).emit('remote_input', data);
  }

  @SubscribeMessage('remote_stop')
  handleRemoteStop(
    @ConnectedSocket() _client: Socket,
    @MessageBody() data: { toUserId: string; toAgent?: boolean; sessionId: string },
  ) {
    const targetRoom = data.toAgent ? `agent:${data.toUserId}` : `user:${data.toUserId}`;
    this.server.to(targetRoom).emit('remote_stop', data);
  }
}
