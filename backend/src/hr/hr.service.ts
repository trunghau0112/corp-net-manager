import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import * as XLSX from 'xlsx';
import { PrismaService } from '../prisma/prisma.service';
import { ChatGateway } from '../chat/chat.gateway';

@Injectable()
export class HrService {
  constructor(
    private prisma: PrismaService,
    @Optional() private chatGateway?: ChatGateway,
  ) {}

  private emitEvent(event: string, data: any) {
    this.chatGateway?.server?.emit(event, data);
  }

  async listDepartments() {
    return this.prisma.department.findMany({
      include: { _count: { select: { users: true } } },
      orderBy: { name: 'asc' },
    });
  }

  async createDepartment(dto: { name: string; code: string; leaderId?: string }) {
    return this.prisma.department.create({ data: dto });
  }

  async listUsers(
    currentUser: any,
    filters?: { departmentId?: string; search?: string; activeOnly?: boolean | 'all' },
  ) {
    const where: any = {};
    if (['STAFF', 'FIELD_SALE'].includes(currentUser.role)) {
      where.id = currentUser.id;
    } else if (currentUser.role === 'LEADER') {
      where.departmentId = currentUser.departmentId;
    } else if (filters?.departmentId) {
      where.departmentId = filters.departmentId;
    }
    if (filters?.activeOnly === false) {
      where.isActive = false;
    } else if (filters?.activeOnly !== 'all') {
      where.isActive = true;
    }
    if (filters?.search) {
      where.OR = [
        { fullName: { contains: filters.search } },
        { employeeCode: { contains: filters.search } },
        { username: { contains: filters.search } },
      ];
    }

    const users = await this.prisma.user.findMany({
      where,
      include: {
        department: true,
        shift: true,
        leaveQuotas: true,
        devices: { select: { id: true, hostname: true, lastIp: true, isLocked: true, lastSeenAt: true } },
        _count: { select: { documents: true } },
      },
      orderBy: { employeeCode: 'asc' },
    });

    return users.map(({ passwordHash, ...u }) => {
      const now = new Date();
      const validQuotas = u.leaveQuotas.filter((q) => !q.expiresAt || q.expiresAt >= now);
      const remainingLeaveDays = validQuotas.reduce((acc, q) => acc + Math.max(0, q.totalDays - q.usedDays), 0);
      return { ...u, remainingLeaveDays };
    });
  }

  async createUser(dto: {
    employeeCode: string;
    username: string;
    password?: string;
    fullName: string;
    phone?: string;
    cccdLast4?: string;
    role: string;
    departmentId?: string;
    shiftId?: string;
    allowExternalAccess?: boolean;
  }) {
    const passwordHash = await bcrypt.hash(dto.password || '123456', 10);
    const user = await this.prisma.user.create({
      data: {
        employeeCode: dto.employeeCode.trim(),
        username: dto.username.trim().toLowerCase(),
        passwordHash,
        fullName: dto.fullName.trim(),
        phone: dto.phone,
        cccdLast4: dto.cccdLast4,
        role: dto.role,
        departmentId: dto.departmentId || null,
        shiftId: dto.shiftId || 'shift-main',
        allowExternalAccess: dto.allowExternalAccess ?? (dto.role === 'SUPER_ADMIN'),
        mustChangePassword: true,
      },
      include: { department: true },
    });

    // Auto-add new user to "Toàn Công Ty" chat room
    const generalRoom = await this.prisma.chatRoom.findFirst({ where: { name: 'Toàn Công Ty' } });
    if (generalRoom) {
      await this.prisma.chatMember.upsert({
        where: { roomId_userId: { roomId: generalRoom.id, userId: user.id } },
        update: {},
        create: { roomId: generalRoom.id, userId: user.id, role: 'MEMBER' },
      });
    }

    const { passwordHash: _, ...safe } = user;
    return safe;
  }

  async updateUser(id: string, dto: any) {
    const data: any = { ...dto };
    delete data.password;
    delete data.passwordHash;
    const updated = await this.prisma.user.update({
      where: { id },
      data,
      include: { department: true },
    });
    const { passwordHash, ...safe } = updated;
    return safe;
  }

