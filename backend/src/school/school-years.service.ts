import { randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import type { AuthPrincipal, RequestContext } from '../auth/principal.js';
import { readLocalizedText } from '../authorization/localized-text.js';
import type { LocalizedText } from '../authorization/localized-text.js';
import { seesChildren } from '../enrollments/my-classes.policy.js';
import { ROSTER_STUDENT_SELECT, rosterProjectionOf, toRosterStudentDto } from '../enrollments/roster-student.js';
import { readPlanLines } from '../finance/fee-plans.service.js';
import { moneyText } from '../finance/fee-plans.rules.js';
import { InvoicesService } from '../finance/invoices.service.js';
import { Prisma } from '../generated/prisma/client.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import type { NotificationBatch } from '../notifications/notifications.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { calendarDateIn } from '../schedule/schedule.time.js';
import { calendarDateToDate } from '../users/users.validation.js';
import { SCHOOL_AUDIT_ACTIONS, SCHOOL_ENTITY_TYPES } from './school.audit.js';
import { isUniqueViolation, violates } from './school.db.js';
import { schoolError } from './school.errors.js';
import { distinct, MANAGE_SCHOOL_PERMISSION, READ_SCHOOL_RESULTS_PERMISSION, schoolCode } from './school.policy.js';
import { CURRENT_MEMBER, SECTION_REF_SELECT, SUBJECT_REF_SELECT, text, toSectionRef, toSubjectRef } from './school.read.js';
import { assertEnrollableStudents, enrollInClasses, lockClasses, lockSchoolNames, lockSection, lockSections, SCHOOL_WITHDRAWAL_REASONS, stopClasses, withdrawFromClasses, YEAR_CLOSED_LESSON_REASON } from './school.sync.js';
import type { LockedSection } from './school.sync.js';
import type {
  CloseSchoolYearDto,
  FeePlanRefDto,
  ListWaitingQueryDto,
  PromoteResultDto,
  PromoteSectionStudentsDto,
  TranscriptDto,
  WaitingInvoiceDto,
  WaitingListDto,
  WaitingMemberDto,
  YearCloseResultDto,
  YearPreviewDto,
  YearRecordSubjectDto,
} from './school-years.dto.js';
import { normalizeYearName, sameNamedSection, yearOutcome, yearResultOf } from './school-years.policy.js';
import type { YearFinal, YearSubject } from './school-years.policy.js';

type Tx = Prisma.TransactionClient;
type Db = PrismaService['db'] | Tx;

/** A closing rotates every class of the section and may invoice hundreds of students: more than Prisma's 5 s. */
const YEAR_TX = { maxWait: 10_000, timeout: 120_000 } as const;
const CODE_ATTEMPTS = 3;

const LINK_SELECT = {
  id: true,
  classId: true,
  courseId: true,
  isActive: true,
  subject: { select: SUBJECT_REF_SELECT },
  class: { select: { name: true, capacity: true, teachers: { where: { role: 'lead' }, select: { teacherUserId: true } } } },
} satisfies Prisma.SectionSubjectSelect;

type LinkRow = Prisma.SectionSubjectGetPayload<{ select: typeof LINK_SELECT }>;

const INVOICE_SELECT = { id: true, number: true, status: true, totalAmount: true, paidAmount: true, currency: true } satisfies Prisma.InvoiceSelect;
type InvoiceRow = Prisma.InvoiceGetPayload<{ select: typeof INVOICE_SELECT }>;

/** The year name to offer: «2026/2027» from today in the academy zone (a year starts in July). */
export function suggestedYearName(today: string): string {
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  const start = month >= 7 ? year : year - 1;
  return `${start}/${start + 1}`;
}

/** What an invoice means for an activation: a cancelled one is waived, an issued one counts its balance. */
export function invoiceState(invoice: InvoiceRow): WaitingInvoiceDto {
  const total = invoice.totalAmount;
  const paid = invoice.paidAmount;
  const balance = total.minus(paid);
  const paymentState =
    invoice.status !== 'issued' ? 'not_required' : balance.lessThanOrEqualTo(0) ? 'paid' : paid.greaterThan(0) ? 'partial' : 'unpaid';
  return {
    id: invoice.id,
    number: invoice.number,
    status: invoice.status,
    paymentState,
    total: total.toFixed(2),
    paid: paid.toFixed(2),
    balance: (balance.isNegative() ? new Prisma.Decimal(0) : balance).toFixed(2),
    currency: invoice.currency,
  };
}

function finalOf(row: { percent: Prisma.Decimal; bandLabel: Prisma.JsonValue; bandLetter: string | null; isPass: boolean }): YearFinal {
  return { percent: row.percent.toNumber(), label: text(row.bandLabel), letter: row.bandLetter, isPass: row.isPass };
}

function readRecordSubjects(value: Prisma.JsonValue): YearRecordSubjectDto[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    const row = item as Record<string, unknown> | null;
    const subject = row?.['subject'] as { code?: unknown; name?: unknown } | undefined;
    if (!row || typeof row['sectionSubjectId'] !== 'string' || !subject) return [];
    return [
      {
        sectionSubjectId: row['sectionSubjectId'],
        subject: { code: typeof subject.code === 'string' ? subject.code : '', name: readLocalizedText(subject.name) ?? { ar: '' } },
        percent: typeof row['percent'] === 'number' ? row['percent'] : null,
        label: readLocalizedText(row['label']) ?? null,
        letter: typeof row['letter'] === 'string' ? row['letter'] : null,
        isPass: typeof row['isPass'] === 'boolean' ? row['isPass'] : null,
      },
    ];
  });
}

