import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  OnModuleInit,
  UnauthorizedException,
} from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import * as crypto from 'crypto';
import * as jwt from 'jsonwebtoken';
import { PrismaService } from '../prisma/prisma.service';
import { isLanIp } from './auth.guard';

@Injectable()
export class AuthService implements OnModuleInit {
  constructor(private prisma: PrismaService) {}

  async onModuleInit() {
    try {
      const count = await this.prisma.user.count();
      if (count > 0) return;

      const passwordHash = await bcrypt.hash('123456', 10);
      const defaultSettings = [
        { key: 'enable_idle_tracking', value: 'false' },
        { key: 'grace_period_minutes', value: '10' },
        { key: 'monthly_late_quota', value: '3' },
        { key: 'company_name', value: 'Công ty TNHH Xuân Thu Toàn Phát' },
        { key: 'it_exit_pin', value: '889900' },
      ];
      for (const s of defaultSettings) {
        await this.prisma.systemSetting.upsert({ where: { key: s.key }, update: {}, create: s });
      }

      await this.prisma.shift.upsert({
        where: { id: 'shift-main' },
        update: {},
        create: { id: 'shift-main', name: 'Ca hành chính', startTime: '08:30', endTime: '17:30', graceMinutes: 10 },
      });

      const deptIT = await this.prisma.department.upsert({
        where: { code: 'IT' },
        update: {},
        create: { name: 'Phòng Công Nghệ / IT', code: 'IT' },
      });
      const deptHR = await this.prisma.department.upsert({
        where: { code: 'HR' },
        update: {},
        create: { name: 'Phòng Nhân Sự', code: 'HR' },
      });
      await this.prisma.department.upsert({
        where: { code: 'VP37D39' },
        update: {},
        create: { name: 'VP 37D39 -> Mr. Trung Hậu', code: 'VP37D39' },
      });

      const admin = await this.prisma.user.create({
        data: {
          employeeCode: '80001',
          username: 'admin',
          passwordHash,
          fullName: 'Dev Super Admin',
          role: 'SUPER_ADMIN',
          departmentId: deptIT.id,
          shiftId: 'shift-main',
          allowExternalAccess: true,
        },
      });
      const helpdesk = await this.prisma.user.create({
        data: {
          employeeCode: '80002',
          username: 'helpdesk',
          passwordHash,
          fullName: 'Kỹ Thuật IT Helpdesk',
          role: 'IT_HELPDESK',
          departmentId: deptIT.id,
          shiftId: 'shift-main',
          allowExternalAccess: true,
        },
      });
      const hr = await this.prisma.user.create({
        data: {
          employeeCode: '80003',
          username: 'hr',
          passwordHash,
          fullName: 'Quản Lý Nhân Sự (HR)',
          role: 'HR',
          departmentId: deptHR.id,
          shiftId: 'shift-main',
          allowExternalAccess: true,
        },
      });

      await this.prisma.chatRoom.create({
        data: {
          type: 'GROUP',
          name: 'Toàn Công Ty',
          createdById: admin.id,
          members: {
            create: [
              { userId: admin.id, role: 'ADMIN' },
              { userId: helpdesk.id, role: 'MEMBER' },
              { userId: hr.id, role: 'MEMBER' },
            ],
          },
        },
      });
      console.log('[Auto-Seed] Initialized default admin / helpdesk / hr accounts (password: 123456)');
    } catch (err) {
      console.error('[Auto-Seed] Error:', err);
    }
  }

  async login(
    username: string,
    password: string,
    clientIp: string,
    mobileDeviceId?: string,
  ) {
    const cleanInput = String(username || '').trim();
    const user = await this.prisma.user.findFirst({
      where: {
        OR: [
          { username: cleanInput.toLowerCase() },
          { employeeCode: cleanInput },
        ],
      },
      include: { department: true, shift: true },
    });
    if (!user) {
      throw new UnauthorizedException('Sai tên đăng nhập hoặc Mã nhân viên không tồn tại');
    }
    if (!user.isActive || user.offboardedAt) {
      throw new UnauthorizedException('Tài khoản này đã bị khóa hoặc đã nghỉ việc');
    }

    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) {
      throw new UnauthorizedException('Mật khẩu không chính xác');
    }

