import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { diskStorage } from 'multer';
import * as fs from 'fs';
import * as path from 'path';
import { Response } from 'express';
import { AuthGuard, Roles, RolesGuard } from '../auth/auth.guard';
import { HrService } from './hr.service';

const HR_DOCS_DIR = path.join(process.cwd(), 'uploads', 'hr-docs');
fs.mkdirSync(HR_DOCS_DIR, { recursive: true });

@UseGuards(AuthGuard, RolesGuard)
@Controller('api/hr')
export class HrController {
  constructor(private hrService: HrService) {}

  @Get('departments')
  listDepartments() {
    return this.hrService.listDepartments();
  }

  @Roles('HR', 'SUPER_ADMIN')
  @Post('departments')
  createDepartment(@Body() body: { name: string; code: string; leaderId?: string }) {
    return this.hrService.createDepartment(body);
  }

  @Get('users')
  listUsers(
    @Req() req: any,
    @Query('departmentId') departmentId?: string,
    @Query('search') search?: string,
    @Query('activeOnly') activeOnly?: string,
  ) {
    const activeFilter: boolean | 'all' | undefined =
      activeOnly === 'all' ? 'all' : activeOnly === 'false' ? false : true;
    return this.hrService.listUsers(req.user, { departmentId, search, activeOnly: activeFilter });
  }

  @Roles('HR', 'IT_HELPDESK', 'SUPER_ADMIN')
  @Post('users')
  createUser(@Body() body: any) {
    return this.hrService.createUser(body);
  }

  @Roles('HR', 'SUPER_ADMIN')
  @Patch('users/:id')
  updateUser(@Param('id') id: string, @Body() body: any, @Req() req: any) {
    return this.hrService.updateUser(id, body, req.user.role);
  }

  @Roles('HR', 'IT_HELPDESK', 'SUPER_ADMIN')
  @Post('users/:id/reset-password')
  resetUserPassword(
    @Param('id') id: string,
    @Body() body: { password?: string },
    @Req() req: any,
  ) {
    return this.hrService.resetUserPassword(id, req.user.id, body?.password);
  }

  @Roles('HR', 'SUPER_ADMIN')
  @Post('users/:id/offboard')
  offboardUser(@Param('id') id: string, @Req() req: any) {
    return this.hrService.offboardUser(id, req.user.id);
  }

  @Roles('HR', 'SUPER_ADMIN')
  @Post('users/:id/rehire')
  rehireUser(@Param('id') id: string, @Req() req: any) {
    return this.hrService.rehireUser(id, req.user.id);
  }

  @Roles('IT_HELPDESK', 'SUPER_ADMIN')
  @Delete('users/:id')
  deleteUser(@Param('id') id: string, @Req() req: any) {
    return this.hrService.deleteUser(id, req.user.id, req.user.role);
  }

  @Roles('HR', 'SUPER_ADMIN', 'IT_HELPDESK')
  @Get('audit-logs')
  listAuditLogs() {
    return this.hrService.listAuditLogs();
  }

  @Roles('HR', 'SUPER_ADMIN', 'LEADER')
  @Get('users/:id/documents')
  listUserDocuments(@Param('id') id: string) {
    return this.hrService.listUserDocuments(id);
  }