/**
 * TSK-097 — the school year (roadmap §4w, D-R219..D-R225).
 *
 * - Closing a section's year (`classes.manage` + `enrollments.manage` + `grades.read_all`) freezes a record per current
 *   student (the subjects' final grades, the average, the result), keeps each subject's class of that year in
 *   `school_year_classes` and starts a fresh class on the same course with the same lead teacher (D-R223) — so next
 *   year's exams, sessions and grades never mix with this year's. The students chosen for promotion (those who
 *   passed are preselected by the preview) leave for the same-named section of the next grade, WAITING (D-R221),
 *   with an invoice from that grade's fee plan; the others repeat and are enrolled in the new classes; in the last
 *   grade the chosen ones are `completed` and stay.
 * - Activating a waiting member is refused while the invoice has a balance (`payment_required`), then enrolls them
 *   in the section's taught classes.
 * - The transcript is read by the student, their guardian, the office and the student's current teachers.
 *
 * One audit event per effective write; ids and counts only.
 */
@Injectable()
export class SchoolYearsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly invoices: InvoicesService,
    private readonly notifications: NotificationsService,
  ) {}

  // -------------------------------------------------------------------------
  // Preview and close
  // -------------------------------------------------------------------------

  async preview(sectionId: string, caller: AuthPrincipal): Promise<YearPreviewDto> {
    const db = this.prisma.db;
    const section = await db.schoolSection.findUnique({ where: { id: sectionId }, select: { ...SECTION_REF_SELECT, gradeId: true } });
    if (!section) throw schoolError.sectionNotFound(sectionId);
    const sectionIsTaught = section.isActive && section.grade.isActive;
    const next = await this.nextOf(db, section.grade.sortOrder, text(section.name));
    const links = await this.linksOf(db, sectionId);
    const members = await db.sectionStudent.findMany({ where: { sectionId, ...CURRENT_MEMBER }, select: { student: { select: ROSTER_STUDENT_SELECT } } });
    const memberIds = members.map((row) => row.student.id);
    const finals = await this.finalsOf(db, links, memberIds);
    const subjects = this.yearSubjects(links, sectionIsTaught);
    const view = rosterProjectionOf(caller);
    const students = members
      .map((row) => {
        const outcome = yearOutcome(subjects, (classId) => finals.get(`${classId}|${row.student.id}`));
        return { student: toRosterStudentDto(row.student, view), passed: outcome.passed, average: outcome.average, subjects: outcome.subjects, failing: outcome.failing };
      })
      .sort((a, b) => a.student.fullName.localeCompare(b.student.fullName, 'ar') || a.student.id.localeCompare(b.student.id));
    const closings = await db.schoolYearClosing.findMany({ where: { sectionId }, orderBy: { closedAt: 'desc' }, select: { name: true } });
    const academy = await db.academy.findFirst({ select: { timezone: true } });
    return {
      section: toSectionRef(section),
      nextGrade: next.grade ? { id: next.grade.id, name: text(next.grade.name), isActive: next.grade.isActive } : null,
      nextSection: next.section ? toSectionRef(next.section) : null,
      feePlan: next.grade?.feePlanId ? await this.feePlanRef(db, next.grade.feePlanId) : null,
      blocker: links.length === 0 ? 'section_without_subjects' : next.grade && !next.section ? 'next_section_missing' : null,
      suggestedName: suggestedYearName(calendarDateIn(academy?.timezone ?? 'UTC')),
      closedYears: closings.map((row) => row.name),
      subjects: links.map((link) => ({
        id: link.id,
        subject: toSubjectRef(link.subject),
        taught: link.isActive && sectionIsTaught,
        finalized: memberIds.filter((id) => finals.has(`${link.classId}|${id}`)).length,
      })),
      students,
    };
  }

  async close(sectionId: string, input: CloseSchoolYearDto, caller: AuthPrincipal, ctx: RequestContext): Promise<YearCloseResultDto> {
    const name = normalizeYearName(input.name);
    const promote = distinct(input.promote);
    for (let attempt = 1; ; attempt += 1) {
      const batches: NotificationBatch[] = [];
      try {
        const result = await this.prisma.db.$transaction(async (tx) => this.closeIn(tx, sectionId, name, promote, caller, ctx, batches), YEAR_TX);
        for (const batch of batches) this.notifications.dispatch(batch);
        return result;
      } catch (error) {
        if (violates(error, 'uq_school_year_closings_section_name')) throw schoolError.yearNameTaken(name);
        const clash = isUniqueViolation(error) && (violates(error, 'courses_code_key') || violates(error, 'classes_code_key'));
        if (!clash || attempt === CODE_ATTEMPTS) throw error;
      }
    }
  }

  private async closeIn(
    tx: Tx,
    sectionId: string,
    name: string,
    promote: readonly string[],
    caller: AuthPrincipal,
    ctx: RequestContext,
    batches: NotificationBatch[],
  ): Promise<YearCloseResultDto> {
    // Lock order of every school write: names → grades → sections → classes (school.sync.ts).
    await lockSchoolNames(tx);
    const found = await tx.schoolSection.findUnique({ where: { id: sectionId }, select: { name: true, grade: { select: { id: true, sortOrder: true } } } });
    if (!found) throw schoolError.sectionNotFound(sectionId);
    const next = await this.nextOf(tx, found.grade.sortOrder, text(found.name));
    const locked = await lockSections(tx, next.section ? [sectionId, next.section.id] : [sectionId]);
    const section = locked.get(sectionId);
    if (!section) throw schoolError.sectionNotFound(sectionId);
    const target = next.section ? (locked.get(next.section.id) ?? null) : null;
    if (promote.length > 0 && next.grade && !target) throw schoolError.nextSectionMissing(next.grade.id, section.name.ar);

    const links = await this.linksOf(tx, sectionId);
    if (links.length === 0) throw schoolError.sectionWithoutSubjects(sectionId);
    await lockClasses(
      tx,
      links.map((link) => link.classId),
    );
    const members = (await tx.sectionStudent.findMany({ where: { sectionId, ...CURRENT_MEMBER }, select: { id: true, studentUserId: true } })).sort((a, b) =>
      a.studentUserId.localeCompare(b.studentUserId),
    );
    const memberIds = new Set(members.map((row) => row.studentUserId));
    const strangers = promote.filter((id) => !memberIds.has(id));
    if (strangers.length > 0) throw schoolError.studentNotInSection(strangers);
    const chosen = new Set(promote);
    const finals = await this.finalsOf(
      tx,
      links,
      members.map((row) => row.studentUserId),
    );
    const sectionIsTaught = section.isActive && section.grade.isActive;
    const subjects = this.yearSubjects(links, sectionIsTaught);
    const hasNext = next.grade !== null;

    // 1. The frozen year: the closing, one record per current student and the classes of the year.
    const closing = await tx.schoolYearClosing.create({ data: { sectionId, gradeId: section.grade.id, name, closedById: caller.id }, select: { id: true } });
    const outcomes = members.map((row) => {
      const outcome = yearOutcome(subjects, (classId) => finals.get(`${classId}|${row.studentUserId}`));
      return { studentId: row.studentUserId, membershipId: row.id, outcome, result: yearResultOf(chosen.has(row.studentUserId), hasNext) };
    });
    if (outcomes.length > 0) {
      await tx.schoolYearRecord.createMany({
        data: outcomes.map((entry) => ({
          closingId: closing.id,
          studentUserId: entry.studentId,
          result: entry.result,
          average: entry.outcome.average,
          subjects: entry.outcome.subjects as unknown as Prisma.InputJsonValue,
          toSectionId: entry.result === 'promoted' ? target!.id : null,
        })),
      });
    }
    await tx.schoolYearClass.createMany({ data: links.map((link) => ({ closingId: closing.id, sectionSubjectId: link.id, classId: link.classId })) });

    // 2. The classes of the year close; each subject starts a fresh class on the same course with the same teacher.
    await stopClasses(
      tx,
      links.map((link) => link.classId),
      YEAR_CLOSED_LESSON_REASON,
    );
    const academy = await tx.academy.findFirst({ select: { timezone: true } });
    const startsOn = calendarDateToDate(calendarDateIn(academy?.timezone ?? 'UTC'));
    const taughtClasses: string[] = [];
    for (const link of links) {
      const code = schoolCode((size) => randomBytes(size));
      const taught = link.isActive && sectionIsTaught;
      const klass = await tx.class.create({
        data: {
          courseId: link.courseId,
          code,
          name: link.class.name as Prisma.InputJsonValue,
          capacity: link.class.capacity,
          status: taught ? 'running' : 'completed',
          startsOn,
          selfEnrollment: false,
          createdById: caller.id,
        },
        select: { id: true },
      });
      const lead = link.class.teachers[0]?.teacherUserId;
      if (lead) await tx.classTeacher.create({ data: { classId: klass.id, teacherUserId: lead, role: 'lead', assignedById: caller.id } });
      await tx.sectionSubject.update({ where: { id: link.id }, data: { classId: klass.id }, select: { id: true } });
      if (taught) taughtClasses.push(klass.id);
    }

    // 3. The students: promoted ones leave for the next grade, waiting; repeaters join the new classes.
    const promoted = outcomes.filter((entry) => entry.result === 'promoted');
    const repeaters = outcomes.filter((entry) => entry.result === 'repeated').map((entry) => entry.studentId);
    const invoices = promoted.length > 0 ? await this.moveUp(tx, sectionId, target!, promoted.map((entry) => ({ membershipId: entry.membershipId, studentId: entry.studentId })), next.grade!.feePlanId, caller, batches) : 0;
    await enrollInClasses(tx, taughtClasses, repeaters, 'admin', caller.id);

    const result: YearCloseResultDto = {
      closingId: closing.id,
      promoted: promoted.length,
      repeated: repeaters.length,
      completed: outcomes.filter((entry) => entry.result === 'completed').length,
      invoices,
      classes: links.length,
    };
    await this.record(tx, SCHOOL_AUDIT_ACTIONS.yearClosed, sectionId, { ...result, ...(target ? { toSectionId: target.id } : {}) }, caller, ctx);
    return result;
  }

  // -------------------------------------------------------------------------
  // Manual promotion, waiting list, activation
  // -------------------------------------------------------------------------

  /** Promotes current students by hand (D-R222 — a repeater the office moves up later): the same steps as a closing. */
  async promote(sectionId: string, input: PromoteSectionStudentsDto, caller: AuthPrincipal, ctx: RequestContext): Promise<PromoteResultDto> {
    const studentIds = distinct(input.studentIds);
    const batches: NotificationBatch[] = [];
    const result = await this.prisma.db.$transaction(async (tx) => {
      const found = await tx.schoolSection.findUnique({ where: { id: sectionId }, select: { name: true, grade: { select: { id: true, sortOrder: true } } } });
      if (!found) throw schoolError.sectionNotFound(sectionId);
      const next = await this.nextOf(tx, found.grade.sortOrder, text(found.name));
      if (!next.grade) throw schoolError.lastGrade(found.grade.id);
      if (!next.section) throw schoolError.nextSectionMissing(next.grade.id, text(found.name).ar);
      const locked = await lockSections(tx, [sectionId, next.section.id]);
      const target = locked.get(next.section.id);
      if (!locked.has(sectionId)) throw schoolError.sectionNotFound(sectionId);
      if (!target || !target.isActive || !target.grade.isActive) throw schoolError.nextSectionMissing(next.grade.id, text(found.name).ar);
      const memberships = await tx.sectionStudent.findMany({ where: { sectionId, studentUserId: { in: studentIds }, ...CURRENT_MEMBER }, select: { id: true, studentUserId: true } });
      const members = new Set(memberships.map((row) => row.studentUserId));
      const missing = studentIds.filter((id) => !members.has(id));
      if (missing.length > 0) throw schoolError.studentNotInSection(missing);
      const classIds = (await tx.sectionSubject.findMany({ where: { sectionId }, select: { classId: true } })).map((row) => row.classId);
      await lockClasses(tx, classIds);
      const withdrawn = await withdrawFromClasses(tx, classIds, studentIds, SCHOOL_WITHDRAWAL_REASONS.promoted);
      const sorted = memberships.sort((a, b) => a.studentUserId.localeCompare(b.studentUserId));
      const invoices = await this.moveUp(tx, sectionId, target, sorted.map((row) => ({ membershipId: row.id, studentId: row.studentUserId })), next.grade.feePlanId, caller, batches);
      await this.record(tx, SCHOOL_AUDIT_ACTIONS.studentsPromoted, sectionId, { toSectionId: target.id, studentIds: sorted.map((row) => row.studentUserId), withdrawn, invoices }, caller, ctx);
      return { promoted: sorted.length, invoices, toSectionId: target.id };
    }, YEAR_TX);
    for (const batch of batches) this.notifications.dispatch(batch);
    const toSection = await this.prisma.db.schoolSection.findUniqueOrThrow({ where: { id: result.toSectionId }, select: SECTION_REF_SELECT });
    return { promoted: result.promoted, invoices: result.invoices, toSection: toSectionRef(toSection) };
  }

  async waiting(query: ListWaitingQueryDto, caller: AuthPrincipal): Promise<WaitingListDto> {
    const rows = await this.prisma.db.sectionStudent.findMany({
      where: { leftAt: null, status: 'waiting', student: { deletedAt: null }, ...(query.sectionId ? { sectionId: query.sectionId } : {}) },
      select: { id: true, joinedAt: true, section: { select: SECTION_REF_SELECT }, student: { select: ROSTER_STUDENT_SELECT }, invoice: { select: INVOICE_SELECT } },
    });
    const view = rosterProjectionOf(caller);
    const items: WaitingMemberDto[] = rows.map((row) => {
      const invoice = row.invoice ? invoiceState(row.invoice) : null;
      return {
        membershipId: row.id,
        student: toRosterStudentDto(row.student, view),
        section: toSectionRef(row.section),
        since: row.joinedAt.toISOString(),
        invoice,
        activatable: row.section.isActive && row.section.grade.isActive && (invoice === null || invoice.paymentState === 'paid' || invoice.paymentState === 'not_required'),
      };
    });
    items.sort(
      (a, b) =>
        a.section.grade.name.ar.localeCompare(b.section.grade.name.ar, 'ar') ||
        a.section.name.ar.localeCompare(b.section.name.ar, 'ar') ||
        a.student.fullName.localeCompare(b.student.fullName, 'ar') ||
        a.membershipId.localeCompare(b.membershipId),
    );
    return { items };
  }

  /** Activates a waiting member (D-R221): refused while the invoice has a balance, then enrolled in the section's taught classes. */
  async activate(membershipId: string, caller: AuthPrincipal, ctx: RequestContext): Promise<WaitingMemberDto> {
    const batches: NotificationBatch[] = [];
    await this.prisma.db.$transaction(async (tx) => {
      const found = await tx.sectionStudent.findUnique({ where: { id: membershipId }, select: { sectionId: true } });
      const section = found ? await lockSection(tx, found.sectionId) : null;
      const membership = section
        ? await tx.sectionStudent.findUnique({ where: { id: membershipId }, select: { status: true, leftAt: true, studentUserId: true, invoiceId: true, student: { select: { deletedAt: true } } } })
        : null;
      if (!section || !membership || membership.student.deletedAt !== null) throw schoolError.membershipNotFound(membershipId);
      if (membership.leftAt !== null || membership.status !== 'waiting') throw schoolError.membershipNotWaiting(membershipId);
      if (!section.isActive) throw schoolError.unitNotActive('section', section.id);
      if (!section.grade.isActive) throw schoolError.unitNotActive('grade', section.grade.id);
      if (membership.invoiceId) {
        // FOR NO KEY UPDATE: a payment (FOR UPDATE on the invoice) waits for this read, and this waits for it.
        await tx.$queryRaw`SELECT id FROM invoices WHERE id = ${membership.invoiceId}::uuid FOR NO KEY UPDATE`;
        const invoice = await tx.invoice.findUnique({ where: { id: membership.invoiceId }, select: INVOICE_SELECT });
        if (invoice) {
          const state = invoiceState(invoice);
          if (state.paymentState === 'unpaid' || state.paymentState === 'partial') {
            throw schoolError.paymentRequired({ invoiceId: invoice.id, paymentState: state.paymentState, total: state.total, paid: state.paid, balance: state.balance });
          }
        }
      }
      await assertEnrollableStudents(tx, [membership.studentUserId]);
      await tx.sectionStudent.update({ where: { id: membershipId }, data: { status: 'active' }, select: { id: true } });
      const classIds = (await tx.sectionSubject.findMany({ where: { sectionId: section.id, isActive: true }, select: { classId: true } })).map((row) => row.classId);
      await lockClasses(tx, classIds);
      const enrolled = await enrollInClasses(tx, classIds, [membership.studentUserId], 'admin', caller.id);
      batches.push(
        await this.notifications.notifyStudents(tx, 'school.activated', [
          { studentId: membership.studentUserId, params: { gradeName: section.grade.name, sectionName: section.name } },
        ]),
      );
      await this.record(tx, SCHOOL_AUDIT_ACTIONS.studentActivated, section.id, { membershipId, studentId: membership.studentUserId, invoiceId: membership.invoiceId, enrolled }, caller, ctx);
    });
    for (const batch of batches) this.notifications.dispatch(batch);
    const row = await this.prisma.db.sectionStudent.findUniqueOrThrow({
      where: { id: membershipId },
      select: { id: true, joinedAt: true, section: { select: SECTION_REF_SELECT }, student: { select: ROSTER_STUDENT_SELECT }, invoice: { select: INVOICE_SELECT } },
    });
    return {
      membershipId: row.id,
      student: toRosterStudentDto(row.student, rosterProjectionOf(caller)),
      section: toSectionRef(row.section),
      since: row.joinedAt.toISOString(),
      invoice: row.invoice ? invoiceState(row.invoice) : null,
      activatable: false,
    };
  }

  // -------------------------------------------------------------------------
  // Transcript
  // -------------------------------------------------------------------------

  /**
   * The transcript of a student (D-R224): the closed years from their frozen records, newest first, and the year in
   * progress from the final grades fixed so far. Readable by the student, a guardian linked to them (while holding the
   * `guardian` role), the office (`classes.manage` + `grades.read_all`) and a teacher who teaches them now; anyone
   * else — and a soft-deleted student — 404.
   */
  async transcript(studentId: string, caller: AuthPrincipal): Promise<TranscriptDto> {
    const db = this.prisma.db;
    const student = await db.user.findFirst({ where: { id: studentId, deletedAt: null }, select: { id: true, fullName: true, displayName: true } });
    if (!student || !(await this.mayReadTranscript(db, studentId, caller))) throw schoolError.studentNotFound(studentId);

    const records = await db.schoolYearRecord.findMany({
      where: { studentUserId: studentId },
      select: {
        result: true,
        average: true,
        subjects: true,
        closing: { select: { id: true, name: true, closedAt: true, grade: { select: { name: true } }, section: { select: { name: true } } } },
      },
    });
    records.sort((a, b) => b.closing.closedAt.getTime() - a.closing.closedAt.getTime() || b.closing.id.localeCompare(a.closing.id));

    const membership = await db.sectionStudent.findFirst({ where: { studentUserId: studentId, leftAt: null }, select: { status: true, section: { select: SECTION_REF_SELECT } } });
    let current: TranscriptDto['current'] = null;
    if (membership) {
      if (membership.status === 'waiting') {
        current = { section: toSectionRef(membership.section), status: 'waiting', average: null, subjects: [] };
      } else {
        const links = await this.linksOf(db, membership.section.id);
        const finals = await this.finalsOf(db, links, [studentId]);
        const outcome = yearOutcome(this.yearSubjects(links, membership.section.isActive && membership.section.grade.isActive), (classId) => finals.get(`${classId}|${studentId}`));
        current = { section: toSectionRef(membership.section), status: 'active', average: outcome.average, subjects: outcome.subjects };
      }
    }
    return {
      student,
      current,
      years: records.map((row) => ({
        id: row.closing.id,
        name: row.closing.name,
        closedAt: row.closing.closedAt.toISOString(),
        gradeName: text(row.closing.grade.name),
        sectionName: text(row.closing.section.name),
        result: row.result,
        average: row.average === null ? null : row.average.toNumber(),
        subjects: readRecordSubjects(row.subjects),
      })),
    };
  }

  private async mayReadTranscript(db: Db, studentId: string, caller: AuthPrincipal): Promise<boolean> {
    if (caller.id === studentId) return true;
    if (caller.permissions.includes(MANAGE_SCHOOL_PERMISSION) && caller.permissions.includes(READ_SCHOOL_RESULTS_PERMISSION)) return true;
    if (seesChildren(caller.roles)) {
      const link = await db.guardianStudent.findFirst({ where: { guardianUserId: caller.id, studentUserId: studentId }, select: { studentUserId: true } });
      if (link) return true;
    }
    if (caller.roles.includes('teacher')) {
      const taught = await db.enrollment.findFirst({
        where: { studentUserId: studentId, status: 'active', class: { teachers: { some: { teacherUserId: caller.id } }, sectionSubjects: { some: {} } } },
        select: { id: true },
      });
      if (taught) return true;
    }
    return false;
  }

  // -------------------------------------------------------------------------
  // Helpers
  // -------------------------------------------------------------------------

  /**
   * Ends the memberships (`promoted`, to the target) and opens a WAITING membership in the target for each student,
   * with an invoice from the grade's fee plan when it has an active one; notifies each student and their guardians.
   * Returns how many invoices it issued. The caller locked both sections.
   */
  private async moveUp(
    tx: Tx,
    sectionId: string,
    target: LockedSection,
    students: ReadonlyArray<{ membershipId: string; studentId: string }>,
    feePlanId: string | null,
    caller: AuthPrincipal,
    batches: NotificationBatch[],
  ): Promise<number> {
    if (students.length === 0) return 0;
    const now = new Date();
    await tx.sectionStudent.updateMany({
      where: { id: { in: students.map((entry) => entry.membershipId) }, sectionId },
      data: { leftAt: now, endReason: 'promoted', transferredToId: target.id, endedById: caller.id },
    });
    const plan = feePlanId ? await tx.feePlan.findUnique({ where: { id: feePlanId }, select: { id: true, isActive: true } }) : null;
    const usable = plan?.isActive ? plan.id : null;
    let invoices = 0;
    const notices: Array<{ studentId: string; params: { gradeName: LocalizedText; sectionName: LocalizedText; total: string | null; currency: string | null } }> = [];
    for (const entry of students) {
      let invoiceId: string | null = null;
      let total: string | null = null;
      let currency: string | null = null;
      if (usable) {
        const issued = await this.invoices.issueForRequest(tx, { studentId: entry.studentId, enrollmentId: null, feePlanId: usable, callerId: caller.id, now });
        invoiceId = issued.invoiceId;
        total = issued.total;
        currency = issued.currency;
        invoices += 1;
      }
      await tx.sectionStudent.create({ data: { sectionId: target.id, studentUserId: entry.studentId, status: 'waiting', invoiceId, addedById: caller.id } });
      notices.push({ studentId: entry.studentId, params: { gradeName: target.grade.name, sectionName: target.name, total, currency } });
    }
    batches.push(await this.notifications.notifyStudents(tx, 'school.promoted', notices));
    return invoices;
  }

  /** The next active grade by order and its active section with this section's name. */
  private async nextOf(db: Db, sortOrder: number, sectionName: LocalizedText) {
    const grade = await db.schoolGrade.findFirst({
      where: { isActive: true, sortOrder: { gt: sortOrder } },
      orderBy: { sortOrder: 'asc' },
      select: { id: true, name: true, isActive: true, feePlanId: true },
    });
    if (!grade) return { grade: null, section: null };
    const sections = await db.schoolSection.findMany({ where: { gradeId: grade.id }, select: SECTION_REF_SELECT });
    const section = sameNamedSection(
      sectionName,
      sections.map((row) => ({ ...row, name: text(row.name) })),
    );
    return { grade, section: section ? (sections.find((row) => row.id === section.id) ?? null) : null };
  }

  private async linksOf(db: Db, sectionId: string): Promise<LinkRow[]> {
    const rows = await db.sectionSubject.findMany({ where: { sectionId }, select: LINK_SELECT });
    return rows.sort((a, b) => Number(b.isActive) - Number(a.isActive) || a.subject.sortOrder - b.subject.sortOrder || a.id.localeCompare(b.id));
  }

  private yearSubjects(links: readonly LinkRow[], sectionIsTaught: boolean): YearSubject[] {
    return links.map((link) => ({
      sectionSubjectId: link.id,
      classId: link.classId,
      taught: link.isActive && sectionIsTaught,
      subject: { code: link.subject.code, name: text(link.subject.name, link.subject.code) },
    }));
  }

  private async finalsOf(db: Db, links: readonly LinkRow[], studentIds: readonly string[]): Promise<Map<string, YearFinal>> {
    if (links.length === 0 || studentIds.length === 0) return new Map();
    const rows = await db.finalGrade.findMany({
      where: { enrollment: { classId: { in: links.map((link) => link.classId) }, studentUserId: { in: [...studentIds] } } },
      select: { percent: true, bandLabel: true, bandLetter: true, isPass: true, enrollment: { select: { classId: true, studentUserId: true } } },
    });
    return new Map(rows.map((row) => [`${row.enrollment.classId}|${row.enrollment.studentUserId}`, finalOf(row)]));
  }

  private async feePlanRef(db: Db, feePlanId: string): Promise<FeePlanRefDto | null> {
    const plan = await db.feePlan.findUnique({ where: { id: feePlanId }, select: { id: true, name: true, lines: true, isActive: true } });
    if (!plan) return null;
    const academy = await db.academy.findFirst({ select: { currency: true } });
    const total = readPlanLines(plan.lines).reduce((sum, line) => sum.plus(line.amount), new Prisma.Decimal(0));
    return { id: plan.id, name: text(plan.name), total: moneyText(total), currency: academy?.currency ?? '', isActive: plan.isActive };
  }

  private record(tx: Tx, action: string, sectionId: string, metadata: Record<string, unknown>, caller: AuthPrincipal, ctx: RequestContext) {
    return this.audit.record({ action, actorUserId: caller.id, entityType: SCHOOL_ENTITY_TYPES.section, entityId: sectionId, metadata, ...ctx }, tx);
  }
}
