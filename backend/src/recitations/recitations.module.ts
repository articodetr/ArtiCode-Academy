import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { RecitationsController } from './recitations.controller.js';
import { RecitationsService } from './recitations.service.js';

/** TSK-094 — the learner's recorded recitation: API-372..API-377. */
@Module({
  imports: [NotificationsModule],
  controllers: [RecitationsController],
  providers: [RecitationsService],
})
export class RecitationsModule {}