    if (!isLanIp(clientIp) && !user.allowExternalAccess) {
      throw new ForbiddenException(
        'Tài khoản nhân viên văn phòng chỉ được phép đăng nhập từ mạng LAN công ty',
      );
    }

    // Bind mobile device ID on first mobile login to enforce 1 Phone = 1 User for STAFF & FIELD_SALE
    if (mobileDeviceId && ['STAFF', 'FIELD_SALE'].includes(user.role)) {
      if (user.mobileDeviceId && user.mobileDeviceId !== mobileDeviceId) {
        throw new ForbiddenException(
          'Tài khoản này đã gắn với một thiết bị điện thoại khác. Vui lòng liên hệ IT để đổi thiết bị.',
        );
      }
      if (!user.mobileDeviceId) {
        const conflict = await this.prisma.user.findFirst({
          where: { mobileDeviceId, id: { not: user.id } },
        });
        if (conflict) {
          throw new ForbiddenException(
            'Thiết bị điện thoại này đã được gắn cho nhân viên khác (1 điện thoại = 1 nhân viên).',
          );
        }
        await this.prisma.user.update({
          where: { id: user.id },
          data: { mobileDeviceId },
        });
      }
    }

    await this.prisma.auditLog.create({
      data: {
        actorId: user.id,
        action: 'LOGIN',
        targetType: 'USER',
        targetId: user.id,
        ipAddress: clientIp,
        detailsJson: JSON.stringify({ mobileDeviceId: mobileDeviceId || null }),
      },
    });

    const token = jwt.sign(
      { sub: user.id, role: user.role, username: user.username },
      process.env.JWT_SECRET || 'lan_hr_super_secret_key_change_in_prod',
      { expiresIn: '7d' },
    );

