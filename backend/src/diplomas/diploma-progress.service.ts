// TSK-098 (roadmap §4x, D-R229, D-R232..D-R234) — where a diploma enrollment stands and how it moves on: the credit of
// each course, enrolling the batch classes that are due (every course in free order, the next one in sequence), and
// the diploma certificate once every course is passed. The standing is computed on read from the final grades; only
// the certificate freezes it (its snapshot). Exported for the gradebook (API-127), which calls `afterFinalized()`
// inside its own transaction, under its class-row lock.
import { Injectable } from '@nestjs/common';
import { DEFAULT_CERTIFICATE_SERIAL_PREFIX, readSettings } from '../academy/academy.settings.js';
import { AuditService } from '../audit/audit.service.js';
import { readLocalizedText } from '../authorization/localized-text.js';
import type { LocalizedText } from '../authorization/localized-text.js';
import { formatSerial, newVerificationCode, yearIn } from '../certificates/certificates.policy.js';
import { reserveCertificateSerials } from '../certificates/certificates.serials.js';
import { ROSTER_STUDENT_SELECT } from '../enrollments/roster-student.js';
import { Prisma } from '../generated/prisma/client.js';
import { bandOf, percentText } from '../grades/grade-schemes.changes.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import type { NotificationBatch } from '../notifications/notifications.service.js';
import { text } from '../school/school.read.js';
import { enrollInClasses, lockClasses } from '../school/school.sync.js';
import { DIPLOMA_AUDIT_ACTIONS, DIPLOMA_ENTITY_TYPES } from './diplomas.audit.js';
import { courseStates, coursesToEnroll, creditsOf, diplomaAverage, diplomaComplete } from './diplomas.policy.js';
import type { CourseCredit, CourseState, FinalForCredit } from './diplomas.policy.js';
import { TEACHER_REF_SELECT } from './diplomas.read.js';
import type { Db } from './diplomas.read.js';

type Tx = Prisma.TransactionClient;

export const INVOICE_SELECT = { id: true, number: true, status: true, totalAmount: true, paidAmount: true, currency: true } satisfies Prisma.InvoiceSelect;

export const STANDING_SELECT = {
  id: true,
  status: true,
  batchId: true,
  diplomaId: true,
  studentUserId: true,
  requestedAt: true,
  activatedAt: true,
  completedAt: true,
  withdrawnAt: true,
  rejectedAt: true,
  rejectionReason: true,
  invoice: { select: INVOICE_SELECT },
  student: { select: ROSTER_STUDENT_SELECT },
  batch: {
    select: {
      id: true,
      code: true,
      name: true,
      startsOn: true,
      status: true,
      classes: {
        select: {
          courseId: true,
          classId: true,
          class: { select: { teachers: { where: { role: 'lead' }, select: { teacher: { select: TEACHER_REF_SELECT } } } } },
        },
      },
    },
  },
  certificates: { orderBy: { id: 'desc' }, take: 1, select: { id: true, serial: true, status: true, issuedAt: true } },
} satisfies Prisma.DiplomaEnrollmentSelect;

export type StandingRow = Prisma.DiplomaEnrollmentGetPayload<{ select: typeof STANDING_SELECT }>;

export const DIPLOMA_OF_STANDING_SELECT = {
  id: true,
  code: true,
  name: true,
  coverImageUrl: true,
  sequential: true,
  courses: { orderBy: { position: 'asc' }, select: { position: true, course: { select: { id: true, code: true, name: true, coverImageUrl: true } } } },
} satisfies Prisma.DiplomaSelect;

export type StandingDiploma = Prisma.DiplomaGetPayload<{ select: typeof DIPLOMA_OF_STANDING_SELECT }>;

/** Everything a standing is built from. */
export interface Standing {
  row: StandingRow;
  diploma: StandingDiploma;
  courseIds: string[];
  credits: Map<string, CourseCredit>;
  /** Courses whose batch class holds the student (active or completed). */
  enrolled: Set<string>;
  states: Map<string, CourseState>;
  average: number | null;
  complete: boolean;
}

/** One course line of a diploma snapshot, a transcript and «my diplomas». */
export interface CourseLine {
  courseId: string;
  code: string;
  name: LocalizedText;
  coverImageUrl: string | null;
  position: number;
  state: CourseState;
  classId: string | null;
  percent: number | null;
  label: LocalizedText | null;
  letter: string | null;
  priorCredit: boolean;
}

