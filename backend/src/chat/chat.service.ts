import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class ChatService {
  private typingMap = new Map<string, Map<string, { fullName: string; expiresAt: number }>>();
  private presenceMap = new Map<string, number>();

  constructor(private prisma: PrismaService) {}

  async touchPresence(userId: string) {
    const prev = this.presenceMap.get(userId);
    this.presenceMap.set(userId, Date.now());
    if (!prev || Date.now() - prev > 20000) {
      await this.prisma.user
        .updateMany({ where: { id: userId, workStatus: 'OFFLINE' }, data: { workStatus: 'ONLINE' } })
        .catch(() => {});
    }
  }

  getOnlineUserIds(): string[] {
    const now = Date.now();
    const ids: string[] = [];
    for (const [uid, ts] of this.presenceMap.entries()) {
      if (now - ts < 25000) ids.push(uid);
      else this.presenceMap.delete(uid);
    }
    return ids;
  }

  setTyping(roomId: string, userId: string, fullName: string) {
    if (!this.typingMap.has(roomId)) this.typingMap.set(roomId, new Map());
    this.typingMap.get(roomId)!.set(userId, { fullName, expiresAt: Date.now() + 3500 });
  }

  getTyping(roomId: string, excludeUserId: string) {
    const roomMap = this.typingMap.get(roomId);
    if (!roomMap) return [];
    const now = Date.now();
    const active: { userId: string; fullName: string }[] = [];
    for (const [uid, val] of roomMap.entries()) {
      if (val.expiresAt <= now) {
        roomMap.delete(uid);
      } else if (uid !== excludeUserId) {
        active.push({ userId: uid, fullName: val.fullName });
      }
    }
    return active;
  }

  private async ensureMember(roomId: string, userId: string) {
    const m = await this.prisma.chatMember.findUnique({
      where: { roomId_userId: { roomId, userId } },
    });
    if (!m) throw new ForbiddenException('Bạn không thuộc phòng chat này');
  }

  async listRooms(userId: string) {
    return this.prisma.chatRoom.findMany({
      where: { members: { some: { userId } } },
      include: {
        members: {
          include: {
            user: {
              select: { id: true, fullName: true, employeeCode: true, role: true, workStatus: true },
            },
          },
        },
        messages: {
          orderBy: { createdAt: 'desc' },
          take: 1,
          include: { sender: { select: { id: true, fullName: true } } },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async createGroupRoom(creatorId: string, name: string, memberIds: string[]) {
    const uniqueIds = Array.from(new Set([creatorId, ...memberIds]));
    return this.prisma.chatRoom.create({
      data: {
        name,
        type: 'GROUP',
        createdById: creatorId,
        members: {
          create: uniqueIds.map((uid) => ({
            userId: uid,
            role: uid === creatorId ? 'OWNER' : 'MEMBER',
          })),
        },
      },
      include: {
        members: {
          include: {
            user: { select: { id: true, fullName: true, employeeCode: true, workStatus: true } },
          },
        },
      },
    });
  }

  async getOrCreateDirectRoom(userId: string, targetUserId: string) {
    const existing = await this.prisma.chatRoom.findFirst({
      where: {
        type: 'DIRECT',
        AND: [
          { members: { some: { userId } } },
          { members: { some: { userId: targetUserId } } },
        ],
      },
      include: {
        members: {
          include: {
            user: { select: { id: true, fullName: true, employeeCode: true, workStatus: true } },
          },
        },
      },
    });
    if (existing) return existing;

    return this.prisma.chatRoom.create({
      data: {
        type: 'DIRECT',
        createdById: userId,
        members: {
          create: [
            { userId, role: 'MEMBER' },
            { userId: targetUserId, role: 'MEMBER' },
          ],
        },
      },
      include: {
        members: {
          include: {
            user: { select: { id: true, fullName: true, employeeCode: true, workStatus: true } },
          },
        },
      },
    });
  }

  private async attachReplyTo(messages: any[]) {
    const ids = Array.from(new Set(messages.map((m) => m.replyToId).filter(Boolean) as string[]));
    if (ids.length === 0) return messages;
    const refs = await this.prisma.chatMessage.findMany({
      where: { id: { in: ids } },
      select: {
        id: true,
        content: true,
        messageType: true,
        isRecalled: true,
        sender: { select: { id: true, fullName: true } },
      },
    });
    const map = new Map(refs.map((r) => [r.id, r]));
    return messages.map((m) => ({
      ...m,
      replyTo: m.replyToId ? map.get(m.replyToId) || null : null,
    }));
  }

  async listMessages(roomId: string, userId: string, query?: string) {
    await this.ensureMember(roomId, userId);
    const msgs = await this.prisma.chatMessage.findMany({
      where: {
        roomId,
        ...(query ? { content: { contains: query }, isRecalled: false } : {}),
      },
      include: {
        sender: { select: { id: true, fullName: true, employeeCode: true, role: true } },
      },
      orderBy: { createdAt: 'asc' },
      take: 100,
    });
    return this.attachReplyTo(msgs);
  }

  async sendMessage(
    senderId: string,
    dto: {
      roomId: string;
      content: string;
      messageType?: string;
      attachmentUrl?: string;
      attachmentName?: string;
      replyToId?: string;
    },
  ) {
    await this.ensureMember(dto.roomId, senderId);
    const created = await this.prisma.chatMessage.create({
      data: {
        roomId: dto.roomId,
        senderId,
        content: dto.content,
        messageType: dto.messageType || 'TEXT',
        attachmentUrl: dto.attachmentUrl,
        attachmentName: dto.attachmentName,
        replyToId: dto.replyToId,
      },
      include: {
        sender: { select: { id: true, fullName: true, employeeCode: true, role: true } },
      },
    });
    const [withReply] = await this.attachReplyTo([created]);
    return withReply;
  }

  async recallMessage(messageId: string, userId: string) {
    const msg = await this.prisma.chatMessage.findUnique({ where: { id: messageId } });
    if (!msg || msg.senderId !== userId) throw new NotFoundException('Không thể thu hồi tin nhắn này');
    const updated = await this.prisma.chatMessage.update({
      where: { id: messageId },
      data: { isRecalled: true, content: 'Tin nhắn đã được thu hồi' },
      include: { sender: { select: { id: true, fullName: true, employeeCode: true, role: true } } },
    });
    const [withReply] = await this.attachReplyTo([updated]);
    return withReply;
  }

  async toggleReaction(messageId: string, userId: string, emoji: string) {
    const msg = await this.prisma.chatMessage.findUnique({ where: { id: messageId } });
    if (!msg) throw new NotFoundException();
    await this.ensureMember(msg.roomId, userId);
    const reactions: Record<string, string[]> = msg.reactionsJson
      ? JSON.parse(msg.reactionsJson)
      : {};
    const list = reactions[emoji] || [];
    if (list.includes(userId)) {
      reactions[emoji] = list.filter((id) => id !== userId);
      if (reactions[emoji].length === 0) delete reactions[emoji];
    } else {
      reactions[emoji] = [...list, userId];
    }
    return this.prisma.chatMessage.update({
      where: { id: messageId },
      data: { reactionsJson: JSON.stringify(reactions) },
      include: { sender: { select: { id: true, fullName: true, employeeCode: true, role: true } } },
    });
  }

  async updateWorkStatus(userId: string, workStatus: string) {
    return this.prisma.user.update({
      where: { id: userId },
      data: { workStatus },
      select: { id: true, fullName: true, workStatus: true },
    });
  }

  async listAnnouncements(userId: string) {
    const items = await this.prisma.announcement.findMany({
      include: {
        reads: { include: { user: { select: { id: true, fullName: true, employeeCode: true } } } },
      },
      orderBy: { createdAt: 'desc' },
    });
    return items.map((a) => ({
      ...a,
      hasRead: a.reads.some((r) => r.userId === userId),
      readCount: a.reads.length,
    }));
  }

  async createAnnouncement(createdById: string, dto: { title: string; content: string; isMandatory?: boolean }) {
    return this.prisma.announcement.create({
      data: { ...dto, isMandatory: dto.isMandatory ?? true, createdById },
    });
  }

  async markAnnouncementRead(announcementId: string, userId: string) {
    return this.prisma.announcementRead.upsert({
      where: { announcementId_userId: { announcementId, userId } },
      update: {},
      create: { announcementId, userId },
    });
  }

  async syncState(userId: string, roomId?: string) {
    await this.touchPresence(userId);
    const onlineIds = new Set(this.getOnlineUserIds());
    const rooms = await this.listRooms(userId);
    for (const r of rooms) {
      for (const m of r.members || []) {
        if (m.user && m.user.workStatus === 'OFFLINE' && onlineIds.has(m.user.id)) {
          m.user.workStatus = 'ONLINE';
        }
      }
    }

    let messages: any[] | null = null;
    let typingUsers: { userId: string; fullName: string }[] = [];
    if (roomId) {
      try {
        messages = await this.listMessages(roomId, userId);
        typingUsers = this.getTyping(roomId, userId);
      } catch {
        messages = null;
      }
    }

    const since = new Date(Date.now() - 15000);
    const roomIds = rooms.map((r) => r.id);
    const latestIncoming =
      roomIds.length > 0
        ? await this.prisma.chatMessage.findFirst({
            where: {
              roomId: { in: roomIds },
              senderId: { not: userId },
              createdAt: { gte: since },
            },
            include: { sender: { select: { id: true, fullName: true } } },
            orderBy: { createdAt: 'desc' },
          })
        : null;

    return {
      rooms,
      messages,
      typingUsers,
      onlineUserIds: Array.from(onlineIds),
      latestIncoming,
    };
  }
}