  @Roles('HR', 'SUPER_ADMIN')
  @Post('users/:id/documents')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: diskStorage({
        destination: HR_DOCS_DIR,
        filename: (_req, file, cb) => {
          const ext = path.extname(file.originalname || '');
          cb(null, `hrdoc_${Date.now()}_${Math.random().toString(36).slice(2, 7)}${ext}`);
        },
      }),
      limits: { fileSize: 20 * 1024 * 1024 },
    }),
  )
  uploadUserDocument(
    @Param('id') id: string,
    @UploadedFile() file: Express.Multer.File,
    @Body() body: { docType?: string; title?: string },
    @Req() req: any,
  ) {
    if (!file) throw new BadRequestException('Vui lòng chọn tệp hồ sơ cần tải lên');
    const originalName = Buffer.from(file.originalname || 'document', 'latin1').toString('utf8');
    return this.hrService.addUserDocument(id, req.user.id, {
      docType: body.docType || 'OTHER',
      title: body.title?.trim() || originalName,
      fileUrl: `/uploads/hr-docs/${file.filename}`,
      fileName: originalName,
      fileSize: file.size || 0,
    });
  }

  @Roles('HR', 'SUPER_ADMIN')
  @Delete('documents/:docId')
  deleteUserDocument(@Param('docId') docId: string, @Req() req: any) {
    return this.hrService.deleteUserDocument(docId, req.user.id);
  }

  // Company Calendar & Alternating Saturday Rules
  @Get('calendar')
  getCompanyCalendar(
    @Query('month') month: string,
    @Query('year') year: string,
    @Req() req: any,
  ) {
    const now = new Date();
    const m = month ? Number(month) : now.getMonth() + 1;
    const y = year ? Number(year) : now.getFullYear();
    return this.hrService.getCompanyCalendar(m, y, req.user);
  }

  @Roles('HR', 'SUPER_ADMIN')
  @Post('calendar/schedule-rule')
  updateScheduleRule(
    @Body() body: { saturdayMode: string; saturdayAnchor?: string },
  ) {
    return this.hrService.updateScheduleRule(body);
  }

  @Roles('HR', 'SUPER_ADMIN')
  @Post('calendar/holidays')
  createCompanyHoliday(
    @Body()
    body: {
      date: string;
      endDate?: string;
      name: string;
      type?: string;
      isPaid?: boolean;
      note?: string;
    },
    @Req() req: any,
  ) {
    return this.hrService.createCompanyHoliday(body, req.user.id);
  }

  @Roles('HR', 'SUPER_ADMIN')
  @Delete('calendar/holidays/:id')
  deleteCompanyHoliday(@Param('id') id: string) {
    return this.hrService.deleteCompanyHoliday(id);
  }

  // Unified Approval Inbox
  @Roles('LEADER', 'HR', 'IT_HELPDESK', 'SUPER_ADMIN')
  @Get('approvals')
  getUnifiedApprovals(@Req() req: any) {
    return this.hrService.getUnifiedApprovals(req.user);
  }

  @Post('username-change-requests')
  requestUsernameChange(
    @Req() req: any,
    @Body() body: { newUsername: string; password: string; reason?: string },
  ) {
    return this.hrService.requestUsernameChange(req.user.id, body);
  }

  @Get('username-change-requests')
  listUsernameChangeRequests(@Req() req: any) {
    return this.hrService.listUsernameChangeRequests(req.user);
  }

  @Roles('SUPER_ADMIN')
  @Post('username-change-requests/:id/review')
  reviewUsernameChange(
    @Param('id') id: string,
    @Body() body: { action: 'APPROVE' | 'REJECT'; rejectedReason?: string },
    @Req() req: any,
  ) {
    return this.hrService.reviewUsernameChange(id, req.user.id, body.action, body.rejectedReason);
  }

  @Get('leave-quotas')
  getLeaveQuotas(@Req() req: any) {
    return this.hrService.getLeaveQuotas(req.user);
  }

  @Roles('HR', 'SUPER_ADMIN')
  @Post('leave-quotas/grant')
  grantLeaveQuota(
    @Body() body: { userIds: string[]; totalDays: number; expiresAt?: string; note?: string },
    @Req() req: any,
  ) {
    return this.hrService.grantLeaveQuota({ ...body, grantedById: req.user.id });
  }

  @Get('leave-requests')
  listLeaveRequests(@Req() req: any) {
    return this.hrService.listLeaveRequests(req.user);
  }

  @Post('leave-requests')
  createLeaveRequest(
    @Body() body: { category: string; startDate: string; endDate: string; reason: string },
    @Req() req: any,
  ) {
    return this.hrService.createLeaveRequest(req.user.id, body);
  }

  @Roles('LEADER', 'HR', 'SUPER_ADMIN')
  @Post('leave-requests/:id/review')
  reviewLeaveRequest(
    @Param('id') id: string,
    @Body() body: { action: 'APPROVE' | 'REJECT'; rejectedReason?: string },
    @Req() req: any,
  ) {
    return this.hrService.reviewLeaveRequest(id, req.user, body.action, body.rejectedReason);
  }

  @Get('time-corrections')
  listTimeCorrections(@Req() req: any) {
    return this.hrService.listTimeCorrections(req.user);
  }

  @Post('time-corrections')
  createTimeCorrection(
    @Body()
    body: { targetDate: string; requestedCheckIn?: string; requestedCheckOut?: string; reason: string },
    @Req() req: any,
  ) {
    return this.hrService.createTimeCorrection(req.user.id, body);
  }

  @Roles('LEADER', 'HR', 'SUPER_ADMIN')
  @Post('time-corrections/:id/review')
  reviewTimeCorrection(
    @Param('id') id: string,
    @Body() body: { action: 'APPROVE' | 'REJECT'; rejectedReason?: string },
    @Req() req: any,
  ) {
    return this.hrService.reviewTimeCorrection(id, req.user, body.action, body.rejectedReason);
  }

  @Roles('HR', 'LEADER', 'SUPER_ADMIN')
  @Get('payroll/summary')
  getPayrollSummary(
    @Query('month') month: string,
    @Query('year') year: string,
    @Query('departmentId') departmentId: string | undefined,
    @Req() req: any,
  ) {
    const now = new Date();
    return this.hrService.getPayrollSummary(
      Number(month) || now.getMonth() + 1,
      Number(year) || now.getFullYear(),
      departmentId,
      req.user,
    );
  }

  @Roles('HR', 'SUPER_ADMIN')
  @Get('payroll/export')
  async exportPayroll(
    @Query('month') month: string,
    @Query('year') year: string,
    @Query('departmentId') departmentId: string,
    @Res() res: Response,
  ) {
    const now = new Date();
    const m = Number(month) || now.getMonth() + 1;
    const y = Number(year) || now.getFullYear();
    const buf = await this.hrService.exportPayrollExcel(m, y, departmentId);
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="BangCong_${m}_${y}.xlsx"`,
    );
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.send(buf);
  }

  @Roles('HR', 'SUPER_ADMIN')
  @Post('payroll/lock')
  lockPayroll(
    @Body() body: { month: number; year: number; departmentId?: string },
    @Req() req: any,
  ) {
    return this.hrService.lockPayroll(body.month, body.year, req.user.id, body.departmentId);
  }

  @Get('directory')
  getDirectory(@Req() req: any) {
    return this.hrService.getCompanyDirectory(req.user);
  }

  @Get('user-requests')
  listUserRequests(@Req() req: any) {
    return this.hrService.listUserCreationRequests(req.user);
  }

  @Roles('LEADER', 'HR', 'SUPER_ADMIN')
  @Post('user-requests')
  createUserRequest(@Body() body: any, @Req() req: any) {
    return this.hrService.createUserCreationRequest(req.user.id, {
      ...body,
      departmentId: body.departmentId || req.user.departmentId,
    });
  }

  @Roles('HR', 'SUPER_ADMIN')
  @Post('user-requests/:id/review')
  reviewUserRequest(
    @Param('id') id: string,
    @Body() body: { approve: boolean; employeeCode?: string; username?: string },
    @Req() req: any,
  ) {
    return this.hrService.reviewUserCreationRequest(
      id,
      req.user.id,
      body.approve,
      body.employeeCode,
      body.username,
    );
  }

  @Roles('LEADER', 'HR', 'SUPER_ADMIN')
  @Post('user-requests/:id/delete')
  deleteUserRequest(@Param('id') id: string, @Req() req: any) {
    return this.hrService.deleteUserCreationRequest(id, req.user);
  }

  @Roles('IT_HELPDESK', 'HR', 'SUPER_ADMIN')
  @Post('users/:id/unbind-mobile')
  unbindMobile(@Param('id') id: string) {
    return this.hrService.unbindMobileDevice(id);
  }
}
