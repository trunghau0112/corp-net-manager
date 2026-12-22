import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import * as crypto from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { isLanIp } from '../auth/auth.guard';
import { ChatGateway } from '../chat/chat.gateway';

function todayStr(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

@Injectable()
export class AttendanceService {
  constructor(
    private prisma: PrismaService,
    @Optional() private chatGateway?: ChatGateway,
  ) {}

  async createQrChallenge(
    user: any,
    dto: { hardwareUuid: string; hostname: string; macAddresses: string[] },
    clientIp: string,
  ) {
    if (!isLanIp(clientIp)) {
      throw new ForbiddenException(
        'Không thể Check-in văn phòng từ ngoài mạng LAN công ty. Nếu đang công tác/WFH, vui lòng gửi đơn xin phép.',
      );
    }

    // Register or verify PC/Laptop Hardware Binding
    let device = await this.prisma.device.findUnique({
      where: { hardwareUuid: dto.hardwareUuid },
    });

    if (!device) {
      // Auto-bind if user has no device yet; otherwise create a device-change request
      const existingUserDevice = await this.prisma.device.findFirst({
        where: { userId: user.id },
      });
      if (existingUserDevice) {
        await this.prisma.deviceChangeRequest.create({
          data: {
            userId: user.id,
            hardwareUuid: dto.hardwareUuid,
            hostname: dto.hostname,
            macAddresses: JSON.stringify(dto.macAddresses || []),
            ipAddress: clientIp,
            status: 'PENDING',
          },
        });
        throw new ForbiddenException(
          'Phát hiện máy tính mới lạ! Yêu cầu đổi máy đã được gửi tới IT/Quản lý để duyệt 1 chạm.',
        );
      }
      device = await this.prisma.device.create({
        data: {
          userId: user.id,
          hardwareUuid: dto.hardwareUuid,
          hostname: dto.hostname,
          macAddresses: JSON.stringify(dto.macAddresses || []),
          lastIp: clientIp,
          isApproved: true,
        },
      });
    } else {
      if (device.isLocked) {
        throw new ForbiddenException('Thiết bị này đang bị khóa bởi IT Admin');
      }
      if (device.userId && device.userId !== user.id) {
        throw new ForbiddenException(
          `Máy tính này đang được gắn cho nhân viên khác. Không thể Check-in giùm trên cùng 1 máy.`,
        );
      }
      // Update latest IP & MACs (handles Laptop switching between LAN cable & Office WiFi)
      const mergedMacs = Array.from(
        new Set([...(JSON.parse(device.macAddresses || '[]') as string[]), ...(dto.macAddresses || [])]),
      );
      await this.prisma.device.update({
        where: { id: device.id },
        data: { lastIp: clientIp, lastSeenAt: new Date(), macAddresses: JSON.stringify(mergedMacs) },
      });
    }

    // Check 1 PC = 1 User per shift today
    const today = todayStr();
    const otherUserOnSameDevice = await this.prisma.attendanceLog.findFirst({
      where: {
        date: today,
        deviceId: device.id,
        userId: { not: user.id },
      },
    });
    if (otherUserOnSameDevice) {
      throw new ForbiddenException(
        'Máy tính này đã được dùng để Check-in cho một nhân viên khác trong hôm nay.',
      );
    }

    const token = crypto.randomBytes(24).toString('hex');
    const expiresAt = new Date(Date.now() + 30 * 1000); // 30 seconds dynamic QR

    await this.prisma.qrCheckinChallenge.create({
      data: {
        token,
        userId: user.id,
        deviceId: device.id,
        ipAddress: clientIp,
        expiresAt,
      },
    });

    return {
      qrToken: token,
      expiresAt,
      deviceId: device.id,
      hostname: device.hostname,
    };
  }

  async verifyQrChallenge(
    token: string,
    mobileUser: any,
    mobileDeviceId: string | undefined,
    clientIp: string,
  ) {
    if (!isLanIp(clientIp)) {
      throw new ForbiddenException(
        'Điện thoại phải đang kết nối Wifi mạng LAN công ty mới có thể quét QR Check-in.',
      );
    }

    const challenge = await this.prisma.qrCheckinChallenge.findUnique({ where: { token } });
    if (!challenge) throw new NotFoundException('Mã QR không hợp lệ');
    if (challenge.usedAt) throw new BadRequestException('Mã QR này đã được sử dụng');
    if (challenge.expiresAt < new Date()) {
      throw new BadRequestException('Mã QR đã hết hạn (30 giây). Vui lòng quét lại mã mới trên PC.');
    }
    if (challenge.userId !== mobileUser.id) {
      throw new ForbiddenException('Bạn không thể dùng điện thoại của mình để quét Check-in cho người khác!');
    }
    if (mobileUser.mobileDeviceId && mobileDeviceId && mobileUser.mobileDeviceId !== mobileDeviceId) {
      throw new ForbiddenException('Thiết bị điện thoại không khớp với thiết bị đã đăng ký chính chủ.');
    }

    await this.prisma.qrCheckinChallenge.update({
      where: { id: challenge.id },
      data: { usedAt: new Date() },
    });

    return this.recordOfficeCheckIn(mobileUser, challenge.deviceId, challenge.ipAddress);
  }

  async directPcCheckIn(
    user: any,
    dto: { hardwareUuid: string; hostname: string; macAddresses: string[] },
    clientIp: string,
  ) {
    if (!isLanIp(clientIp)) {
      throw new ForbiddenException(
        'Không thể Check-in văn phòng từ ngoài mạng LAN công ty.',
      );
    }

    let device = await this.prisma.device.findUnique({
      where: { hardwareUuid: dto.hardwareUuid },
    });

    if (!device) {
      device = await this.prisma.device.create({
        data: {
          userId: user.id,
          hardwareUuid: dto.hardwareUuid,
          hostname: dto.hostname,
          macAddresses: JSON.stringify(dto.macAddresses || []),
          lastIp: clientIp,
          isApproved: true,
        },
      });
    } else {
      if (device.isLocked) {
        throw new ForbiddenException('Thiết bị này đang bị khóa bởi IT Admin');
      }
      if (device.userId && device.userId !== user.id) {
        throw new ForbiddenException(
          'Máy tính này đang được gắn cho nhân viên khác. Không thể Check-in giùm trên cùng 1 máy.',
        );
      }
      await this.prisma.device.update({
        where: { id: device.id },
        data: { lastIp: clientIp, lastSeenAt: new Date() },
      });
    }

    const log = await this.recordOfficeCheckIn(user, device.id, clientIp);
    return { log, device };
  }

  async recordOfficeCheckIn(user: any, deviceId: string, ipAddress: string) {
    const today = todayStr();
    const now = new Date();
    const shift = user.shift || { startTime: '08:30', graceMinutes: 10 };
    const [hh, mm] = String(shift.startTime).split(':').map(Number);
    const shiftStart = new Date(now);
    shiftStart.setHours(hh, mm, 0, 0);

    const diffMin = Math.floor((now.getTime() - shiftStart.getTime()) / 60000);
    const lateMinutes = diffMin > (shift.graceMinutes ?? 10) ? diffMin : 0;
    const status = lateMinutes > 0 ? 'LATE' : 'PRESENT';

    const log = await this.prisma.attendanceLog.upsert({
      where: { userId_date: { userId: user.id, date: today } },
      update: {
        checkOutAt: null,
        isAutoCheckout: false,
        needsConfirmation: false,
        deviceId,
        ipAddress,
      },
      create: {
        userId: user.id,
        date: today,
        checkInAt: now,
        source: 'PC_LAN_QR',
        status,
        lateMinutes,
        deviceId,
        ipAddress,
      },
    });

    await this.prisma.user.update({
      where: { id: user.id },
      data: { workStatus: 'ONLINE' },
    });
    this.chatGateway?.server?.emit('attendance_updated', { userId: user.id, date: today });

    return log;
  }

  async checkOut(userId: string) {
    const today = todayStr();
    const log = await this.prisma.attendanceLog.findUnique({
      where: { userId_date: { userId, date: today } },
    });
    if (!log || !log.checkInAt) {
      throw new BadRequestException('Bạn chưa Check-in hôm nay');
    }
    const updated = await this.prisma.attendanceLog.update({
      where: { id: log.id },
      data: { checkOutAt: new Date(), isAutoCheckout: false, needsConfirmation: false },
    });
    await this.prisma.user.update({
      where: { id: userId },
      data: { workStatus: 'OFFLINE' },
    });
    this.chatGateway?.server?.emit('attendance_updated', { userId, date: today });
    return updated;
  }

  async confirmAutoCheckout(logId: string, userId: string) {
    const log = await this.prisma.attendanceLog.findUnique({ where: { id: logId } });
    if (!log || log.userId !== userId) throw new NotFoundException();
    return this.prisma.attendanceLog.update({
      where: { id: logId },
      data: { needsConfirmation: false },
    });
  }

  async listAttendanceLogs(currentUser: any, month?: number, year?: number) {
    const now = new Date();
    const m = month || now.getMonth() + 1;
    const y = year || now.getFullYear();
    const prefix = `${y}-${String(m).padStart(2, '0')}`;

    const where: any = { date: { startsWith: prefix } };
    if (['HR', 'SUPER_ADMIN'].includes(currentUser.role)) {
      // Full company scope
    } else if (currentUser.role === 'LEADER') {
      where.user = { departmentId: currentUser.departmentId };
    } else {
      where.userId = currentUser.id;
    }

    return this.prisma.attendanceLog.findMany({
      where,
      include: { user: { select: { id: true, fullName: true, employeeCode: true, department: true } } },
      orderBy: [{ date: 'desc' }, { checkInAt: 'desc' }],
    });
  }

  async recordSaleVisit(
    userId: string,
    dto: {
      clientName: string;
      note?: string;
      latitude: number;
      longitude: number;
      addressText?: string;
      photoPath: string;
    },
  ) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (user?.role === 'FIELD_SALE' && !user.allowExternalAccess) {
      throw new ForbiddenException(
        'Bạn chưa được Leader duyệt đơn "Xin đi gặp khách hàng" để kích hoạt Check-in 4G/5G.',
      );
    }
    const clientName = String(dto.clientName || '').trim();
    if (!clientName) {
      throw new BadRequestException('Vui lòng nhập tên khách hàng / công ty');
    }
    const lat = Number(dto.latitude);
    const lng = Number(dto.longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      throw new BadRequestException('Tọa độ GPS không hợp lệ');
    }
    if (!dto.photoPath) {
      throw new BadRequestException('Vui lòng chụp ảnh hiện trường có đóng dấu GPS');
    }

    const visit = await this.prisma.saleVisitCheckin.create({
      data: {
        userId,
        clientName,
        note: dto.note,
        latitude: lat,
        longitude: lng,
        addressText: dto.addressText,
        photoPath: dto.photoPath,
      },
      include: { user: { select: { id: true, fullName: true, employeeCode: true } } },
    });

    // Auto-revert FIELD_SALE back to LAN-only after completing field check-in
    await this.prisma.user.update({
      where: { id: userId },
      data: {
        workStatus: 'CLIENT_VISIT',
        ...(user?.role === 'FIELD_SALE' ? { allowExternalAccess: false } : {}),
      },
    });
    return visit;
  }

  async listSaleVisits(currentUser: any, date?: string) {
    const where: any = {};
    if (['HR', 'SUPER_ADMIN'].includes(currentUser.role)) {
      // Full company scope
    } else if (currentUser.role === 'LEADER') {
      where.user = { departmentId: currentUser.departmentId };
    } else {
      where.userId = currentUser.id;
    }
    if (date) {
      const start = new Date(`${date}T00:00:00`);
      const end = new Date(`${date}T23:59:59`);
      if (Number.isNaN(start.getTime())) {
        throw new BadRequestException('Định dạng ngày không hợp lệ (YYYY-MM-DD)');
      }
      where.checkedInAt = { gte: start, lte: end };
    }
    return this.prisma.saleVisitCheckin.findMany({
      where,
      include: { user: { select: { id: true, fullName: true, employeeCode: true, department: true } } },
      orderBy: { checkedInAt: 'desc' },
      take: 100,
    });
  }
}
