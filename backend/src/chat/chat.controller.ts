import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  Req,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { diskStorage } from 'multer';
import * as path from 'path';
import * as fs from 'fs';
import { AuthGuard, Roles, RolesGuard } from '../auth/auth.guard';
import { ChatService } from './chat.service';
import { ChatGateway } from './chat.gateway';

const chatUploadDir = path.join(process.cwd(), 'uploads', 'chat');
fs.mkdirSync(chatUploadDir, { recursive: true });

@UseGuards(AuthGuard, RolesGuard)
@Controller('api/chat')
export class ChatController {
  constructor(
    private chatService: ChatService,
    private chatGateway: ChatGateway,
  ) {}

  @Get('rooms')
  listRooms(@Req() req: any) {
    return this.chatService.listRooms(req.user.id);
  }

  @Get('sync')
  sync(@Req() req: any, @Query('roomId') roomId?: string) {
    return this.chatService.syncState(req.user.id, roomId);
  }

  @Post('rooms/:roomId/typing')
  setTyping(@Param('roomId') roomId: string, @Req() req: any) {
    this.chatService.setTyping(roomId, req.user.id, req.user.fullName || req.user.username);
    this.chatGateway.server.to(`room:${roomId}`).emit('user_typing', {
      roomId,
      userId: req.user.id,
      fullName: req.user.fullName || req.user.username,
    });
    return { ok: true };
  }

  @Post('rooms/group')
  createGroup(@Body() body: { name: string; memberIds: string[] }, @Req() req: any) {
    return this.chatService.createGroupRoom(req.user.id, body.name, body.memberIds);
  }

  @Post('rooms/direct')
  getOrCreateDirect(@Body() body: { targetUserId: string }, @Req() req: any) {
    return this.chatService.getOrCreateDirectRoom(req.user.id, body.targetUserId);
  }

  @Get('rooms/:roomId/messages')
  listMessages(@Param('roomId') roomId: string, @Req() req: any, @Query('q') q?: string) {
    return this.chatService.listMessages(roomId, req.user.id, q);
  }

  @Post('rooms/:roomId/messages')
  async sendMessage(
    @Param('roomId') roomId: string,
    @Body()
    body: {
      content: string;
      messageType?: string;
      attachmentUrl?: string;
      attachmentName?: string;
      replyToId?: string;
    },
    @Req() req: any,
  ) {
    const msg = await this.chatService.sendMessage(req.user.id, { ...body, roomId });
    await this.chatGateway.emitNewMessageToRoom(roomId, msg);
    return msg;
  }

  @Post('upload')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: diskStorage({
        destination: chatUploadDir,
        filename: (_req, file, cb) => {
          const unique = `${Date.now()}-${Math.round(Math.random() * 1e6)}`;
          cb(null, `${unique}${path.extname(file.originalname)}`);
        },
      }),
    }),
  )
  uploadFile(@UploadedFile() file: Express.Multer.File) {
    return {
      url: `/uploads/chat/${file.filename}`,
      originalName: file.originalname,
      mimeType: file.mimetype,
      size: file.size,
    };
  }

  @Post('messages/:id/recall')
  async recallMessage(@Param('id') id: string, @Req() req: any) {
    const msg = await this.chatService.recallMessage(id, req.user.id);
    this.chatGateway.server.to(`room:${msg.roomId}`).emit('message_updated', msg);
    return msg;
  }

  @Post('messages/:id/react')
  async reactMessage(
    @Param('id') id: string,
    @Body() body: { emoji: string },
    @Req() req: any,
  ) {
    const msg = await this.chatService.toggleReaction(id, req.user.id, body.emoji);
    this.chatGateway.server.to(`room:${msg.roomId}`).emit('message_updated', msg);
    return msg;
  }

  @Post('status')
  async updateStatus(@Body() body: { workStatus: string }, @Req() req: any) {
    const updated = await this.chatService.updateWorkStatus(req.user.id, body.workStatus);
    this.chatGateway.server.emit('user_status_changed', {
      userId: req.user.id,
      workStatus: body.workStatus,
    });
    return updated;
  }

  @Get('announcements')
  listAnnouncements(@Req() req: any) {
    return this.chatService.listAnnouncements(req.user.id);
  }

  @Roles('SUPER_ADMIN', 'HR', 'LEADER')
  @Post('announcements')
  createAnnouncement(
    @Body() body: { title: string; content: string; isMandatory?: boolean },
    @Req() req: any,
  ) {
    return this.chatService.createAnnouncement(req.user.id, body);
  }

  @Post('announcements/:id/read')
  markRead(@Param('id') id: string, @Req() req: any) {
    return this.chatService.markAnnouncementRead(id, req.user.id);
  }
}
