import { Injectable, NotFoundException } from '@nestjs/common';
import * as dgram from 'dgram';
import * as os from 'os';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class DevicesService {
  constructor(private prisma: PrismaService) {}

  async listDevices() {
    return this.prisma.device.findMany({
      include: { user: { select: { id: true, fullName: true, employeeCode: true, workStatus: true, department: true } } },
      orderBy: { lastSeenAt: 'desc' },
    });
  }

  async toggleDeviceLock(id: string, isLocked: boolean) {
    return this.prisma.device.update({ where: { id }, data: { isLocked } });
  }

  async unbindDevice(id: string) {
    return this.prisma.device.update({ where: { id }, data: { userId: null } });
  }

  async listDeviceChangeRequests() {
    return this.prisma.deviceChangeRequest.findMany({
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
  }

  async reviewDeviceChange(id: string, reviewerId: string, approve: boolean) {
    const req = await this.prisma.deviceChangeRequest.findUnique({ where: { id } });
    if (!req) throw new NotFoundException();

    if (approve) {
      await this.prisma.device.upsert({
        where: { hardwareUuid: req.hardwareUuid },
        update: { userId: req.userId, lastIp: req.ipAddress, isApproved: true, isLocked: false },
        create: {
          userId: req.userId,
          hardwareUuid: req.hardwareUuid,
          hostname: req.hostname,
          macAddresses: req.macAddresses,
          lastIp: req.ipAddress,
          isApproved: true,
        },
      });
    }

    return this.prisma.deviceChangeRequest.update({
      where: { id },
      data: {
        status: approve ? 'APPROVED' : 'REJECTED',
        reviewedById: reviewerId,
        reviewedAt: new Date(),
      },
    });
  }

  async sendWakeOnLan(deviceId: string) {
    const device = await this.prisma.device.findUnique({ where: { id: deviceId } });
    if (!device) throw new NotFoundException('Không tìm thấy thiết bị');

    const macs: string[] = JSON.parse(device.macAddresses || '[]');
    if (!macs.length) {
      return { success: false, message: 'Thiết bị chưa có địa chỉ MAC' };
    }

    const macClean = macs[0].replace(/[^0-9A-Fa-f]/g, '');
    if (macClean.length !== 12) {
      return { success: false, message: `MAC không hợp lệ: ${macs[0]}` };
    }

    const macBuf = Buffer.from(macClean, 'hex');
    const magicPacket = Buffer.alloc(6 + 16 * 6, 0xff);
    for (let i = 0; i < 16; i++) {
      macBuf.copy(magicPacket, 6 + i * 6);
    }

    await new Promise<void>((resolve, reject) => {
      const socket = dgram.createSocket('udp4');
      socket.once('error', (err) => {
        socket.close();
        reject(err);
      });
      socket.bind(() => {
        socket.setBroadcast(true);
        socket.send(magicPacket, 0, magicPacket.length, 9, '255.255.255.255', (err) => {
          socket.close();
          if (err) reject(err);
          else resolve();
        });
      });
    });

    return { success: true, message: `Đã gửi gói Wake-on-LAN tới ${device.hostname} (${macs[0]})` };
  }

  async listTickets(currentUser: any) {
    const where: any = {};
    if (!['IT_HELPDESK', 'SUPER_ADMIN'].includes(currentUser.role)) {
      where.userId = currentUser.id;
    }
    return this.prisma.itTicket.findMany({
      where,
      include: {
        user: { select: { id: true, fullName: true, employeeCode: true, department: true } },
        assignedTo: { select: { id: true, fullName: true, employeeCode: true } },
        comments: {
          include: { user: { select: { id: true, fullName: true, role: true } } },
          orderBy: { createdAt: 'asc' },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async createTicket(userId: string, dto: { title: string; description: string; priority?: string; deviceId?: string }) {
    return this.prisma.itTicket.create({
      data: {
        userId,
        title: dto.title,
        description: dto.description,
        priority: dto.priority || 'MEDIUM',
        deviceId: dto.deviceId || null,
      },
      include: {
        user: { select: { id: true, fullName: true, employeeCode: true, department: true } },
        assignedTo: { select: { id: true, fullName: true, employeeCode: true } },
        comments: {
          include: { user: { select: { id: true, fullName: true, role: true } } },
          orderBy: { createdAt: 'asc' },
        },
      },
    });
  }

  async claimTicket(id: string, itUserId: string) {
    return this.prisma.itTicket.update({
      where: { id },
      data: { assignedToId: itUserId, status: 'IN_PROGRESS' },
      include: {
        user: { select: { id: true, fullName: true, employeeCode: true, department: true } },
        assignedTo: { select: { id: true, fullName: true, employeeCode: true } },
        comments: {
          include: { user: { select: { id: true, fullName: true, role: true } } },
          orderBy: { createdAt: 'asc' },
        },
      },
    });
  }

  async addTicketComment(ticketId: string, userId: string, content: string) {
    await this.prisma.itTicketComment.create({
      data: { ticketId, userId, content },
    });
    return this.prisma.itTicket.findUnique({
      where: { id: ticketId },
      include: {
        user: { select: { id: true, fullName: true, employeeCode: true, department: true } },
        assignedTo: { select: { id: true, fullName: true, employeeCode: true } },
        comments: {
          include: { user: { select: { id: true, fullName: true, role: true } } },
          orderBy: { createdAt: 'asc' },
        },
      },
    });
  }

  async updateTicketStatus(id: string, status: string, assignedToId?: string) {
    return this.prisma.itTicket.update({
      where: { id },
      data: {
        status,
        ...(assignedToId ? { assignedToId } : {}),
        ...(status === 'RESOLVED' ? { resolvedAt: new Date() } : {}),
      },
      include: {
        user: { select: { id: true, fullName: true, employeeCode: true, department: true } },
        assignedTo: { select: { id: true, fullName: true, employeeCode: true } },
        comments: {
          include: { user: { select: { id: true, fullName: true, role: true } } },
          orderBy: { createdAt: 'asc' },
        },
      },
    });
  }

  async deleteTicket(id: string, currentUser: any) {
    const ticket = await this.prisma.itTicket.findUnique({ where: { id } });
    if (!ticket) throw new NotFoundException('Không tìm thấy Ticket');
    if (
      ticket.userId !== currentUser.id &&
      !['IT_HELPDESK', 'SUPER_ADMIN'].includes(currentUser.role)
    ) {
      throw new NotFoundException('Không có quyền xóa Ticket này');
    }
    await this.prisma.itTicketComment.deleteMany({ where: { ticketId: id } });
    await this.prisma.itTicket.delete({ where: { id } });
    return { success: true };
  }

  async listAssets() {
    return this.prisma.asset.findMany({
      include: { assignedTo: { select: { id: true, fullName: true, employeeCode: true } } },
      orderBy: { code: 'asc' },
    });
  }

  async createAsset(dto: { code: string; name: string; category: string; serialNumber?: string; assignedToId?: string }) {
    return this.prisma.asset.create({
      data: {
        ...dto,
        assignedAt: dto.assignedToId ? new Date() : null,
        status: dto.assignedToId ? 'IN_USE' : 'AVAILABLE',
      },
    });
  }

  async getSettings() {
    const rows = await this.prisma.systemSetting.findMany();
    return Object.fromEntries(rows.map((r) => [r.key, r.value]));
  }

  async updateSetting(key: string, value: string) {
    return this.prisma.systemSetting.upsert({
      where: { key },
      update: { value },
      create: { key, value },
    });
  }

  getServerHealth() {
    const totalMem = os.totalmem();
    const freeMem = os.freemem();
    return {
      hostname: os.hostname(),
      platform: os.platform(),
      uptimeSeconds: Math.floor(os.uptime()),
      memoryUsedPercent: Math.round(((totalMem - freeMem) / totalMem) * 100),
      totalMemGb: (totalMem / 1024 ** 3).toFixed(1),
      freeMemGb: (freeMem / 1024 ** 3).toFixed(1),
      cpus: os.cpus().length,
    };
  }
}
