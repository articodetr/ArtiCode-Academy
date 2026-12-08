import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { FinanceModule } from '../finance/finance.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { MySchoolService } from './my-school.service.js';
import { MySchoolController, SchoolGradesController, SchoolSectionsController, SchoolStudentsController, SectionSubjectsController } from './school.controller.js';
import { SchoolResultsService } from './school-results.service.js';
import { SchoolStructureService } from './school-structure.service.js';
import { SchoolStudentsService } from './school-students.service.js';
import { SchoolSubjectsService } from './school-subjects.service.js';
import { SchoolTranscriptController, SchoolYearsController } from './school-years.controller.js';
import { SchoolYearsService } from './school-years.service.js';

/**
 * MOD-21 — the school structure: grades, sections, the subjects taught in each section and the students placed in
 * each. Teaching itself runs on the hidden course and class of each subject through the existing modules
 * (curriculum, sessions, exams, grades). PrismaModule is global.
 */
@Module({
  imports: [AuditModule, FinanceModule, NotificationsModule],
  controllers: [SchoolGradesController, SchoolSectionsController, SectionSubjectsController, SchoolStudentsController, MySchoolController, SchoolYearsController, SchoolTranscriptController],
  providers: [SchoolStructureService, SchoolSubjectsService, SchoolStudentsService, SchoolResultsService, MySchoolService, SchoolYearsService],
})
export class SchoolModule {}