export function courseLines(standing: Standing): CourseLine[] {
  const classOf = new Map(standing.row.batch.classes.map((link) => [link.courseId, link.classId]));
  return standing.diploma.courses.map((link) => {
    const credit = standing.credits.get(link.course.id);
    return {
      courseId: link.course.id,
      code: link.course.code,
      name: text(link.course.name, link.course.code),
      coverImageUrl: link.course.coverImageUrl,
      position: link.position,
      state: standing.states.get(link.course.id) ?? 'waiting',
      classId: standing.enrolled.has(link.course.id) ? (classOf.get(link.course.id) ?? null) : null,
      percent: credit?.percent ?? null,
      label: credit?.label ?? null,
      letter: credit?.letter ?? null,
      priorCredit: credit ? !credit.inBatch : false,
    };
  });
}

@Injectable()
export class DiplomaProgressService {
  constructor(
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  /** Where one diploma enrollment stands now (null when there is no such enrollment). */
  async standing(db: Db, enrollmentId: string): Promise<Standing | null> {
    const row = await db.diplomaEnrollment.findUnique({ where: { id: enrollmentId }, select: STANDING_SELECT });
    if (!row) return null;
    const diploma = await db.diploma.findUniqueOrThrow({ where: { id: row.diplomaId }, select: DIPLOMA_OF_STANDING_SELECT });
    return this.build(db, row, diploma);
  }

  async build(db: Db, row: StandingRow, diploma: StandingDiploma): Promise<Standing> {
    const courseIds = diploma.courses.map((link) => link.course.id);
    const batchClassIds = row.batch.classes.map((link) => link.classId);
    const finals = await db.finalGrade.findMany({
      where: { enrollment: { studentUserId: row.studentUserId, status: { in: ['active', 'completed'] }, class: { courseId: { in: courseIds } } } },
      select: { percent: true, bandLabel: true, bandLetter: true, isPass: true, enrollment: { select: { classId: true, class: { select: { courseId: true } } } } },
    });
    const forCredit: FinalForCredit[] = finals.map((final) => ({
      courseId: final.enrollment.class.courseId,
      classId: final.enrollment.classId,
      percent: final.percent.toNumber(),
      label: readLocalizedText(final.bandLabel) ?? { ar: '' },
      letter: final.bandLetter,
      isPass: final.isPass,
    }));
    const credits = creditsOf(forCredit, new Set(batchClassIds));
    const held = await db.enrollment.findMany({
      where: { studentUserId: row.studentUserId, classId: { in: batchClassIds }, status: { in: ['active', 'completed'] } },
      select: { classId: true },
    });
    const courseOfClass = new Map(row.batch.classes.map((link) => [link.classId, link.courseId]));
    const enrolled = new Set(held.map((enrollment) => courseOfClass.get(enrollment.classId)!));
    const states = courseStates(courseIds, diploma.sequential, credits, enrolled);
    const percents = [...credits.values()].map((credit) => credit.percent);
    return { row, diploma, courseIds, credits, enrolled, states, average: diplomaAverage(percents), complete: diplomaComplete(courseIds, credits) };
  }

  /**
   * Moves an active enrollment on (the caller holds the diploma enrollment's lock): enrolls the due batch classes and,
   * once every course is passed, completes it with its diploma certificate (D-R234). Returns the notifications to
   * dispatch after the commit.
   */
  async advance(tx: Tx, enrollmentId: string, actorId: string | null): Promise<NotificationBatch[]> {
    const standing = await this.standing(tx, enrollmentId);
    if (!standing || standing.row.status !== 'active') return [];
    const batches: NotificationBatch[] = [];
    const due = coursesToEnroll(standing.courseIds, standing.diploma.sequential, standing.credits, standing.enrolled);
    if (due.length > 0 && !standing.complete) {
      const classOf = new Map(standing.row.batch.classes.map((link) => [link.courseId, link.classId]));
      const classIds = due.map((courseId) => classOf.get(courseId)).filter((classId): classId is string => classId !== undefined);
      await lockClasses(tx, classIds);
      const enrolled = await enrollInClasses(tx, classIds, [standing.row.studentUserId], 'admin', actorId ?? standing.row.studentUserId);
      if (enrolled > 0) {
        await this.audit.record(
          {
            action: DIPLOMA_AUDIT_ACTIONS.enrollmentAdvanced,
            actorUserId: actorId,
            entityType: DIPLOMA_ENTITY_TYPES.enrollment,
            entityId: enrollmentId,
            metadata: { courseIds: due, classIds },
          },
          tx,
        );
      }
    }
    if (standing.complete) batches.push(await this.complete(tx, standing, actorId));
    return batches;
  }

  /**
   * After the final grades of a class are fixed (API-127, inside its transaction): when the class belongs to a diploma
   * batch, every active enrollment of that batch moves on.
   */
  async afterFinalized(tx: Tx, classId: string, actorId: string): Promise<NotificationBatch[]> {
    const link = await tx.diplomaBatchClass.findUnique({ where: { classId }, select: { batchId: true } });
    if (!link) return [];
    const open = await tx.diplomaEnrollment.findMany({ where: { batchId: link.batchId, status: 'active' }, orderBy: { id: 'asc' }, select: { id: true } });
    const batches: NotificationBatch[] = [];
    for (const enrollment of open) {
      await tx.$queryRaw`SELECT id FROM diploma_enrollments WHERE id = ${enrollment.id}::uuid FOR NO KEY UPDATE`;
      batches.push(...(await this.advance(tx, enrollment.id, actorId)));
    }
    return batches;
  }

  /** The band of the academy's default grade scheme for a diploma average (D-R233); null without a scheme. */
  async band(db: Db, average: number | null): Promise<{ label: LocalizedText; letter: string | null } | null> {
    if (average === null) return null;
    const scheme = await db.gradeScheme.findFirst({ where: { isDefault: true }, select: { bands: { select: { minPercent: true, label: true, letter: true } } } });
    const bands = (scheme?.bands ?? []).map((band) => ({ minPercent: percentText(band.minPercent.toString()), label: readLocalizedText(band.label) ?? { ar: '' }, letter: band.letter }));
    const found = bands.length > 0 ? bandOf(bands, average) : null;
    return found ? { label: found.label, letter: found.letter } : null;
  }

  /** Completes the enrollment and issues its diploma certificate: the snapshot freezes every course and the average. */
  private async complete(tx: Tx, standing: Standing, actorId: string | null): Promise<NotificationBatch> {
    const now = new Date();
    const row = standing.row;
    const academy = await tx.academy.findFirst({ select: { name: true, timezone: true, settings: true } });
    const average = standing.average ?? 0;
    const band = await this.band(tx, average);
    const prefix = readSettings(academy?.settings).certificates.serialPrefix ?? DEFAULT_CERTIFICATE_SERIAL_PREFIX;
    const year = yearIn(academy?.timezone ?? 'UTC', now);
    const number = await reserveCertificateSerials(tx, year, 1);
    const diplomaName = text(standing.diploma.name, standing.diploma.code);
    const student = await tx.user.findUniqueOrThrow({ where: { id: row.studentUserId }, select: { fullName: true, fullNameLatin: true, displayName: true } });
    const grade = band ? { percent: average, label: band.label, letter: band.letter } : null;
    const snapshot = {
      student: { fullName: student.fullName, fullNameLatin: student.fullNameLatin, displayName: student.displayName },
      course: null,
      class: null,
      diploma: { code: standing.diploma.code, name: diplomaName },
      courses: courseLines(standing).map((line) => ({ code: line.code, name: line.name, percent: line.percent, label: line.label, letter: line.letter, priorCredit: line.priorCredit })),
      academy: { name: academy ? text(academy.name) : { ar: '' } },
      grade,
      completedAt: now.toISOString(),
      issuedAt: now.toISOString(),
    };
    const certificate = await tx.certificate.create({
      data: {
        serial: formatSerial(prefix, year, number),
        verificationCode: newVerificationCode(),
        diplomaEnrollmentId: row.id,
        studentUserId: row.studentUserId,
        ...(grade ? { percent: new Prisma.Decimal(average.toFixed(2)), bandLabel: grade.label as unknown as Prisma.InputJsonValue, bandLetter: grade.letter } : {}),
        snapshot: snapshot as unknown as Prisma.InputJsonValue,
        issuedAt: now,
        issuedById: null,
      },
      select: { id: true, serial: true },
    });
    await tx.diplomaEnrollment.update({ where: { id: row.id }, data: { status: 'completed', completedAt: now }, select: { id: true } });
    await this.audit.record(
      {
        action: DIPLOMA_AUDIT_ACTIONS.enrollmentCompleted,
        actorUserId: actorId,
        entityType: DIPLOMA_ENTITY_TYPES.enrollment,
        entityId: row.id,
        metadata: { diplomaId: row.diplomaId, certificateId: certificate.id, courses: standing.courseIds.length },
      },
      tx,
    );
    return this.notifications.notifyStudents(tx, 'certificate.issued', [
      { studentId: row.studentUserId, params: { certificateId: certificate.id, serial: certificate.serial, courseName: diplomaName } },
    ]);
  }
}
