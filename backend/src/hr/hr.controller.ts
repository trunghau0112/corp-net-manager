import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { Response } from 'express';
import { AuthGuard, Roles, RolesGuard } from '../auth/auth.guard';
import { HrService } from './hr.service';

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
  ) {
    return this.hrService.listUsers(req.user, { departmentId, search });
  }

  @Roles('HR', 'IT_HELPDESK', 'SUPER_ADMIN')
  @Post('users')
  createUser(@Body() body: any) {
    return this.hrService.createUser(body);
  }

  @Roles('HR', 'SUPER_ADMIN')
  @Patch('users/:id')
  updateUser(@Param('id') id: string, @Body() body: any) {
    return this.hrService.updateUser(id, body);
  }

  @Roles('HR', 'SUPER_ADMIN')
  @Post('users/:id/offboard')
  offboardUser(@Param('id') id: string, @Req() req: any) {
    return this.hrService.offboardUser(id, req.user.id);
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
