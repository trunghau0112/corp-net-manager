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
import { AuthGuard, getClientIp } from '../auth/auth.guard';
import { AttendanceService } from './attendance.service';

const uploadDir = path.join(process.cwd(), 'uploads', 'sale-visits');
fs.mkdirSync(uploadDir, { recursive: true });

@UseGuards(AuthGuard)
@Controller('api/attendance')
export class AttendanceController {
  constructor(private attendanceService: AttendanceService) {}

  @Post('pc-checkin')
  directPcCheckIn(
    @Body() body: { hardwareUuid: string; hostname: string; macAddresses: string[] },
    @Req() req: any,
  ) {
    return this.attendanceService.directPcCheckIn(req.user, body, getClientIp(req));
  }

  @Post('qr-challenge')
  createQrChallenge(
    @Body() body: { hardwareUuid: string; hostname: string; macAddresses: string[] },
    @Req() req: any,
  ) {
    return this.attendanceService.createQrChallenge(req.user, body, getClientIp(req));
  }

  @Post('qr-verify')
  verifyQrChallenge(
    @Body() body: { token: string; mobileDeviceId?: string },
    @Req() req: any,
  ) {
    return this.attendanceService.verifyQrChallenge(
      body.token,
      req.user,
      body.mobileDeviceId,
      getClientIp(req),
    );
  }

  @Post('checkout')
  checkOut(@Req() req: any) {
    return this.attendanceService.checkOut(req.user.id);
  }

  @Post('logs/:id/confirm')
  confirmAutoCheckout(@Param('id') id: string, @Req() req: any) {
    return this.attendanceService.confirmAutoCheckout(id, req.user.id);
  }

  @Get('logs')
  listLogs(
    @Req() req: any,
    @Query('month') month?: string,
    @Query('year') year?: string,
  ) {
    return this.attendanceService.listAttendanceLogs(
      req.user,
      month ? Number(month) : undefined,
      year ? Number(year) : undefined,
    );
  }

  @Post('sale-visit')
  @UseInterceptors(
    FileInterceptor('photo', {
      storage: diskStorage({
        destination: uploadDir,
        filename: (_req, file, cb) => {
          const unique = `${Date.now()}-${Math.round(Math.random() * 1e6)}`;
          cb(null, `${unique}${path.extname(file.originalname || '.jpg')}`);
        },
      }),
      limits: { fileSize: 10 * 1024 * 1024 },
      fileFilter: (_req, file, cb) => {
        if (!file.mimetype.startsWith('image/')) {
          return cb(new Error('Chỉ chấp nhận tệp hình ảnh'), false);
        }
        cb(null, true);
      },
    }),
  )
  async recordSaleVisit(
    @UploadedFile() file: Express.Multer.File,
    @Body()
    body: {
      clientName: string;
      note?: string;
      latitude: number;
      longitude: number;
      addressText?: string;
    },
    @Req() req: any,
  ) {
    const photoPath = file ? `/uploads/sale-visits/${file.filename}` : '';
    try {
      return await this.attendanceService.recordSaleVisit(req.user.id, {
        ...body,
        photoPath,
      });
    } catch (err) {
      if (file?.path && fs.existsSync(file.path)) {
        fs.unlinkSync(file.path);
      }
      throw err;
    }
  }

  @Get('sale-visits')
  listSaleVisits(@Req() req: any, @Query('date') date?: string) {
    return this.attendanceService.listSaleVisits(req.user, date);
  }

  @Get('reverse-geocode')
  async reverseGeocode(@Query('lat') lat: string, @Query('lon') lon: string) {
    const nLat = Number(lat);
    const nLon = Number(lon);
    if (!lat || !lon || !Number.isFinite(nLat) || !Number.isFinite(nLon)) {
      return { address: '' };
    }
    try {
      const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}&accept-language=vi`;
      const res = await fetch(url, {
        headers: { 'User-Agent': 'LAN-HR-Enterprise/1.0' },
      });
      if (!res.ok) return { address: '' };
      const data: any = await res.json();
      return { address: data.display_name || '' };
    } catch {
      return { address: '' };
    }
  }
}
