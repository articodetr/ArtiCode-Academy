import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { FinanceModule } from '../finance/finance.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { DiplomaEnrollmentsService } from './diploma-enrollments.service.js';
import { DiplomaProgressService } from './diploma-progress.service.js';
import { DiplomaBatchesController, DiplomaCatalogController, DiplomaEnrollmentsController, DiplomasController, MyDiplomasController } from './diplomas.controller.js';
import { DiplomasService } from './diplomas.service.js';
import { MyDiplomasService } from './my-diplomas.service.js';
import { PublicDiplomasController } from './public-diplomas.controller.js';
import { PublicDiplomasService } from './public-diplomas.service.js';

/**
 * TSK-098 — diplomas (roadmap §4x): a path of several published courses taught in batches. Each batch owns one hidden
 * class per course, so lessons, sessions, exams, the gradebook and course certificates work unchanged; the diploma's
 * standing, transcript and certificate are computed from the final grades. `DiplomaProgressService` is exported for
 * the gradebook (GradesModule), which moves a batch's students on after a finalization. PublicDiplomasController serves
 * the published diplomas to visitors (API-405/406, CH-0458). PrismaModule is global.
 */
@Module({
  imports: [AuditModule, FinanceModule, NotificationsModule],
  controllers: [DiplomasController, DiplomaBatchesController, DiplomaEnrollmentsController, DiplomaCatalogController, MyDiplomasController, PublicDiplomasController],
  providers: [DiplomasService, DiplomaEnrollmentsService, DiplomaProgressService, MyDiplomasService, PublicDiplomasService],
  exports: [DiplomaProgressService],
})
export class DiplomasModule {}
