import { Module } from '@nestjs/common';
import { HrController } from './hr.controller';
import { HrService } from './hr.service';
import { ProactiveService } from './proactive.service';
import { ChatModule } from '../chat/chat.module';

@Module({
  imports: [ChatModule],
  controllers: [HrController],
  providers: [HrService, ProactiveService],
  exports: [HrService, ProactiveService],
})
export class HrModule {}