  async offboardUser(id: string, actorId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id },
      include: { assets: true, devices: true },
    });
    if (!user) throw new NotFoundException('Không tìm thấy nhân viên');

    await this.prisma.user.update({
      where: { id },
      data: {
        isActive: false,
        offboardedAt: new Date(),
        workStatus: 'OFFLINE',
        allowExternalAccess: false,
      },
    });
    await this.prisma.device.updateMany({
      where: { userId: id },
      data: { isLocked: true },
    });
    await this.prisma.auditLog.create({
      data: {
        actorId,
        action: 'OFFBOARD_USER',
        targetType: 'USER',
        targetId: id,
        detailsJson: JSON.stringify({ assetsToReclaim: user.assets.map((a) => a.code) }),
      },
    });

    return {
      success: true,
      message: `Đã khóa tài khoản & thiết bị của ${user.fullName}`,
      assetsToReclaim: user.assets,
    };
  }

  async rehireUser(id: string, actorId: string) {
    const user = await this.prisma.user.findUnique({ where: { id } });
    if (!user) throw new NotFoundException('Không tìm thấy nhân viên');

    await this.prisma.user.update({
      where: { id },
      data: { isActive: true, offboardedAt: null },
    });
    await this.prisma.device.updateMany({
      where: { userId: id },
      data: { isLocked: false },
    });
    await this.prisma.auditLog.create({
      data: {
        actorId,
        action: 'REHIRE_USER',
        targetType: 'USER',
        targetId: id,
        detailsJson: JSON.stringify({ fullName: user.fullName, employeeCode: user.employeeCode }),
      },
    });

    return {
      success: true,
      message: `Đã mở khóa & khôi phục tài khoản cho ${user.fullName}`,
    };
  }

  async listAuditLogs() {
    const logs = await this.prisma.auditLog.findMany({
      orderBy: { createdAt: 'desc' },
      take: 80,
    });
    const userIds = Array.from(
      new Set(
        logs
          .flatMap((l) => [l.actorId, l.targetType === 'USER' ? l.targetId : null])
          .filter(Boolean) as string[],
      ),
    );
    const users = userIds.length
      ? await this.prisma.user.findMany({
          where: { id: { in: userIds } },
          select: { id: true, fullName: true, employeeCode: true },
        })
      : [];
    const userMap = new Map(users.map((u) => [u.id, u]));
    return logs.map((l) => ({
      ...l,
      actor: l.actorId ? userMap.get(l.actorId) || null : null,
      targetUser: l.targetType === 'USER' && l.targetId ? userMap.get(l.targetId) || null : null,
    }));
  }

  async listUserDocuments(userId: string) {
    return this.prisma.employeeDocument.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    });
  }

  async addUserDocument(
    userId: string,
    actorId: string,
    dto: { docType: string; title: string; fileUrl: string; fileName: string; fileSize: number },
  ) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException('Không tìm thấy nhân viên');
    const doc = await this.prisma.employeeDocument.create({
      data: {
        userId,
        docType: dto.docType || 'OTHER',
        title: dto.title || dto.fileName,
        fileUrl: dto.fileUrl,
        fileName: dto.fileName,
        fileSize: dto.fileSize || 0,
        uploadedById: actorId,
      },
    });
    await this.prisma.auditLog.create({
      data: {
        actorId,
        action: 'UPLOAD_DOCUMENT',
        targetType: 'USER',
        targetId: userId,
        detailsJson: JSON.stringify({ docType: doc.docType, title: doc.title, fileName: doc.fileName }),
      },
    });
    return doc;
  }

  async deleteUserDocument(docId: string, actorId: string) {
    const doc = await this.prisma.employeeDocument.findUnique({ where: { id: docId } });
    if (!doc) throw new NotFoundException('Không tìm thấy hồ sơ');
    await this.prisma.employeeDocument.delete({ where: { id: docId } });
    await this.prisma.auditLog.create({
      data: {
        actorId,
        action: 'DELETE_DOCUMENT',
        targetType: 'USER',
        targetId: doc.userId,
        detailsJson: JSON.stringify({ docType: doc.docType, title: doc.title, fileName: doc.fileName }),
      },
    });
    return { success: true };
  }

  async grantLeaveQuota(dto: {
    userIds: string[];
    totalDays: number;
    expiresAt?: string;
    note?: string;
    grantedById: string;
  }) {
    if (!dto.userIds?.length || dto.totalDays <= 0) {
      throw new BadRequestException('Vui lòng chọn nhân viên và số ngày phép hợp lệ');
    }
    const created = await Promise.all(
      dto.userIds.map((userId) =>
        this.prisma.leaveQuota.create({
          data: {
            userId,
            totalDays: dto.totalDays,
            usedDays: 0,
            expiresAt: dto.expiresAt ? new Date(dto.expiresAt) : null,
            grantedById: dto.grantedById,
            note: dto.note || 'HR cấp phép',
          },
        }),
      ),
    );
    return { count: created.length, items: created };
  }

  async getLeaveQuotas(currentUser: any) {
    const where: any = {};
    if (['HR', 'SUPER_ADMIN'].includes(currentUser.role)) {
      // Full company scope
    } else if (currentUser.role === 'LEADER') {
      where.user = { departmentId: currentUser.departmentId };
    } else {
      where.userId = currentUser.id;
    }
    return this.prisma.leaveQuota.findMany({
      where,
      include: { user: { select: { id: true, fullName: true, employeeCode: true, department: true } } },
      orderBy: { createdAt: 'desc' },
    });
  }

  private calculateDays(category: string, startDate: string, endDate: string): number {
    if (category.endsWith('_MORNING') || category.endsWith('_AFTERNOON')) {
      return 0.5;
    }
    const start = new Date(startDate);
    const end = new Date(endDate);
    const diff = Math.round((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24)) + 1;
    return Math.max(1, diff);
  }

  async createLeaveRequest(
    userId: string,
    dto: { category: string; startDate: string; endDate: string; reason: string },
  ) {
    const daysCount = this.calculateDays(dto.category, dto.startDate, dto.endDate);
    const isPaid = dto.category.startsWith('PAID_');
    if (isPaid) {
      const quotas = await this.prisma.leaveQuota.findMany({
        where: { userId, OR: [{ expiresAt: null }, { expiresAt: { gte: new Date() } }] },
      });
      const remaining = quotas.reduce((sum, q) => sum + Math.max(0, q.totalDays - q.usedDays), 0);
      if (remaining < daysCount) {
        throw new BadRequestException(
          `Không đủ ngày phép có lương (Còn ${remaining} ngày, yêu cầu ${daysCount} ngày). Vui lòng chọn Nghỉ không phép hoặc liên hệ HR.`,
        );
      }
    }

    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    const initialStatus = user?.role === 'LEADER' ? 'PENDING_HR' : 'PENDING_LEADER';

    const created = await this.prisma.leaveRequest.create({
      data: {
        userId,
        category: dto.category,
        startDate: dto.startDate,
        endDate: dto.endDate,
        daysCount,
        reason: dto.reason,
        status: initialStatus,
      },
      include: { user: { select: { id: true, fullName: true, employeeCode: true } } },
    });
    this.emitEvent('hr_request_created', {
      kind: 'LEAVE',
      id: created.id,
      userId: created.userId,
      departmentId: user?.departmentId || null,
      fullName: created.user?.fullName || user?.fullName || 'Nhân viên',
      category: created.category,
      status: created.status,
    });
    return created;
  }

  async listLeaveRequests(currentUser: any) {
    const where: any = {};
    if (['HR', 'SUPER_ADMIN'].includes(currentUser.role)) {
      // Full company scope
    } else if (currentUser.role === 'LEADER') {
      where.user = { departmentId: currentUser.departmentId };
    } else {
      where.userId = currentUser.id;
    }
    return this.prisma.leaveRequest.findMany({
      where,
      include: {
        user: { select: { id: true, fullName: true, employeeCode: true, department: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async reviewLeaveRequest(
    id: string,
    reviewer: any,
    action: 'APPROVE' | 'REJECT',
    rejectedReason?: string,
  ) {
    const req = await this.prisma.leaveRequest.findUnique({
      where: { id },
      include: { user: true },
    });
    if (!req) throw new NotFoundException('Không tìm thấy đơn');

    if (action === 'REJECT') {
      const updated = await this.prisma.leaveRequest.update({
        where: { id },
        data: { status: 'REJECTED', rejectedReason: rejectedReason || 'Từ chối' },
      });
      this.emitEvent('hr_request_updated', {
        kind: 'LEAVE',
        id: updated.id,
        userId: updated.userId,
        departmentId: req.user.departmentId || null,
        fullName: req.user.fullName,
        category: updated.category,
        status: updated.status,
      });
      return updated;
    }

    if (req.status === 'PENDING_LEADER') {
      if (!['LEADER', 'HR', 'SUPER_ADMIN'].includes(reviewer.role)) {
        throw new ForbiddenException('Chỉ Leader hoặc HR mới được duyệt');
      }
      if (reviewer.role === 'LEADER' && req.user.departmentId !== reviewer.departmentId) {
        throw new ForbiddenException('Bạn chỉ có thể duyệt cho nhân sự nhóm mình');
      }
      // Just-In-Time: Client visit request is approved immediately by Leader & unlocks 4G/5G temporarily
      if (req.category === 'CLIENT_VISIT_OUT') {
        await this.prisma.user.update({
          where: { id: req.userId },
          data: { allowExternalAccess: true },
        });
        const updated = await this.prisma.leaveRequest.update({
          where: { id },
          data: { status: 'APPROVED', leaderApprovedById: reviewer.id },
        });
        this.emitEvent('hr_request_updated', {
          kind: 'LEAVE',
          id: updated.id,
          userId: updated.userId,
          departmentId: req.user.departmentId || null,
          fullName: req.user.fullName,
          category: updated.category,
          status: updated.status,
        });
        this.emitEvent('attendance_updated', { userId: req.userId });
        return updated;
      }
      const updated = await this.prisma.leaveRequest.update({
        where: { id },
        data: { status: 'PENDING_HR', leaderApprovedById: reviewer.id },
      });
      this.emitEvent('hr_request_updated', {
        kind: 'LEAVE',
        id: updated.id,
        userId: updated.userId,
        departmentId: req.user.departmentId || null,
        fullName: req.user.fullName,
        category: updated.category,
        status: updated.status,
      });
      return updated;
    }

    if (req.status === 'PENDING_HR') {
      if (!['HR', 'SUPER_ADMIN'].includes(reviewer.role)) {
        throw new ForbiddenException('Cần HR duyệt cấp cuối');
      }
      // Deduct paid leave quota FIFO by earliest expiry
      if (req.category.startsWith('PAID_')) {
        let toDeduct = req.daysCount;
        const quotas = await this.prisma.leaveQuota.findMany({
          where: { userId: req.userId, OR: [{ expiresAt: null }, { expiresAt: { gte: new Date() } }] },
          orderBy: { expiresAt: 'asc' },
        });
        for (const q of quotas) {
          if (toDeduct <= 0) break;
          const avail = Math.max(0, q.totalDays - q.usedDays);
          if (avail > 0) {
            const take = Math.min(avail, toDeduct);
            await this.prisma.leaveQuota.update({
              where: { id: q.id },
              data: { usedDays: q.usedDays + take },
            });
            toDeduct -= take;
          }
        }
      }
      const updated = await this.prisma.leaveRequest.update({
        where: { id },
        data: { status: 'APPROVED', hrApprovedById: reviewer.id },
      });
      this.emitEvent('hr_request_updated', {
        kind: 'LEAVE',
        id: updated.id,
        userId: updated.userId,
        departmentId: req.user.departmentId || null,
        fullName: req.user.fullName,
        category: updated.category,
        status: updated.status,
      });
      return updated;
    }

    throw new BadRequestException('Đơn đã được xử lý trước đó');
  }

  async createTimeCorrection(
    userId: string,
    dto: { targetDate: string; requestedCheckIn?: string; requestedCheckOut?: string; reason: string },
  ) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    const initialStatus = user?.role === 'LEADER' ? 'PENDING_HR' : 'PENDING_LEADER';
    const created = await this.prisma.timeCorrectionRequest.create({
      data: {
        userId,
        targetDate: dto.targetDate,
        requestedCheckIn: dto.requestedCheckIn ? new Date(dto.requestedCheckIn) : null,
        requestedCheckOut: dto.requestedCheckOut ? new Date(dto.requestedCheckOut) : null,
        reason: dto.reason,
        status: initialStatus,
      },
      include: { user: { select: { id: true, fullName: true, employeeCode: true } } },
    });
    this.emitEvent('hr_request_created', {
      kind: 'TIME_CORRECTION',
      id: created.id,
      userId: created.userId,
      departmentId: user?.departmentId || null,
      fullName: created.user?.fullName || user?.fullName || 'Nhân viên',
      targetDate: created.targetDate,
      status: created.status,
    });
    return created;
  }

  async listTimeCorrections(currentUser: any) {
    const where: any = {};
    if (['HR', 'SUPER_ADMIN'].includes(currentUser.role)) {
      // Full company scope
    } else if (currentUser.role === 'LEADER') {
      where.user = { departmentId: currentUser.departmentId };
    } else {
      where.userId = currentUser.id;
    }
    return this.prisma.timeCorrectionRequest.findMany({
      where,
      include: { user: { select: { id: true, fullName: true, employeeCode: true, department: true } } },
      orderBy: { createdAt: 'desc' },
    });
  }

  async reviewTimeCorrection(
    id: string,
    reviewer: any,
    action: 'APPROVE' | 'REJECT',
    rejectedReason?: string,
  ) {
    const req = await this.prisma.timeCorrectionRequest.findUnique({
      where: { id },
      include: { user: { include: { shift: true } } },
    });
    if (!req) throw new NotFoundException('Không tìm thấy yêu cầu chỉnh sửa giờ');
    if (!['PENDING_LEADER', 'PENDING_HR'].includes(req.status)) {
      throw new BadRequestException('Yêu cầu đã được xử lý');
    }
    if (reviewer.role === 'LEADER' && req.user.departmentId !== reviewer.departmentId) {
      throw new ForbiddenException('Bạn chỉ có thể duyệt cho nhân sự nhóm mình');
    }

    if (action === 'REJECT') {
      if (req.status === 'PENDING_HR' && !['HR', 'SUPER_ADMIN'].includes(reviewer.role)) {
        throw new ForbiddenException('Chỉ HR mới có quyền từ chối ở bước này');
      }
      const updated = await this.prisma.timeCorrectionRequest.update({
        where: { id },
        data: { status: 'REJECTED', rejectedReason: rejectedReason || 'Từ chối' },
      });
      this.emitEvent('hr_request_updated', {
        kind: 'TIME_CORRECTION',
        id: updated.id,
        userId: updated.userId,
        departmentId: req.user.departmentId || null,
        fullName: req.user.fullName,
        targetDate: updated.targetDate,
        status: updated.status,
      });
      return updated;
    }

    if (req.status === 'PENDING_LEADER') {
      const updated = await this.prisma.timeCorrectionRequest.update({
        where: { id },
        data: { status: 'PENDING_HR', leaderApprovedById: reviewer.id },
      });
      this.emitEvent('hr_request_updated', {
        kind: 'TIME_CORRECTION',
        id: updated.id,
        userId: updated.userId,
        departmentId: req.user.departmentId || null,
        fullName: req.user.fullName,
        targetDate: updated.targetDate,
        status: updated.status,
      });
      return updated;
    }

    if (req.status === 'PENDING_HR') {
      if (!['HR', 'SUPER_ADMIN'].includes(reviewer.role)) {
        throw new ForbiddenException('Cần HR duyệt cấp cuối');
      }
      const existingLog = await this.prisma.attendanceLog.findUnique({
        where: { userId_date: { userId: req.userId, date: req.targetDate } },
      });
      const effectiveCheckIn = req.requestedCheckIn || existingLog?.checkInAt || null;
      const effectiveCheckOut = req.requestedCheckOut || existingLog?.checkOutAt || null;

      const shift = req.user.shift || { startTime: '08:30', endTime: '17:30', graceMinutes: 10 };
      const [sh, sm] = String(shift.startTime).split(':').map(Number);
      const [eh, em] = String(shift.endTime).split(':').map(Number);
      const shiftStart = new Date(`${req.targetDate}T00:00:00`);
      shiftStart.setHours(sh || 8, sm || 30, 0, 0);
      const shiftEnd = new Date(`${req.targetDate}T00:00:00`);
      shiftEnd.setHours(eh || 17, em || 30, 0, 0);

      let lateMinutes = 0;
      if (effectiveCheckIn) {
        const diffMin = Math.floor((effectiveCheckIn.getTime() - shiftStart.getTime()) / 60000);
        lateMinutes = diffMin > (shift.graceMinutes ?? 10) ? diffMin : 0;
      }

      let earlyLeaveMinutes = 0;
      if (effectiveCheckOut) {
        const earlyMin = Math.floor((shiftEnd.getTime() - effectiveCheckOut.getTime()) / 60000);
        earlyLeaveMinutes = earlyMin > 0 ? earlyMin : 0;
      }

      const status = lateMinutes > 0 ? 'LATE' : 'PRESENT';

      await this.prisma.attendanceLog.upsert({
        where: { userId_date: { userId: req.userId, date: req.targetDate } },
        update: {
          ...(req.requestedCheckIn ? { checkInAt: req.requestedCheckIn } : {}),
          ...(req.requestedCheckOut ? { checkOutAt: req.requestedCheckOut } : {}),
          lateMinutes,
          earlyLeaveMinutes,
          status,
          source: 'MANUAL_CORRECTION',
          needsConfirmation: false,
        },
        create: {
          userId: req.userId,
          date: req.targetDate,
          checkInAt: effectiveCheckIn,
          checkOutAt: effectiveCheckOut,
          lateMinutes,
          earlyLeaveMinutes,
          source: 'MANUAL_CORRECTION',
          status,
        },
      });
      const updated = await this.prisma.timeCorrectionRequest.update({
        where: { id },
        data: { status: 'APPROVED', hrApprovedById: reviewer.id },
      });
      this.emitEvent('hr_request_updated', {
        kind: 'TIME_CORRECTION',
        id: updated.id,
        userId: updated.userId,
        departmentId: req.user.departmentId || null,
        fullName: req.user.fullName,
        targetDate: updated.targetDate,
        status: updated.status,
      });
      this.emitEvent('attendance_updated', { userId: req.userId, date: req.targetDate });
      return updated;
    }

    throw new BadRequestException('Yêu cầu đã được xử lý');
  }

  async getPayrollSummary(month: number, year: number, departmentId?: string, currentUser?: any) {
    const effectiveDeptId =
      currentUser?.role === 'LEADER' ? currentUser.departmentId : departmentId;
    const prefix = `${year}-${String(month).padStart(2, '0')}`;
    const users = await this.prisma.user.findMany({
      where: {
        isActive: true,
        ...(effectiveDeptId ? { departmentId: effectiveDeptId } : {}),
      },
      include: {
        department: true,
        attendanceLogs: { where: { date: { startsWith: prefix } } },
        leaveRequests: {
          where: { status: 'APPROVED', startDate: { startsWith: prefix } },
        },
      },
      orderBy: { employeeCode: 'asc' },
    });

    return users.map((u) => {
      const workDays = u.attendanceLogs.filter((l) => l.checkInAt).length;
      const lateMinutes = u.attendanceLogs.reduce((s, l) => s + l.lateMinutes, 0);
      const paidLeaveDays = u.leaveRequests
        .filter((l) => l.category.startsWith('PAID_'))
        .reduce((s, l) => s + l.daysCount, 0);
      const unpaidLeaveDays = u.leaveRequests
        .filter((l) => l.category.startsWith('UNPAID_'))
        .reduce((s, l) => s + l.daysCount, 0);
      const otCount = u.leaveRequests.filter(
        (l) => l.category === 'OVERTIME' || l.category === 'WORK_ON_HOLIDAY',
      ).length;

      return {
        userId: u.id,
        employeeCode: u.employeeCode,
        fullName: u.fullName,
        department: u.department?.name || '-',
        role: u.role,
        workDays,
        paidLeaveDays,
        unpaidLeaveDays,
        totalPaidDays: workDays + paidLeaveDays,
        lateMinutes,
        otCount,
      };
    });
  }

  async exportPayrollExcel(month: number, year: number, departmentId?: string): Promise<Buffer> {
    const rows = await this.getPayrollSummary(month, year, departmentId);
    const sheetData = rows.map((r) => ({
      'Mã NV': r.employeeCode,
      'Họ và Tên': r.fullName,
      'Phòng ban / Nhóm': r.department,
      'Chức vụ': r.role,
      'Ngày công đi làm': r.workDays,
      'Nghỉ có phép (Ngày)': r.paidLeaveDays,
      'Nghỉ không phép (Ngày)': r.unpaidLeaveDays,
      'Tổng công tính lương': r.totalPaidDays,
      'Tổng phút đi muộn': r.lateMinutes,
      'Số lần OT / Làm ngày nghỉ': r.otCount,
    }));

    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(sheetData);
    XLSX.utils.book_append_sheet(wb, ws, `BangCong_${month}_${year}`);
    return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
  }

  async lockPayroll(month: number, year: number, lockedById: string, departmentId?: string) {
    return this.prisma.payrollLock.create({
      data: { month, year, lockedById, departmentId: departmentId || null },
    });
  }

  async getCompanyDirectory(currentUser: any) {
    const users = await this.prisma.user.findMany({
      where: { isActive: true },
      select: {
        id: true,
        employeeCode: true,
        fullName: true,
        role: true,
        departmentId: true,
        workStatus: true,
        department: { select: { id: true, name: true } },
      },
      orderBy: { fullName: 'asc' },
    });
    // Sort same-department (team) members first
    return users.sort((a, b) => {
      const aSame = a.departmentId && a.departmentId === currentUser.departmentId ? 0 : 1;
      const bSame = b.departmentId && b.departmentId === currentUser.departmentId ? 0 : 1;
      return aSame - bSame;
    });
  }

  async createUserCreationRequest(
    requestedById: string,
    dto: {
      fullName: string;
      phone?: string;
      role?: string;
      departmentId?: string;
      allowExternalAccess?: boolean;
      note?: string;
    },
  ) {
    const created = await this.prisma.userCreationRequest.create({
      data: {
        requestedById,
        fullName: dto.fullName.trim(),
        phone: dto.phone,
        role: dto.role || 'FIELD_SALE',
        departmentId: dto.departmentId || null,
        allowExternalAccess: dto.allowExternalAccess ?? true,
        note: dto.note,
      },
    });
    this.emitEvent('hr_request_created', {
      kind: 'USER_CREATION',
      id: created.id,
      requestedById,
      fullName: created.fullName,
      status: created.status,
    });
    return created;
  }

  async listUserCreationRequests(currentUser: any) {
    const where: any = {};
    if (currentUser.role === 'LEADER') {
      where.requestedById = currentUser.id;
    }
    return this.prisma.userCreationRequest.findMany({
      where,
      orderBy: { createdAt: 'desc' },
    });
  }

  async reviewUserCreationRequest(
    id: string,
    reviewerId: string,
    approve: boolean,
    employeeCode?: string,
    username?: string,
  ) {
    const req = await this.prisma.userCreationRequest.findUnique({ where: { id } });
    if (!req || req.status !== 'PENDING') {
      throw new BadRequestException('Yêu cầu không tồn tại hoặc đã xử lý');
    }
    let createdUser = null;
    let tempPassword: string | null = null;
    if (approve) {
      const code = employeeCode || String(Math.floor(80500 + Math.random() * 499));
      const uname =
        username ||
        req.fullName
          .replace(/đ/g, 'd')
          .replace(/Đ/g, 'D')
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .toLowerCase()
          .replace(/[^a-z0-9]/g, '') + code.slice(-2);
      tempPassword = Math.random().toString(36).slice(-8).toUpperCase();
      createdUser = await this.createUser({
        employeeCode: code,
        username: uname,
        password: tempPassword,
        fullName: req.fullName,
        phone: req.phone || undefined,
        role: req.role,
        departmentId: req.departmentId || undefined,
        allowExternalAccess: req.allowExternalAccess,
      });
    }
    const updated = await this.prisma.userCreationRequest.update({
      where: { id },
      data: {
        status: approve ? 'APPROVED' : 'REJECTED',
        reviewedById: reviewerId,
        createdEmployeeCode: createdUser?.employeeCode || null,
        createdUsername: createdUser?.username || null,
        initialTempPassword: tempPassword,
      },
    });
    this.emitEvent('hr_request_updated', {
      kind: 'USER_CREATION',
      id: updated.id,
      requestedById: updated.requestedById,
      fullName: updated.fullName,
      status: updated.status,
    });
    return { request: updated, createdUser, tempPassword };
  }

  async deleteUserCreationRequest(id: string, currentUser?: any) {
    const req = await this.prisma.userCreationRequest.findUnique({ where: { id } });
    if (!req) throw new NotFoundException('Không tìm thấy yêu cầu');
    if (
      currentUser &&
      !['HR', 'SUPER_ADMIN'].includes(currentUser.role) &&
      req.requestedById !== currentUser.id
    ) {
      throw new ForbiddenException('Bạn không có quyền xóa yêu cầu này');
    }
    await this.prisma.userCreationRequest.delete({ where: { id } });
    return { success: true };
  }

  async unbindMobileDevice(userId: string) {
    await this.prisma.user.update({
      where: { id: userId },
      data: { mobileDeviceId: null },
    });
    return { success: true };
  }
}
