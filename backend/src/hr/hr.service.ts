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

    const canSeePasswords = ['IT_HELPDESK', 'SUPER_ADMIN'].includes(currentUser.role);
    return users.map(({ passwordHash, lastPlainPassword, ...u }) => {
      const now = new Date();
      const validQuotas = u.leaveQuotas.filter((q) => !q.expiresAt || q.expiresAt >= now);
      const remainingLeaveDays = validQuotas.reduce((acc, q) => acc + Math.max(0, q.totalDays - q.usedDays), 0);
      return {
        ...u,
        ...(canSeePasswords ? { lastPlainPassword: lastPlainPassword || null } : {}),
        remainingLeaveDays,
      };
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
    const cleanCode = dto.employeeCode.trim();
    const cleanUsername = dto.username.trim().toLowerCase();
    const dup = await this.prisma.user.findFirst({
      where: { OR: [{ employeeCode: cleanCode }, { username: cleanUsername }] },
    });
    if (dup) {
      throw new BadRequestException(
        dup.employeeCode === cleanCode
          ? `Mã nhân viên "${cleanCode}" đã tồn tại`
          : `Tên đăng nhập "${cleanUsername}" đã tồn tại`,
      );
    }

    let resolvedShiftId: string | null = dto.shiftId || null;
    if (!resolvedShiftId) {
      const mainShift =
        (await this.prisma.shift.findUnique({ where: { id: 'shift-main' } })) ||
        (await this.prisma.shift.findFirst());
      resolvedShiftId = mainShift?.id || null;
    }

    const plainPassword = dto.password || '123456';
    const passwordHash = await bcrypt.hash(plainPassword, 10);
    const user = await this.prisma.user.create({
      data: {
        employeeCode: cleanCode,
        username: cleanUsername,
        passwordHash,
        lastPlainPassword: plainPassword,
        fullName: dto.fullName.trim(),
        phone: dto.phone || null,
        cccdLast4: dto.cccdLast4 || null,
        role: dto.role,
        departmentId: dto.departmentId || null,
        shiftId: resolvedShiftId,
        allowExternalAccess: dto.allowExternalAccess ?? (dto.role === 'SUPER_ADMIN'),
        mustChangePassword: true,
      },
      include: { department: true },
    });

    // Auto-add new user to "Toàn Công Ty" chat room + Department group chat + Default annual quota
    const generalRoom = await this.prisma.chatRoom.findFirst({ where: { name: 'Toàn Công Ty' } });
    if (generalRoom) {
      await this.prisma.chatMember.upsert({
        where: { roomId_userId: { roomId: generalRoom.id, userId: user.id } },
        update: {},
        create: { roomId: generalRoom.id, userId: user.id, role: 'MEMBER' },
      });
    }
    if (user.department) {
      let deptRoom = await this.prisma.chatRoom.findFirst({
        where: { type: 'GROUP', name: `Team ${user.department.name}` },
      });
      if (!deptRoom) {
        deptRoom = await this.prisma.chatRoom.create({
          data: { type: 'GROUP', name: `Team ${user.department.name}`, createdById: user.id },
        });
      }
      await this.prisma.chatMember.upsert({
        where: { roomId_userId: { roomId: deptRoom.id, userId: user.id } },
        update: {},
        create: { roomId: deptRoom.id, userId: user.id, role: 'MEMBER' },
      });
    }
    const yearEnd = new Date(new Date().getFullYear(), 11, 31, 23, 59, 59);
    await this.prisma.leaveQuota.create({
      data: {
        userId: user.id,
        totalDays: 12,
        usedDays: 0,
        expiresAt: yearEnd,
        grantedById: 'system',
        note: `Quỹ phép năm mặc định (${new Date().getFullYear()})`,
      },
    });

    const { passwordHash: _, lastPlainPassword: __, ...safe } = user;
    return safe;
  }

  async updateUser(id: string, dto: any, actorRole?: string) {
    const data: any = { ...dto };
    delete data.password;
    delete data.passwordHash;
    delete data.lastPlainPassword;

    if (data.username !== undefined) {
      if (actorRole !== 'SUPER_ADMIN') {
        delete data.username;
      } else {
        const nextUname = String(data.username).trim().toLowerCase();
        if (!/^[a-z0-9._-]{3,32}$/.test(nextUname)) {
          throw new BadRequestException(
            'Tên đăng nhập mới phải dài 3-32 ký tự, chỉ gồm chữ thường, số, dấu chấm, gạch dưới hoặc gạch ngang',
          );
        }
        const conflict = await this.prisma.user.findFirst({
          where: { username: nextUname, id: { not: id } },
        });
        if (conflict) {
          throw new BadRequestException(`Tên đăng nhập "${nextUname}" đã có người sử dụng`);
        }
        data.username = nextUname;
      }
    }

    const updated = await this.prisma.user.update({
      where: { id },
      data,
      include: { department: true },
    });
    const { passwordHash, lastPlainPassword, ...safe } = updated;
    return safe;
  }

  async resetUserPassword(id: string, actorId: string, customPassword?: string) {
    const user = await this.prisma.user.findUnique({ where: { id } });
    if (!user) throw new NotFoundException('Không tìm thấy nhân viên');
    const tempPassword =
      customPassword?.trim() || Math.random().toString(36).slice(-8).toUpperCase();
    const passwordHash = await bcrypt.hash(tempPassword, 10);
    await this.prisma.user.update({
      where: { id },
      data: { passwordHash, lastPlainPassword: tempPassword, mustChangePassword: true },
    });
    await this.prisma.auditLog.create({
      data: {
        actorId,
        action: 'RESET_PASSWORD',
        targetType: 'USER',
        targetId: id,
        detailsJson: JSON.stringify({ username: user.username }),
      },
    });
    return {
      username: user.username,
      employeeCode: user.employeeCode,
      tempPassword,
    };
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

  async deleteUser(id: string, actorId: string, actorRole?: string) {
    if (id === actorId) {
      throw new BadRequestException('Không thể tự xóa tài khoản đang đăng nhập');
    }
    const user = await this.prisma.user.findUnique({ where: { id } });
    if (!user) throw new NotFoundException('Không tìm thấy nhân viên');
    if (user.role === 'SUPER_ADMIN' && actorRole !== 'SUPER_ADMIN') {
      throw new BadRequestException('Chỉ Super Admin mới có quyền xóa tài khoản Super Admin');
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.device.updateMany({ where: { userId: id }, data: { userId: null } });
      await tx.asset.updateMany({ where: { assignedToId: id }, data: { assignedToId: null } });
      await tx.itTicket.updateMany({ where: { assignedToId: id }, data: { assignedToId: null } });

      const userTickets = await tx.itTicket.findMany({
        where: { userId: id },
        select: { id: true },
      });
      const ticketIds = userTickets.map((t) => t.id);
      if (ticketIds.length > 0) {
        await tx.itTicketComment.deleteMany({ where: { ticketId: { in: ticketIds } } });
      }
      await tx.itTicketComment.deleteMany({ where: { userId: id } });
      await tx.itTicket.deleteMany({ where: { userId: id } });

      await tx.attendanceLog.deleteMany({ where: { userId: id } });
      await tx.leaveQuota.deleteMany({ where: { userId: id } });
      await tx.leaveRequest.deleteMany({ where: { userId: id } });
      await tx.timeCorrectionRequest.deleteMany({ where: { userId: id } });
      await tx.saleVisitCheckin.deleteMany({ where: { userId: id } });
      await tx.chatMember.deleteMany({ where: { userId: id } });
      await tx.chatMessage.deleteMany({ where: { senderId: id } });
      await tx.announcementRead.deleteMany({ where: { userId: id } });
      await tx.passwordResetRequest.deleteMany({ where: { userId: id } });
      await tx.employeeDocument.deleteMany({ where: { userId: id } });

      await tx.user.delete({ where: { id } });

      await tx.auditLog.create({
        data: {
          actorId,
          action: 'DELETE_USER',
          targetType: 'USER',
          targetId: id,
          detailsJson: JSON.stringify({
            username: user.username,
            fullName: user.fullName,
            employeeCode: user.employeeCode,
          }),
        },
      });
    });

    return {
      success: true,
      message: `Đã xóa vĩnh viễn tài khoản ${user.fullName} (${user.username})`,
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

  // ==========================================
  // COMPANY CALENDAR & ALTERNATING SATURDAY
  // ==========================================
  async getScheduleRule() {
    const rows = await this.prisma.systemSetting.findMany({
      where: { key: { in: ['work_schedule_saturday_mode', 'work_schedule_saturday_anchor'] } },
    });
    const map = Object.fromEntries(rows.map((r) => [r.key, r.value]));
    return {
      saturdayMode: (map.work_schedule_saturday_mode || 'ALTERNATING_SAT') as
        | 'EVERY_SAT_OFF'
        | 'EVERY_SAT_WORK'
        | 'ALTERNATING_SAT',
      saturdayAnchor: map.work_schedule_saturday_anchor || '2026-12-26',
    };
  }

  async updateScheduleRule(dto: { saturdayMode: string; saturdayAnchor?: string }) {
    await this.prisma.systemSetting.upsert({
      where: { key: 'work_schedule_saturday_mode' },
      update: { value: dto.saturdayMode },
      create: { key: 'work_schedule_saturday_mode', value: dto.saturdayMode },
    });
    if (dto.saturdayAnchor) {
      await this.prisma.systemSetting.upsert({
        where: { key: 'work_schedule_saturday_anchor' },
        update: { value: dto.saturdayAnchor },
        create: { key: 'work_schedule_saturday_anchor', value: dto.saturdayAnchor },
      });
    }
    this.emitEvent('calendar_updated', { updatedAt: new Date().toISOString() });
    return this.getScheduleRule();
  }

  private checkSaturdayWork(dateStr: string, mode: string, anchorStr: string): boolean {
    if (mode === 'EVERY_SAT_WORK') return true;
    if (mode === 'EVERY_SAT_OFF') return false;
    const [y, m, d] = dateStr.split('-').map(Number);
    const [ay, am, ad] = anchorStr.split('-').map(Number);
    const dUtc = Date.UTC(y, m - 1, d);
    const aUtc = Date.UTC(ay, am - 1, ad);
    const diffDays = Math.round((dUtc - aUtc) / 86400000);
    const mod = ((diffDays % 14) + 14) % 14;
    return mod === 0;
  }

  async isWorkingDay(dateStr: string): Promise<boolean> {
    const [y, m, d] = dateStr.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    const dow = dt.getDay();
    if (dow === 0) return false;
    const holiday = await this.prisma.companyHoliday.findFirst({
      where: {
        date: { lte: dateStr },
        OR: [{ endDate: null, date: dateStr }, { endDate: { gte: dateStr } }],
      },
    });
    if (holiday) {
      return holiday.type === 'WORK_OVERRIDE';
    }
    if (dow === 6) {
      const rule = await this.getScheduleRule();
      return this.checkSaturdayWork(dateStr, rule.saturdayMode, rule.saturdayAnchor);
    }
    return true;
  }

  async getCompanyCalendar(month: number, year: number, currentUser: any) {
    const rule = await this.getScheduleRule();
    const daysInMonth = new Date(year, month, 0).getDate();
    const monthPrefix = `${year}-${String(month).padStart(2, '0')}`;
    const monthStart = `${monthPrefix}-01`;
    const monthEnd = `${monthPrefix}-${String(daysInMonth).padStart(2, '0')}`;

    const holidays = await this.prisma.companyHoliday.findMany({
      orderBy: { date: 'asc' },
    });

    const leaveWhere: any = {
      status: { in: ['APPROVED', 'PENDING_LEADER', 'PENDING_HR'] },
      startDate: { lte: monthEnd },
      endDate: { gte: monthStart },
    };
    if (['STAFF', 'FIELD_SALE'].includes(currentUser.role)) {
      leaveWhere.OR = [
        { userId: currentUser.id },
        { status: 'APPROVED', user: { departmentId: currentUser.departmentId } },
      ];
    } else if (currentUser.role === 'LEADER') {
      leaveWhere.user = { departmentId: currentUser.departmentId };
    }

    const leaves = await this.prisma.leaveRequest.findMany({
      where: leaveWhere,
      include: { user: { select: { id: true, fullName: true, employeeCode: true, department: true } } },
    });

    const days = [];
    for (let d = 1; d <= daysInMonth; d++) {
      const dateStr = `${monthPrefix}-${String(d).padStart(2, '0')}`;
      const dt = new Date(year, month - 1, d);
      const dow = dt.getDay();
      const isSunday = dow === 0;
      const isSaturday = dow === 6;
      const isWorkingSaturday = isSaturday
        ? this.checkSaturdayWork(dateStr, rule.saturdayMode, rule.saturdayAnchor)
        : false;
      const holiday = holidays.find((h) => {
        const end = h.endDate || h.date;
        return dateStr >= h.date && dateStr <= end;
      });
      const isWorkDay =
        !isSunday &&
        (!isSaturday || isWorkingSaturday) &&
        (!holiday || holiday.type === 'WORK_OVERRIDE');

      const dayLeaves = leaves
        .filter((l) => dateStr >= l.startDate && dateStr <= l.endDate)
        .map((l) => ({
          id: l.id,
          userId: l.userId,
          fullName: l.user?.fullName,
          category: l.category,
          status: l.status,
        }));

      days.push({
        date: dateStr,
        dayOfWeek: dow,
        isSunday,
        isSaturday,
        isWorkingSaturday,
        isWorkDay,
        holiday: holiday || null,
        leaves: dayLeaves,
      });
    }

    return { month, year, rule, holidays, days };
  }

  async createCompanyHoliday(
    dto: { date: string; endDate?: string; name: string; type?: string; isPaid?: boolean; note?: string },
    actorId: string,
  ) {
    if (!dto.date || !dto.name?.trim()) {
      throw new BadRequestException('Vui lòng nhập ngày và tên ngày nghỉ / sự kiện');
    }
    const created = await this.prisma.companyHoliday.create({
      data: {
        date: dto.date,
        endDate: dto.endDate || null,
        name: dto.name.trim(),
        type: dto.type || 'HOLIDAY',
        isPaid: dto.isPaid ?? true,
        note: dto.note || null,
        createdById: actorId,
      },
    });
    this.emitEvent('calendar_updated', { id: created.id });
    return created;
  }

  async deleteCompanyHoliday(id: string) {
    await this.prisma.companyHoliday.delete({ where: { id } }).catch(() => {
      throw new NotFoundException('Không tìm thấy ngày nghỉ');
    });
    this.emitEvent('calendar_updated', { id });
    return { success: true };
  }

  // ==========================================
  // UNIFIED APPROVAL INBOX WITH SMART CONTEXT
  // ==========================================
  async getUnifiedApprovals(currentUser: any) {
    const isLeader = currentUser.role === 'LEADER';
    const isHrOrAdmin = ['HR', 'SUPER_ADMIN'].includes(currentUser.role);
    const isItOrAdmin = ['IT_HELPDESK', 'SUPER_ADMIN'].includes(currentUser.role);

    const items: any[] = [];
    const monthPrefix = new Date().toISOString().slice(0, 7);

    if (isLeader || isHrOrAdmin) {
      const targetStatus = isLeader ? 'PENDING_LEADER' : 'PENDING_HR';
      const leaveWhere: any = { status: targetStatus };
      if (isLeader) leaveWhere.user = { departmentId: currentUser.departmentId };

      const leaves = await this.prisma.leaveRequest.findMany({
        where: leaveWhere,
        include: {
          user: {
            select: {
              id: true,
              fullName: true,
              employeeCode: true,
              departmentId: true,
              department: true,
              leaveQuotas: true,
            },
          },
        },
        orderBy: { createdAt: 'desc' },
      });

      for (const l of leaves) {
        const [concurrentCount, monthLateCount] = await Promise.all([
          l.user.departmentId
            ? this.prisma.leaveRequest.count({
                where: {
                  id: { not: l.id },
                  userId: { not: l.userId },
                  status: { in: ['APPROVED', 'PENDING_LEADER', 'PENDING_HR'] },
                  startDate: { lte: l.endDate },
                  endDate: { gte: l.startDate },
                  user: { departmentId: l.user.departmentId },
                },
              })
            : Promise.resolve(0),
          this.prisma.attendanceLog.count({
            where: { userId: l.userId, date: { startsWith: monthPrefix }, status: 'LATE' },
          }),
        ]);
        const remainingLeave = l.user.leaveQuotas
          .filter((q) => !q.expiresAt || q.expiresAt >= new Date())
          .reduce((s, q) => s + Math.max(0, q.totalDays - q.usedDays), 0);

        items.push({
          id: l.id,
          kind: 'LEAVE',
          title: l.category === 'CLIENT_VISIT_OUT' ? 'Xin đi gặp khách hàng (4G/5G)' : `Đơn nghỉ phép (${l.category})`,
          requesterName: l.user.fullName,
          requesterCode: l.user.employeeCode,
          departmentName: l.user.department?.name || '-',
          status: l.status,
          createdAt: l.createdAt,
          payload: l,
          context: {
            teamConcurrentLeaves: concurrentCount,
            monthLateCount,
            remainingLeaveDays: remainingLeave,
          },
        });
      }

      const corrWhere: any = { status: targetStatus };
      if (isLeader) corrWhere.user = { departmentId: currentUser.departmentId };
      const corrs = await this.prisma.timeCorrectionRequest.findMany({
        where: corrWhere,
        include: {
          user: { select: { id: true, fullName: true, employeeCode: true, department: true } },
        },
        orderBy: { createdAt: 'desc' },
      });

      for (const c of corrs) {
        const [monthLateCount, existingLog] = await Promise.all([
          this.prisma.attendanceLog.count({
            where: { userId: c.userId, date: { startsWith: monthPrefix }, status: 'LATE' },
          }),
          this.prisma.attendanceLog.findUnique({
            where: { userId_date: { userId: c.userId, date: c.targetDate } },
          }),
        ]);
        items.push({
          id: c.id,
          kind: 'TIME_CORRECTION',
          title: `Xin chỉnh sửa giờ công (${c.targetDate})`,
          requesterName: c.user.fullName,
          requesterCode: c.user.employeeCode,
          departmentName: c.user.department?.name || '-',
          status: c.status,
          createdAt: c.createdAt,
          payload: c,
          context: {
            monthLateCount,
            existingCheckIn: existingLog?.checkInAt || null,
            existingCheckOut: existingLog?.checkOutAt || null,
          },
        });
      }
    }

    if (isHrOrAdmin) {
      const userReqs = await this.prisma.userCreationRequest.findMany({
        where: { status: 'PENDING' },
        orderBy: { createdAt: 'desc' },
      });
      for (const ur of userReqs) {
        items.push({
          id: ur.id,
          kind: 'USER_CREATION',
          title: `Yêu cầu cấp tài khoản mới: ${ur.fullName}`,
          requesterName: ur.fullName,
          requesterCode: ur.role,
          departmentName: ur.allowExternalAccess ? 'Cho phép 4G/5G' : 'Chỉ LAN',
          status: ur.status,
          createdAt: ur.createdAt,
          payload: ur,
          context: {},
        });
      }
    }

    if (isItOrAdmin || isLeader) {
      const devReqs = await this.prisma.deviceChangeRequest.findMany({
        where: { status: 'PENDING' },
        orderBy: { createdAt: 'desc' },
      });
      for (const dr of devReqs) {
        items.push({
          id: dr.id,
          kind: 'DEVICE_CHANGE',
          title: `Yêu cầu đổi máy PC: ${dr.hostname}`,
          requesterName: dr.hostname,
          requesterCode: dr.ipAddress,
          departmentName: 'Thiết bị LAN',
          status: dr.status,
          createdAt: dr.createdAt,
          payload: dr,
          context: {},
        });
      }
    }

    if (isItOrAdmin) {
      const pwReqs = await this.prisma.passwordResetRequest.findMany({
        where: { status: 'PENDING' },
        orderBy: { createdAt: 'desc' },
      });
      for (const pr of pwReqs) {
        items.push({
          id: pr.id,
          kind: 'PASSWORD_RESET',
          title: `Yêu cầu cấp lại mật khẩu: ${pr.username}`,
          requesterName: pr.username,
          requesterCode: 'Quên MK',
          departmentName: 'IT Helpdesk',
          status: pr.status,
          createdAt: pr.createdAt,
          payload: pr,
          context: {},
        });
      }
    }

    if (currentUser.role === 'SUPER_ADMIN') {
      const unameReqs = await this.prisma.usernameChangeRequest.findMany({
        where: { status: 'PENDING' },
        include: { user: { include: { department: true } } },
        orderBy: { createdAt: 'desc' },
      });
      for (const ur of unameReqs) {
        items.push({
          id: ur.id,
          kind: 'USERNAME_CHANGE',
          title: `Xin đổi tên đăng nhập: ${ur.currentUsername} → ${ur.newUsername}`,
          requesterName: ur.user.fullName,
          requesterCode: ur.user.employeeCode,
          departmentName: ur.user.department?.name || 'Chưa phân nhóm',
          status: ur.status,
          createdAt: ur.createdAt,
          payload: ur,
          context: {},
        });
      }
    }

    items.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    return items;
  }

  async requestUsernameChange(
    userId: string,
    dto: { newUsername: string; password: string; reason?: string },
  ) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException('Không tìm thấy tài khoản');
    const valid = await bcrypt.compare(String(dto.password || ''), user.passwordHash);
    if (!valid) {
      throw new BadRequestException('Mật khẩu hiện tại không chính xác');
    }
    const nextUname = String(dto.newUsername || '').trim().toLowerCase();
    if (!/^[a-z0-9._-]{3,32}$/.test(nextUname)) {
      throw new BadRequestException(
        'Tên đăng nhập mới phải dài 3-32 ký tự, chỉ gồm chữ thường a-z, số 0-9, dấu chấm, _ hoặc -',
      );
    }
    if (nextUname === user.username) {
      throw new BadRequestException('Tên đăng nhập mới trùng với tên đăng nhập hiện tại');
    }
    const conflict = await this.prisma.user.findUnique({ where: { username: nextUname } });
    if (conflict) {
      throw new BadRequestException(`Tên đăng nhập "${nextUname}" đã tồn tại`);
    }
    const existingPending = await this.prisma.usernameChangeRequest.findFirst({
      where: { userId, status: 'PENDING' },
    });
    if (existingPending) {
      throw new BadRequestException('Bạn đang có một yêu cầu đổi tên đăng nhập chờ Dev duyệt');
    }
    const req = await this.prisma.usernameChangeRequest.create({
      data: {
        userId,
        currentUsername: user.username,
        newUsername: nextUname,
        reason: dto.reason?.trim() || null,
        status: 'PENDING',
      },
    });
    this.emitEvent('hr_request_created', {
      kind: 'USERNAME_CHANGE',
      id: req.id,
      userId,
      fullName: user.fullName,
      currentUsername: user.username,
      newUsername: nextUname,
    });
    return req;
  }

  async listUsernameChangeRequests(currentUser: any) {
    const where: any = currentUser.role === 'SUPER_ADMIN' ? {} : { userId: currentUser.id };
    return this.prisma.usernameChangeRequest.findMany({
      where,
      include: { user: { select: { id: true, fullName: true, employeeCode: true, role: true } } },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
  }

  async reviewUsernameChange(
    id: string,
    reviewerId: string,
    action: 'APPROVE' | 'REJECT',
    rejectedReason?: string,
  ) {
    const req = await this.prisma.usernameChangeRequest.findUnique({
      where: { id },
      include: { user: true },
    });
    if (!req || req.status !== 'PENDING') {
      throw new BadRequestException('Yêu cầu không tồn tại hoặc đã được xử lý');
    }
    if (action === 'APPROVE') {
      const conflict = await this.prisma.user.findFirst({
        where: { username: req.newUsername, id: { not: req.userId } },
      });
      if (conflict) {
        throw new BadRequestException(`Tên đăng nhập "${req.newUsername}" đã có người khác dùng`);
      }
      await this.prisma.user.update({
        where: { id: req.userId },
        data: { username: req.newUsername },
      });
      await this.prisma.auditLog.create({
        data: {
          actorId: reviewerId,
          action: 'CHANGE_USERNAME',
          targetType: 'USER',
          targetId: req.userId,
          detailsJson: JSON.stringify({ from: req.currentUsername, to: req.newUsername }),
        },
      });
    }
    const updated = await this.prisma.usernameChangeRequest.update({
      where: { id },
      data: {
        status: action === 'APPROVE' ? 'APPROVED' : 'REJECTED',
        reviewedById: reviewerId,
        rejectedReason: action === 'REJECT' ? rejectedReason || null : null,
      },
    });
    this.emitEvent('hr_request_updated', {
      kind: 'USERNAME_CHANGE',
      id: updated.id,
      userId: req.userId,
      fullName: req.user.fullName,
      status: updated.status,
      newUsername: req.newUsername,
    });
    return updated;
  }
}