    const { passwordHash, lastPlainPassword, ...safeUser } = user;
    return { token, user: safeUser };
  }

  async changePassword(userId: string, oldPassword: string, newPassword: string) {
    if (!newPassword || newPassword.length < 6) {
      throw new BadRequestException('Mật khẩu mới phải có ít nhất 6 ký tự');
    }
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException('Không tìm thấy nhân viên');

    const valid = await bcrypt.compare(oldPassword, user.passwordHash);
    if (!valid) {
      throw new BadRequestException('Mật khẩu hiện tại không đúng');
    }
    const passwordHash = await bcrypt.hash(newPassword, 10);
    await this.prisma.user.update({
      where: { id: userId },
      data: { passwordHash, lastPlainPassword: newPassword, mustChangePassword: false },
    });
    return { success: true, message: 'Đổi mật khẩu thành công' };
  }

  async createForgotPasswordRequest(dto: {
    username: string;
    verificationInfo: string;
    hostname?: string;
    socketSessionId?: string;
    clientIp: string;
  }) {
    const user = await this.prisma.user.findFirst({
      where: {
        OR: [
          { username: dto.username.trim().toLowerCase() },
          { employeeCode: dto.username.trim() },
        ],
      },
    });
    if (!user) {
      throw new NotFoundException('Không tìm thấy Mã nhân viên / Tên đăng nhập này');
    }
    const info = dto.verificationInfo.trim();
    const matchPhone = user.phone && user.phone.endsWith(info);
    const matchCccd = user.cccdLast4 && user.cccdLast4 === info;
    if (!matchPhone && !matchCccd) {
      throw new BadRequestException(
        'Thông tin xác minh (SĐT hoặc 4 số cuối CCCD) không khớp với hồ sơ',
      );
    }

    const req = await this.prisma.passwordResetRequest.create({
      data: {
        userId: user.id,
        username: user.username,
        verificationInfo: info,
        requestIp: dto.clientIp,
        requestHostname: dto.hostname || null,
        socketSessionId: dto.socketSessionId || null,
        status: 'PENDING',
      },
    });
    return {
      requestId: req.id,
      status: req.status,
      message: 'Đã gửi yêu cầu cấp lại mật khẩu tới IT / Helpdesk. Vui lòng chờ duyệt.',
    };
  }

  async listPasswordResetRequests() {
    const reqs = await this.prisma.passwordResetRequest.findMany({
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    const userIds = Array.from(new Set(reqs.map((r) => r.userId)));
    const users = await this.prisma.user.findMany({
      where: { id: { in: userIds } },
      select: { id: true, fullName: true, employeeCode: true, phone: true, cccdLast4: true },
    });
    const userMap = new Map(users.map((u) => [u.id, u]));
    return reqs.map((r) => {
      const u = userMap.get(r.userId);
      const info = (r.verificationInfo || '').trim();
      const matchPhone = !!(u?.phone && info && u.phone.endsWith(info));
      const matchCccd = !!(u?.cccdLast4 && info && u.cccdLast4 === info);
      return {
        ...r,
        userFullName: u?.fullName || null,
        userEmployeeCode: u?.employeeCode || null,
        userPhone: u?.phone || null,
        userCccdLast4: u?.cccdLast4 || null,
        verifiedMatch: matchPhone || matchCccd,
      };
    });
  }

  async approvePasswordReset(requestId: string, reviewerId: string) {
    const req = await this.prisma.passwordResetRequest.findUnique({ where: { id: requestId } });
    if (!req || req.status !== 'PENDING') {
      throw new BadRequestException('Yêu cầu không tồn tại hoặc đã được xử lý');
    }
    const tempPassword = Math.random().toString(36).slice(-8).toUpperCase();
    const passwordHash = await bcrypt.hash(tempPassword, 10);
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000);

    await this.prisma.user.update({
      where: { id: req.userId },
      data: { passwordHash, lastPlainPassword: tempPassword, mustChangePassword: true },
    });

    const updated = await this.prisma.passwordResetRequest.update({
      where: { id: requestId },
      data: {
        status: 'APPROVED',
        tempPassword,
        reviewedById: reviewerId,
        expiresAt,
      },
    });
    return updated;
  }

  async getMe(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { department: true, shift: true },
    });
    if (!user) throw new NotFoundException();
    const { passwordHash, lastPlainPassword, ...safe } = user;
    return safe;
  }

  // --- Zalo-style PC QR Login (Strict LAN + 60s TTL + One-time use) ---
  async initQrLoginSession(
    dto: { hardwareUuid: string; hostname: string; macAddresses: string[] },
    clientIp: string,
  ) {
    if (!isLanIp(clientIp)) {
      throw new ForbiddenException('Chỉ máy tính trong mạng LAN công ty mới tạo được QR đăng nhập.');
    }
    const token = 'QRLOGIN:' + crypto.randomBytes(20).toString('hex');
    const shortCode = String(Math.floor(100000 + Math.random() * 900000));
    const expiresAt = new Date(Date.now() + 60 * 1000); // 60s TTL

    let device = await this.prisma.device.findUnique({ where: { hardwareUuid: dto.hardwareUuid } });
    if (!device) {
      device = await this.prisma.device.create({
        data: {
          hardwareUuid: dto.hardwareUuid,
          hostname: dto.hostname,
          macAddresses: JSON.stringify(dto.macAddresses || []),
          lastIp: clientIp,
          isApproved: true,
        },
      });
    }

    await this.prisma.qrCheckinChallenge.create({
      data: {
        token,
        shortCode,
        userId: 'PENDING_QR_LOGIN',
        deviceId: device.id,
        ipAddress: clientIp,
        expiresAt,
      },
    });

    return {
      sessionToken: token,
      shortCode,
      expiresAt,
      hostname: device.hostname,
      ipAddress: clientIp,
    };
  }

  private async findValidQrChallenge(tokenOrCode: string) {
    const clean = tokenOrCode.trim();
    return this.prisma.qrCheckinChallenge.findFirst({
      where: {
        OR: [{ token: clean }, { shortCode: clean }],
        usedAt: null,
        expiresAt: { gte: new Date() },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async inspectQrLoginSession(sessionToken: string, mobileClientIp: string) {
    if (!isLanIp(mobileClientIp)) {
      throw new ForbiddenException(
        'Điện thoại phải kết nối Wifi mạng LAN công ty (không dùng 4G/5G) để đăng nhập máy tính.',
      );
    }
    const challenge = await this.findValidQrChallenge(sessionToken);
    if (!challenge) {
      throw new BadRequestException('Mã QR / Mã 6 số không hợp lệ hoặc đã hết hạn (60 giây).');
    }
    const device = await this.prisma.device.findUnique({ where: { id: challenge.deviceId } });
    return {
      sessionToken: challenge.token,
      hostname: device?.hostname || 'PC Văn Phòng',
      ipAddress: challenge.ipAddress,
      expiresAt: challenge.expiresAt,
    };
  }

  async confirmQrLoginSession(
    sessionToken: string,
    mobileUser: any,
    mobileDeviceId: string | undefined,
    mobileClientIp: string,
  ) {
    if (!isLanIp(mobileClientIp)) {
      throw new ForbiddenException(
        'Điện thoại phải kết nối Wifi mạng LAN công ty (không dùng 4G/5G) mới được đăng nhập PC.',
      );
    }
    if (mobileUser.mobileDeviceId && mobileDeviceId && mobileUser.mobileDeviceId !== mobileDeviceId) {
      throw new ForbiddenException('Thiết bị điện thoại không khớp với thiết bị chính chủ.');
    }

    const challenge = await this.prisma.qrCheckinChallenge.findUnique({
      where: { token: sessionToken },
    });
    if (!challenge) throw new NotFoundException('Mã QR không tồn tại');
    if (challenge.usedAt) throw new BadRequestException('Mã QR đã được sử dụng (One-time use)');
    if (challenge.expiresAt < new Date()) {
      throw new BadRequestException('Mã QR đã hết hạn (60 giây). Vui lòng quét mã mới trên PC.');
    }

    const device = await this.prisma.device.findUnique({ where: { id: challenge.deviceId } });
    if (device?.isLocked) {
      throw new ForbiddenException('Máy tính này đang bị khóa bởi IT Admin');
    }
    if (device && device.userId && device.userId !== mobileUser.id) {
      throw new ForbiddenException('Máy tính này đang gắn cho nhân viên khác.');
    }

    // Mark QR used immediately (One-time use)
    await this.prisma.qrCheckinChallenge.update({
      where: { id: challenge.id },
      data: { usedAt: new Date(), userId: mobileUser.id },
    });

    if (device && !device.userId) {
      await this.prisma.device.update({
        where: { id: device.id },
        data: { userId: mobileUser.id, lastIp: challenge.ipAddress, lastSeenAt: new Date() },
      });
    }

    const token = jwt.sign(
      { sub: mobileUser.id, role: mobileUser.role, username: mobileUser.username },
      process.env.JWT_SECRET || 'lan_hr_super_secret_key_change_in_prod',
      { expiresIn: '7d' },
    );

    const { passwordHash, ...safeUser } = mobileUser;
    return { token, user: safeUser, deviceId: challenge.deviceId, pcIp: challenge.ipAddress };
  }

  async verifyItExitPin(pin: string) {
    const row = await this.prisma.systemSetting.findUnique({ where: { key: 'it_exit_pin' } });
    const expected = row?.value || '889900';
    if (String(pin || '').trim() !== expected.trim()) {
      return { valid: false, message: 'Mã IT không chính xác.' };
    }
    return { valid: true };
  }
}
