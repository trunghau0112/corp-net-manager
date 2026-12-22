import { Body, Controller, Get, Param, Post, Query, Req, UseGuards } from '@nestjs/common';
import { AuthGuard, getClientIp, Roles, RolesGuard } from './auth.guard';
import { AuthService } from './auth.service';
import { ChatGateway } from '../chat/chat.gateway';
import { AttendanceService } from '../attendance/attendance.service';

@Controller('api/auth')
export class AuthController {
  private approvedQrCache = new Map<string, { token: string; user: any }>();

  constructor(
    private authService: AuthService,
    private chatGateway: ChatGateway,
    private attendanceService: AttendanceService,
  ) {}

  @Post('login')
  login(
    @Body() body: { username: string; password: string; mobileDeviceId?: string },
    @Req() req: any,
  ) {
    return this.authService.login(
      body.username,
      body.password,
      getClientIp(req),
      body.mobileDeviceId,
    );
  }

  @Post('forgot-password')
  forgotPassword(
    @Body()
    body: {
      username: string;
      verificationInfo: string;
      hostname?: string;
      socketSessionId?: string;
    },
    @Req() req: any,
  ) {
    return this.authService.createForgotPasswordRequest({
      ...body,
      clientIp: getClientIp(req),
    });
  }

  @UseGuards(AuthGuard)
  @Get('me')
  getMe(@Req() req: any) {
    return this.authService.getMe(req.user.id);
  }

  @UseGuards(AuthGuard)
  @Post('change-password')
  changePassword(
    @Body() body: { oldPassword: string; newPassword: string },
    @Req() req: any,
  ) {
    return this.authService.changePassword(req.user.id, body.oldPassword, body.newPassword);
  }

  @UseGuards(AuthGuard, RolesGuard)
  @Roles('IT_HELPDESK', 'SUPER_ADMIN')
  @Get('reset-requests')
  listResetRequests() {
    return this.authService.listPasswordResetRequests();
  }

  @UseGuards(AuthGuard, RolesGuard)
  @Roles('IT_HELPDESK', 'SUPER_ADMIN')
  @Post('reset-requests/:id/approve')
  approveReset(@Param('id') id: string, @Req() req: any) {
    return this.authService.approvePasswordReset(id, req.user.id);
  }

  @Post('verify-it-exit-pin')
  verifyItExitPin(@Body() body: { pin: string }) {
    return this.authService.verifyItExitPin(body?.pin);
  }

  // --- Zalo-style PC QR Login ---
  @Post('qr-login/init')
  initQrLogin(
    @Body() body: { hardwareUuid: string; hostname: string; macAddresses: string[] },
    @Req() req: any,
  ) {
    return this.authService.initQrLoginSession(body, getClientIp(req));
  }

  @UseGuards(AuthGuard)
  @Get('qr-login/inspect')
  inspectQrLogin(@Query('token') token: string, @Req() req: any) {
    return this.authService.inspectQrLoginSession(token, getClientIp(req));
  }

  @UseGuards(AuthGuard)
  @Post('qr-login/confirm')
  async confirmQrLogin(
    @Body() body: { sessionToken: string; mobileDeviceId?: string },
    @Req() req: any,
  ) {
    const result = await this.authService.confirmQrLoginSession(
      body.sessionToken,
      req.user,
      body.mobileDeviceId,
      getClientIp(req),
    );
    // Auto record office Check-in on that PC
    await this.attendanceService.recordOfficeCheckIn(req.user, result.deviceId, result.pcIp);
    const payload = { token: result.token, user: result.user };
    this.approvedQrCache.set(body.sessionToken, payload);
    setTimeout(() => this.approvedQrCache.delete(body.sessionToken), 120 * 1000);
    // Push login token + user straight to the waiting PC Desktop Agent!
    this.chatGateway.server.to(`qrlogin:${body.sessionToken}`).emit('qr_login_approved', payload);
    return { success: true, message: `Đã đăng nhập & Check-in PC cho ${req.user.fullName}` };
  }

  @Get('qr-login/poll')
  pollQrLogin(@Query('token') token: string) {
    const data = this.approvedQrCache.get(token);
    if (!data) return { approved: false };
    this.approvedQrCache.delete(token);
    return { approved: true, ...data };
  }
}
