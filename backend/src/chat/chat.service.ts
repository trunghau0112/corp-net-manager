import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class ChatService {
  constructor(private prisma: PrismaService) {}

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
}
