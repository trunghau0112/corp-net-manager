import { Body, Controller, Get, Param, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { AuthGuard, Roles, RolesGuard } from '../auth/auth.guard';
import { DevicesService } from './devices.service';
import { ChatGateway } from '../chat/chat.gateway';

@UseGuards(AuthGuard, RolesGuard)
@Controller('api/devices')
export class DevicesController {
  constructor(
    private devicesService: DevicesService,
    private chatGateway: ChatGateway,
  ) {}

  @Roles('IT_HELPDESK', 'SUPER_ADMIN')
  @Get()
  listDevices() {
    return this.devicesService.listDevices();
  }

  @Roles('IT_HELPDESK', 'SUPER_ADMIN')
  @Patch(':id/lock')
  toggleLock(@Param('id') id: string, @Body() body: { isLocked: boolean }) {
    return this.devicesService.toggleDeviceLock(id, body.isLocked);
  }

  @Roles('IT_HELPDESK', 'SUPER_ADMIN')
  @Post(':id/unbind')
  unbindDevice(@Param('id') id: string) {
    return this.devicesService.unbindDevice(id);
  }

  @Roles('IT_HELPDESK', 'SUPER_ADMIN')
  @Post(':id/wol')
  wakeOnLan(@Param('id') id: string) {
    return this.devicesService.sendWakeOnLan(id);
  }

  @Roles('IT_HELPDESK', 'LEADER', 'SUPER_ADMIN')
  @Get('change-requests')
  listChangeRequests() {
    return this.devicesService.listDeviceChangeRequests();
  }

  @Roles('IT_HELPDESK', 'LEADER', 'SUPER_ADMIN')
  @Post('change-requests/:id/review')
  reviewChangeRequest(
    @Param('id') id: string,
    @Body() body: { approve: boolean },
    @Req() req: any,
  ) {
    return this.devicesService.reviewDeviceChange(id, req.user.id, body.approve);
  }

  @Get('tickets')
  listTickets(@Req() req: any) {
    return this.devicesService.listTickets(req.user);
  }

  @Post('tickets')
  async createTicket(
    @Body() body: { title: string; description: string; priority?: string; deviceId?: string },
    @Req() req: any,
  ) {
    const ticket = await this.devicesService.createTicket(req.user.id, body);
    this.chatGateway.server.emit('ticket_created', ticket);
    return ticket;
  }

  @Roles('IT_HELPDESK', 'SUPER_ADMIN')
  @Post('tickets/:id/claim')
  async claimTicket(@Param('id') id: string, @Req() req: any) {
    const ticket = await this.devicesService.claimTicket(id, req.user.id);
    this.chatGateway.server.emit('ticket_updated', ticket);
    return ticket;
  }

  @Post('tickets/:id/comments')
  async addComment(
    @Param('id') id: string,
    @Body() body: { content: string },
    @Req() req: any,
  ) {
    const ticket = await this.devicesService.addTicketComment(id, req.user, body.content);
    this.chatGateway.server.emit('ticket_updated', ticket);
    return ticket;
  }

  @Roles('HR', 'IT_HELPDESK', 'SUPER_ADMIN')
  @Patch('tickets/:id')
  async updateTicket(@Param('id') id: string, @Body() body: { status: string }, @Req() req: any) {
    const ticket = await this.devicesService.updateTicketStatus(id, body.status, req.user);
    this.chatGateway.server.emit('ticket_updated', ticket);
    return ticket;
  }

  @Post('tickets/:id/delete')
  async deleteTicket(@Param('id') id: string, @Req() req: any) {
    const res = await this.devicesService.deleteTicket(id, req.user);
    this.chatGateway.server.emit('ticket_updated', { id });
    return res;
  }

  @Roles('IT_HELPDESK', 'HR', 'SUPER_ADMIN')
  @Get('assets')
  listAssets() {
    return this.devicesService.listAssets();
  }

  @Roles('IT_HELPDESK', 'SUPER_ADMIN')
  @Post('assets')
  createAsset(@Body() body: any) {
    return this.devicesService.createAsset(body);
  }

  @Roles('SUPER_ADMIN', 'IT_HELPDESK', 'HR')
  @Get('settings')
  getSettings() {
    return this.devicesService.getSettings();
  }

  @Roles('SUPER_ADMIN', 'IT_HELPDESK', 'HR')
  @Post('settings')
  updateSetting(@Body() body: { key: string; value: string }) {
    return this.devicesService.updateSetting(body.key, body.value);
  }

  @Roles('IT_HELPDESK', 'SUPER_ADMIN')
  @Get('server-health')
  getServerHealth() {
    return this.devicesService.getServerHealth();
  }
}
