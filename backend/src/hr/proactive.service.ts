import { Injectable, OnModuleDestroy, OnModuleInit, Optional } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { ChatGateway } from '../chat/chat.gateway';
import { HrService } from './hr.service';

@Injectable()
export class ProactiveService implements OnModuleInit, OnModuleDestroy {
  private timer: NodeJS.Timeout | null = null;
  private lastMorningCheckDate = '';
  private lastEveningCheckDate = '';

  constructor(
    private prisma: PrismaService,
    private hrService: HrService,
    @Optional() private chatGateway?: ChatGateway,
  ) {}

  onModuleInit() {
    this.timer = setInterval(() => {
      this.tick().catch(() => {});
    }, 60 * 1000);
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  private async tick() {
    const now = new Date();
    const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const hhmm = now.getHours() * 60 + now.getMinutes();

    const isWork = await this.hrService.isWorkingDay(todayStr);
    if (!isWork) return;

    // 08:40 Morning Check-in Nudge
    if (hhmm >= 8 * 60 + 40 && hhmm < 9 * 60 && this.lastMorningCheckDate !== todayStr) {
      this.lastMorningCheckDate = todayStr;
      const activeUsers = await this.prisma.user.findMany({
        where: { isActive: true, role: { in: ['STAFF', 'FIELD_SALE', 'LEADER', 'HR', 'IT_HELPDESK'] } },
        select: { id: true, fullName: true },
      });
      const logsToday = await this.prisma.attendanceLog.findMany({
        where: { date: todayStr },
        select: { userId: true },
      });
      const checkedInSet = new Set(logsToday.map((l) => l.userId));
      const missing = activeUsers.filter((u) => !checkedInSet.has(u.id));

      for (const u of missing) {
        this.chatGateway?.server?.emit('proactive_nudge', {
          targetUserId: u.id,
          title: 'Nhắc nhở Check-in',
          body: `Đã 08:40 (${todayStr}), bạn chưa Check-in ca làm việc hôm nay.`,
        });
      }
      if (missing.length > 0) {
        await this.sendExternalAlert(
          `[LAN-HR] 08:40 ngày ${todayStr}: Có ${missing.length} nhân sự chưa Check-in: ${missing.map((m) => m.fullName).slice(0, 8).join(', ')}`,
        );
      }
    }

    // 17:45 Evening Check-out Nudge
    if (hhmm >= 17 * 60 + 45 && hhmm < 18 * 60 + 15 && this.lastEveningCheckDate !== todayStr) {
      this.lastEveningCheckDate = todayStr;
      const openLogs = await this.prisma.attendanceLog.findMany({
        where: { date: todayStr, checkInAt: { not: null }, checkOutAt: null },
        include: { user: { select: { id: true, fullName: true } } },
      });
      for (const l of openLogs) {
        this.chatGateway?.server?.emit('proactive_nudge', {
          targetUserId: l.userId,
          title: 'Nhắc nhở Check-out',
          body: 'Đã hết giờ làm (17:45), đừng quên bấm Check-out trước khi tắt máy nhé!',
        });
      }
    }
  }

  async sendExternalAlert(text: string) {
    try {
      const settings = await this.prisma.systemSetting.findMany({
        where: {
          key: { in: ['proactive_telegram_bot_token', 'proactive_telegram_chat_id', 'proactive_webhook_url'] },
        },
      });
      const map = Object.fromEntries(settings.map((s) => [s.key, s.value]));
      if (map.proactive_telegram_bot_token && map.proactive_telegram_chat_id) {
        await fetch(`https://api.telegram.org/bot${map.proactive_telegram_bot_token}/sendMessage`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ chat_id: map.proactive_telegram_chat_id, text }),
        }).catch(() => {});
      }
      if (map.proactive_webhook_url) {
        await fetch(map.proactive_webhook_url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text, timestamp: new Date().toISOString() }),
        }).catch(() => {});
      }
    } catch {
      // Non-fatal
    }
  }
}
