import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ThrottlerModule } from '@nestjs/throttler';
import { AcademyModule } from './academy/academy.module.js';
import { AssignmentsModule } from './assignments/assignments.module.js';
import { AccountModule } from './account/account.module.js';
import { REGISTER_IP_THROTTLER_OPTIONS } from './account/registration.throttle.js';
import { AuditModule } from './audit/audit.module.js';
import { REFRESH_IP_THROTTLER_OPTIONS } from './auth/auth-throttler.guard.js';
import { AuthModule } from './auth/auth.module.js';
import { BranchesModule } from './branches/branches.module.js';
import { ClassesModule } from './classes/classes.module.js';
import { ENV_FILE_PATHS } from './config/env-files.js';
import { CoursesModule } from './courses/courses.module.js';
import { validateEnv } from './config/env.schema.js';
import { CatalogModule } from './catalog/catalog.module.js';
import { EnrollmentsModule } from './enrollments/enrollments.module.js';
import { ExamsModule } from './exams/exams.module.js';
import { CertificatesModule } from './certificates/certificates.module.js';
import { FinanceModule } from './finance/finance.module.js';
import { GradesModule } from './grades/grades.module.js';
import { TeachingModule } from './teaching/teaching.module.js';
import { GuardiansModule } from './guardians/guardians.module.js';
import { HealthModule } from './health/health.module.js';
import { LessonsModule } from './lessons/lessons.module.js';
import { LevelsModule } from './levels/levels.module.js';
import { LibraryModule } from './library/library.module.js';
import { MediaModule } from './media/media.module.js';
import { RecitationsModule } from './recitations/recitations.module.js';
import { CurriculumModule } from './learning/curriculum.module.js';
import { LearningReportsModule } from './learning/learning-reports.module.js';
import { MyLearningModule } from './learning/my-learning.module.js';
import { NotificationsModule } from './notifications/notifications.module.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { QuestionsModule } from './questions/questions.module.js';
import { ReportsModule } from './reports/reports.module.js';
import { RolesModule } from './roles/roles.module.js';
import { ScheduleModule } from './schedule/schedule.module.js';
import { SchoolModule } from './school/school.module.js';
import { DiplomasModule } from './diplomas/diplomas.module.js';
import { SubjectsModule } from './subjects/subjects.module.js';
import { UsersModule } from './users/users.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      // backend/.env.local, backend/.env, then the repository root .env shared
      // with compose.yaml; all optional and git-ignored (src/config/env-files.ts).
      envFilePath: [...ENV_FILE_PATHS],
      validate: validateEnv,
    }),
    // Named limiters used by AuthThrottlerGuard: `login` by the auth routes and
    // the public account routes (each overrides it with @Throttle; nothing else
    // is throttled yet), and `refresh_ip`, the per-IP ceiling of the session
    // refresh alone (D-R140 — its skipIf keeps it off every other route), and
    // `register_ip`, the per-IP ceiling of POST /api/account/register (PORTAL-03).
    ThrottlerModule.forRoot({
      throttlers: [{ name: 'login', ttl: 15 * 60 * 1000, limit: 10 }, REFRESH_IP_THROTTLER_OPTIONS, REGISTER_IP_THROTTLER_OPTIONS],
    }),
    PrismaModule,
    AuditModule,
    AuthModule,
    UsersModule,
    // MOD-03-T03: invitations and activation; imports MailModule itself.
    AccountModule,
    // MOD-03-T08: roles and the permission catalog.
    RolesModule,
    // MOD-03-T09: guardian ↔ student links.
    GuardiansModule,
    // MOD-02/MOD-14 minimum: the single academy row (read + update).
    AcademyModule,
    // MOD-04-T02: course levels.
    LevelsModule,
    SchoolModule, // MOD-21: the school — grades, sections, the subjects of a section and its students.
    DiplomasModule, // TSK-098: diplomas — several courses taught in batches, a transcript and a diploma certificate.
    MediaModule, // TSK-092: lesson files uploaded into the database (API-370/371).
    RecitationsModule, // TSK-094: the learner's recorded recitation (API-372..377).
    LibraryModule, // MOD-22: the curriculum library — textbooks linked to subjects × grades, and the books of a lesson.
    SubjectsModule, // PORTAL-04: the school subjects of the courses (a mirror of the levels).
    // MOD-04-T03: courses.
    CoursesModule,
    // MOD-05-T02: classes.
    ClassesModule,
    // MOD-05-T04: enrollments (class rosters, enrolling, enrollment actions).
    EnrollmentsModule,
    // MOD-02-T06 (O8): branches of the academy.
    BranchesModule,
    // MOD-07-T02 (O9): rooms; the weekly class schedules follow in T03.
    ScheduleModule,
    // MOD-06-T02: lessons (attendance and «my lessons» follow in T03/T04).
    LessonsModule,
    // MOD-08 (§4g): assignments (T02); submissions and «my assignments» join it in T03/T04.
    AssignmentsModule,
    // MOD-09 (§4h): grade schemes (T02); exams, the gradebook and final grades follow in T03..T06.
    GradesModule,
    // CH-0370: «طلابي» — a teacher's students, read only.
    TeachingModule,
    // MOD-09-T03/T04: exams whose results a teacher records, their results sheet and «my exams».
    ExamsModule,
    // MOD-09 phase 2 (§4r): question banks and their questions; the online side of an exam (its questions, attempts and grading) lives in ExamsModule.
    QuestionsModule,
    // MOD-10 (§4h.10): certificates — issuing and the class preview (T02); reading, revoking, verifying and «my certificates» follow in T03/T04.
    CertificatesModule,
    // MOD-11 (§4i): fee plans (T02); invoices, payments and «my invoices» follow in T03..T05.
    FinanceModule,
    // MOD-19 (§4p): the course catalog, self-service enrollment and the student's own requests (the office side lives in EnrollmentsModule).
    CatalogModule,
    // MOD-20 (§4q): «My School» — the course curriculum (levels and lesson content), the learner's workspace and progress, and the class progress.
    CurriculumModule,
    MyLearningModule,
    LearningReportsModule,
    // MOD-13 (§4k): reports — attendance (T01); academic, financial and the overview follow in T02..T04.
    ReportsModule,
    // MOD-12 (§4j): notifications — the engine, «my notifications» and the e-mail preferences (T02); the writers call it in T03/T04, announcements in T05.
    NotificationsModule,
    HealthModule,
  ],
})
export class AppModule {}
