import { Injectable } from '@nestjs/common';
import { toDecimalText } from '../assignments/assignments.changes.js';
import { toInstructionsText } from '../assignments/assignments.dto.js';
import { SUBMISSION_ROSTER_ENROLLMENT_STATUSES } from '../assignments/submissions.policy.js';
import { AuditService } from '../audit/audit.service.js';
import type { AuthPrincipal, RequestContext } from '../auth/principal.js';
import { readLocalizedText } from '../authorization/localized-text.js';
import { decodeKeysetCursor, encodeKeysetCursor } from '../common/keyset-cursor.js';
import type { SortOrder } from '../common/keyset-cursor.js';
import { Prisma } from '../generated/prisma/client.js';
import type { ClassStatus } from '../generated/prisma/client.js';
import { gradesError } from '../grades/grades.errors.js';
import { toInstant, toIso } from '../lessons/lessons.time.js';
import { titleSearchWhere } from '../lessons/title-search.js';
import { EMPTY_BATCH, NotificationsService } from '../notifications/notifications.service.js';
import type { NotificationBatch } from '../notifications/notifications.service.js';
import { formatNumber } from '../notifications/notifications.templates.js';
import { AutoCertificatesService } from '../certificates/auto-certificates.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { teachingRowWhere } from '../school/school.policy.js';
import { toLocalizedText } from '../roles/roles.dto.js';
import { displayTimeZone } from '../schedule/timetable.policy.js';
import { ExamGradingService, GRADING_TX } from './exam-grading.service.js';
import type { ClosedAttempt } from './exam-grading.service.js';
import { ExamQuestionsService } from './exam-questions.service.js';
import { EXAMS_ENTITY_TYPE } from './exams.audit.js';
import { isEmptyExamPatch, passScoreProblem, planExamUpdate } from './exams.changes.js';
import type { ExamPatch, ExamValues } from './exams.changes.js';
import { EXAMS_PAGE_DEFAULT } from './exams.dto.js';
import type { ChangeExamStatusDto, CreateExamDto, ExamDto, ExamListDto, ExamOnlineSummaryDto, ExamResultCountsDto, ListExamsQueryDto, UpdateExamDto } from './exams.dto.js';
import { EXAM_SORT_FIELD, afterExamCursor, examCursorKey, examOrderBy } from './exams.keyset.js';
import { MANUAL_SETTINGS, changedOnlineFields, isEmptyOnlinePatch, isWindowInverted, lockedOnlineFields, mergeOnline, onlineFieldsOnManual, windowStateOf } from './exams.online.js';
import type { OnlinePatch, OnlineValues } from './exams.online.js';
import { isClassFrozenForExams, isClassOpenForNewExam, seesEveryClass, visibleExamsWhere } from './exams.policy.js';
import { actionNeedsLiveClass, allowedExamActions, isExamDeletable, lockedExamFields, nextExamStatus } from './exams.status.js';
import type { ExamStatusAction } from './exams.status.js';

export const EXAMS_AUDIT_ACTIONS = {
  created: 'exams.created',
  updated: 'exams.updated',
  statusChanged: 'exams.status.changed',
  deleted: 'exams.deleted',
} as const;

export { EXAMS_ENTITY_TYPE };

/** The academy's time zone for `ExamDto.timeZone` (D-R41), or UTC while the academy row is missing. */
const FALLBACK_TIME_ZONE = 'UTC';

export const EXAM_SELECT = {
  id: true,
  classId: true,
  lessonId: true,
  title: true,
  description: true,
  type: true,
  status: true,
  scheduledAt: true,
  durationMinutes: true,
  maxScore: true,
  passScore: true,
  weight: true,
  publishedAt: true,
  delivery: true,
  closesAt: true,
  attemptsAllowed: true,
  resultsRelease: true,
  revealAnswers: true,
  createdAt: true,
  updatedAt: true,
  class: { select: { id: true, code: true, name: true, status: true, course: { select: { id: true, code: true, name: true } } } },
  lesson: { select: { id: true, title: true, startsAt: true, room: { select: { branch: { select: { timezone: true } } } } } },
} satisfies Prisma.ExamSelect;

export type ExamRow = Prisma.ExamGetPayload<{ select: typeof EXAM_SELECT }>;
type Tx = Prisma.TransactionClient;
type Db = Tx | PrismaService['db'];

const EMPTY_COUNTS: ExamResultCountsDto = { students: 0, scored: 0, absent: 0, excused: 0 };

function decimalOrNull(value: Prisma.Decimal | null): number | null {
  return value === null ? null : Number(value);
}

function toExamDto(row: ExamRow, counts: ExamResultCountsDto, activeStudents: number, academyTimeZone: string, online: ExamOnlineSummaryDto | null): ExamDto {
  return {
    id: row.id,
    class: {
      id: row.class.id,
      code: row.class.code,
      name: readLocalizedText(row.class.name) ?? { ar: row.class.code },
      status: row.class.status,
      course: { id: row.class.course.id, code: row.class.course.code, name: readLocalizedText(row.class.course.name) ?? { ar: row.class.course.code } },
    },
    lesson: row.lesson ? { id: row.lesson.id, title: readLocalizedText(row.lesson.title) ?? { ar: '' }, startsAt: toIso(row.lesson.startsAt) } : null,
    title: readLocalizedText(row.title) ?? { ar: '' },
    description: readLocalizedText(row.description),
    type: row.type,
    status: row.status,
    scheduledAt: row.scheduledAt ? toIso(row.scheduledAt) : null,
    durationMinutes: row.durationMinutes,
    // D-R41: the linked lesson's room branch zone, else the academy's.
    timeZone: displayTimeZone(row.lesson?.room?.branch?.timezone, academyTimeZone),
    maxScore: Number(row.maxScore),
    passScore: decimalOrNull(row.passScore),
    weight: decimalOrNull(row.weight),
    publishedAt: row.publishedAt ? toIso(row.publishedAt) : null,
    delivery: row.delivery,
    closesAt: row.closesAt ? toIso(row.closesAt) : null,
    attemptsAllowed: row.attemptsAllowed,
    resultsRelease: row.resultsRelease,
    revealAnswers: row.revealAnswers,
    online,
    results: counts,
    activeStudents,
    createdAt: toIso(row.createdAt),
    updatedAt: toIso(row.updatedAt),
  };
}

function valuesOf(row: ExamRow): ExamValues {
  return {
    title: readLocalizedText(row.title) ?? { ar: '' },
    description: readLocalizedText(row.description),
    type: row.type,
    lessonId: row.lessonId,
    scheduledAt: row.scheduledAt ? toIso(row.scheduledAt) : null,
    durationMinutes: row.durationMinutes,
    maxScore: toDecimalText(row.maxScore.toString())!,
    passScore: toDecimalText(row.passScore === null ? null : row.passScore.toString()),
    weight: toDecimalText(row.weight === null ? null : row.weight.toString()),
  };
}

/** The online settings of the exam as stored (D-R150); a manual exam carries the defaults. */
function onlineValuesOf(row: ExamRow): OnlineValues {
  return {
    delivery: row.delivery,
    closesAt: row.closesAt ? toIso(row.closesAt) : null,
    attemptsAllowed: row.attemptsAllowed,
    resultsRelease: row.resultsRelease,
    revealAnswers: row.revealAnswers,
  };
}

/** The online fields a body names (PATCH and create share the shape). */
function onlinePatchOf(input: Pick<UpdateExamDto, 'delivery' | 'closesAt' | 'attemptsAllowed' | 'resultsRelease' | 'revealAnswers'>): OnlinePatch {
  const patch: OnlinePatch = {};
  if (input.delivery !== undefined) patch.delivery = input.delivery;
  if (input.closesAt !== undefined) patch.closesAt = input.closesAt === null ? null : toIso(toInstant(input.closesAt));
  if (input.attemptsAllowed !== undefined) patch.attemptsAllowed = input.attemptsAllowed;
  if (input.resultsRelease !== undefined) patch.resultsRelease = input.resultsRelease;
  if (input.revealAnswers !== undefined) patch.revealAnswers = input.revealAnswers;
  return patch;
}

function jsonOrDbNull(value: unknown): Prisma.InputJsonValue | typeof Prisma.DbNull {
  return value === null ? Prisma.DbNull : (value as Prisma.InputJsonValue);
}

function toUpdateInput(data: ExamPatch): Prisma.ExamUncheckedUpdateInput {
  const input: Prisma.ExamUncheckedUpdateInput = {};
  if (data.title !== undefined) input.title = data.title as Prisma.InputJsonValue;
  if (data.description !== undefined) input.description = jsonOrDbNull(data.description);
  if (data.type !== undefined) input.type = data.type;
  if (data.lessonId !== undefined) input.lessonId = data.lessonId;
  if (data.scheduledAt !== undefined) input.scheduledAt = data.scheduledAt === null ? null : toInstant(data.scheduledAt);
  if (data.durationMinutes !== undefined) input.durationMinutes = data.durationMinutes;
  if (data.maxScore !== undefined) input.maxScore = data.maxScore;
  if (data.passScore !== undefined) input.passScore = data.passScore;
  if (data.weight !== undefined) input.weight = data.weight;
  return input;
}

/**
 * MOD-09-T03 — exams whose results a teacher records (roadmap §4h.4
 * API-113..API-118; owner decisions D-R42/D-R47). Visibility follows D-R16
 * through the class (`classes.manage` sees every class's exams, anyone else
 * those of the classes they teach — others are 404); writing needs
 * `exams.manage` and the same visibility. An exam is created as a draft for a
 * planned, open or running class, optionally held in one of its lessons; its
 * status moves through manual actions; `maxScore` is locked once a result
 * exists; an exam of a cancelled class is frozen. Creation locks the class row
 * (`FOR NO KEY UPDATE`, the MOD-05 lock), edits and actions lock the exam row,
 * deletion locks it `FOR UPDATE` (so a results batch of T04, which locks the
 * row too, serialises with all of them). Every write is one transaction with
 * exactly one audit event; an identical PATCH writes and records nothing.
 * Since MOD-12-T03 (roadmap §4j.5) two status actions also notify the
 * learners inside that transaction: `schedule` (`exam.scheduled`) and
 * `publish` (`exam.results_published`) — nothing else does.
 *
 * Since MOD-09 phase 2 (roadmap §4r, D-R150..D-R159) an exam also has a
 * `delivery`. A `manual` exam — every exam that existed before — goes through
 * exactly the statements above. An `online` exam adds: its settings in the
 * same PATCH (`delivery` changes in a draft only; once the learners see it its
 * `maxScore` is frozen with its questions, and once somebody has started the
 * window only moves later and the attempts only rise); `schedule` checks that
 * it is ready and freezes a copy of its questions (`ExamQuestionsService`);
 * `unschedule` is refused once somebody has started; `publish` waits for the
 * window to close. No status was added (D-R151).
 */
@Injectable()
export class ExamsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly examQuestions: ExamQuestionsService,
    private readonly grading: ExamGradingService,
    private readonly autoCertificates: AutoCertificatesService,
  ) {}

  async list(query: ListExamsQueryDto, caller: AuthPrincipal): Promise<ExamListDto> {
    const order: SortOrder = query.order ?? 'asc';
    const limit = query.limit ?? EXAMS_PAGE_DEFAULT;
    const filters: Prisma.ExamWhereInput[] = [visibleExamsWhere(caller)];
    if (query.classId) filters.push({ classId: query.classId });
    if (query.lessonId) filters.push({ lessonId: query.lessonId });
    if (query.status) filters.push({ status: query.status });
    if (query.type) filters.push({ type: query.type });
    if (query.delivery) filters.push({ delivery: query.delivery });
    if (query.from) filters.push({ scheduledAt: { gte: toInstant(query.from) } });
    if (query.to) filters.push({ scheduledAt: { lte: toInstant(query.to) } });
    if (query.q) filters.push(titleSearchWhere(query.q));
    if (query.cursor) {
      const cursor = decodeKeysetCursor(query.cursor, EXAM_SORT_FIELD, order, true, () => gradesError.cursorInvalid());
      const after = afterExamCursor(cursor.key as string, cursor.id, order);
      if (after === null) throw gradesError.cursorInvalid();
      filters.push(after);
    }
    const rows = await this.prisma.db.exam.findMany({ where: { AND: filters }, orderBy: examOrderBy(order), take: limit + 1, select: EXAM_SELECT });
    const page = rows.slice(0, limit);
    const last = page.at(-1);
    const nextCursor = rows.length > limit && last ? encodeKeysetCursor({ sort: EXAM_SORT_FIELD, order, key: examCursorKey(last.scheduledAt), id: last.id }) : null;
    return { items: await this.toDtos(this.prisma.db, page), nextCursor };
  }

  async get(id: string, caller: AuthPrincipal): Promise<ExamDto> {
    const row = await this.prisma.db.exam.findFirst({ where: { AND: [{ id }, visibleExamsWhere(caller)] }, select: EXAM_SELECT });
    if (!row) throw gradesError.examNotFound(id);
    const [dto] = await this.toDtos(this.prisma.db, [row]);
    return dto!;
  }

  /** `POST /api/classes/:id/exams` — a draft for a planned, open or running class (API-115). */
  async create(classId: string, input: CreateExamDto, caller: AuthPrincipal, ctx: RequestContext): Promise<ExamDto> {
    const passScore = input.passScore ?? null;
    if (passScore !== null && passScore > input.maxScore) throw gradesError.passScoreInvalid(passScore, input.maxScore);
    // D-R150: a manual exam carries no online setting; an online one starts from the defaults.
    const onlinePatch = onlinePatchOf(input);
    const delivery = input.delivery ?? 'manual';
    const notAllowed = onlineFieldsOnManual(delivery, onlinePatch);
    if (notAllowed.length > 0) throw gradesError.onlineSettingsNotAllowed(notAllowed);
    const online = mergeOnline({ delivery, ...MANUAL_SETTINGS }, onlinePatch);
    const opensAt = input.scheduledAt === undefined || input.scheduledAt === null ? null : toIso(toInstant(input.scheduledAt));
    if (isWindowInverted(opensAt, online.closesAt)) throw gradesError.windowInvalid(opensAt, online.closesAt);
    return this.prisma.db.$transaction(async (tx) => {
      const klass = await this.lockClass(tx, classId, caller);
      if (!isClassOpenForNewExam(klass.status)) throw gradesError.classClosed(classId, klass.status);
      const lessonId = input.lessonId ?? null;
      if (lessonId !== null) await this.assertLessonOfClass(tx, lessonId, classId);
      const created = await tx.exam.create({
        data: {
          classId,
          lessonId,
          createdById: caller.id,
          title: toLocalizedText(input.title) as Prisma.InputJsonValue,
          description: input.description === undefined || input.description === null ? Prisma.DbNull : (toInstructionsText(input.description) as Prisma.InputJsonValue),
          type: input.type,
          scheduledAt: input.scheduledAt === undefined || input.scheduledAt === null ? null : toInstant(input.scheduledAt),
          durationMinutes: input.durationMinutes ?? null,
          maxScore: toDecimalText(input.maxScore)!,
          passScore: toDecimalText(passScore),
          weight: toDecimalText(input.weight ?? null),
          delivery: online.delivery,
          closesAt: online.closesAt === null ? null : toInstant(online.closesAt),
          attemptsAllowed: online.attemptsAllowed,
          resultsRelease: online.resultsRelease,
          revealAnswers: online.revealAnswers,
        },
        select: { id: true },
      });
      await this.audit.record(
        {
          action: EXAMS_AUDIT_ACTIONS.created,
          actorUserId: caller.id,
          entityType: EXAMS_ENTITY_TYPE,
          entityId: created.id,
          // A manual exam records what it always did; an online one says so.
          metadata: { classId, code: klass.code, type: input.type, ...(online.delivery === 'online' ? { delivery: online.delivery } : {}) },
          ...ctx,
        },
        tx,
      );
      return this.read(tx, created.id);
    });
  }

  async update(id: string, input: UpdateExamDto, caller: AuthPrincipal, ctx: RequestContext): Promise<ExamDto> {
    if (isEmptyExamPatch(input) && isEmptyOnlinePatch(input)) throw gradesError.nothingToUpdate();
    const onlinePatch = onlinePatchOf(input);
    const patch: ExamPatch = {};
    if (input.title !== undefined) patch.title = toLocalizedText(input.title);
    if (input.description !== undefined) patch.description = input.description === null ? null : toInstructionsText(input.description);
    if (input.type !== undefined) patch.type = input.type;
    if (input.lessonId !== undefined) patch.lessonId = input.lessonId;
    if (input.scheduledAt !== undefined) patch.scheduledAt = input.scheduledAt === null ? null : toIso(toInstant(input.scheduledAt));
    if (input.durationMinutes !== undefined) patch.durationMinutes = input.durationMinutes;
    if (input.maxScore !== undefined) patch.maxScore = toDecimalText(input.maxScore)!;
    if (input.passScore !== undefined) patch.passScore = toDecimalText(input.passScore);
    if (input.weight !== undefined) patch.weight = toDecimalText(input.weight);

    return this.prisma.db.$transaction(async (tx) => {
      const row = await this.lockExam(tx, id, caller, 'NO KEY UPDATE');
      const current = valuesOf(row);
      const plan = planExamUpdate(current, patch);
      // The online settings (D-R150): what the exam would carry, and which of them really change.
      const currentOnline = onlineValuesOf(row);
      const nextOnline = mergeOnline(currentOnline, onlinePatch);
      const notAllowed = onlineFieldsOnManual(nextOnline.delivery, onlinePatch);
      if (notAllowed.length > 0) throw gradesError.onlineSettingsNotAllowed(notAllowed);
      const onlineFields = changedOnlineFields(currentOnline, nextOnline);
      if (plan.fields.length === 0 && onlineFields.length === 0) return this.read(tx, id);
      if (isClassFrozenForExams(row.class.status)) throw gradesError.classClosed(row.classId, row.class.status);
      const resultCount = await tx.examResult.count({ where: { examId: id } });
      const attemptCount = row.delivery === 'online' ? await tx.examAttempt.count({ where: { examId: id } }) : 0;
      const locked = [
        ...new Set([
          ...lockedExamFields(resultCount, plan.fields),
          ...lockedOnlineFields(
            { status: row.status, delivery: row.delivery, attemptCount },
            { scheduledAt: current.scheduledAt, closesAt: currentOnline.closesAt, durationMinutes: current.durationMinutes, attemptsAllowed: currentOnline.attemptsAllowed },
            {
              ...(onlineFields.includes('delivery') ? { delivery: nextOnline.delivery } : {}),
              ...(plan.data.maxScore !== undefined ? { maxScore: plan.data.maxScore } : {}),
              ...(plan.data.scheduledAt !== undefined ? { scheduledAt: plan.data.scheduledAt } : {}),
              ...(plan.data.durationMinutes !== undefined ? { durationMinutes: plan.data.durationMinutes } : {}),
              ...(onlineFields.includes('closesAt') ? { closesAt: nextOnline.closesAt } : {}),
              ...(onlineFields.includes('attemptsAllowed') ? { attemptsAllowed: nextOnline.attemptsAllowed } : {}),
            },
          ),
        ]),
      ];
      if (locked.length > 0) throw gradesError.examLocked(row.status, locked, resultCount, row.delivery === 'online' ? attemptCount : undefined);
      const pass = passScoreProblem(current, plan.data);
      if (pass !== null) throw gradesError.passScoreInvalid(pass.passScore, pass.maxScore);
      const opensAt = plan.data.scheduledAt !== undefined ? plan.data.scheduledAt : current.scheduledAt;
      if (isWindowInverted(opensAt, nextOnline.closesAt)) throw gradesError.windowInvalid(opensAt, nextOnline.closesAt);
      if (typeof plan.data.lessonId === 'string') await this.assertLessonOfClass(tx, plan.data.lessonId, row.classId);
      const data = toUpdateInput(plan.data);
      if (onlineFields.includes('delivery')) data.delivery = nextOnline.delivery;
      if (onlineFields.includes('closesAt')) data.closesAt = nextOnline.closesAt === null ? null : toInstant(nextOnline.closesAt);
      if (onlineFields.includes('attemptsAllowed')) data.attemptsAllowed = nextOnline.attemptsAllowed;
      if (onlineFields.includes('resultsRelease')) data.resultsRelease = nextOnline.resultsRelease;
      if (onlineFields.includes('revealAnswers')) data.revealAnswers = nextOnline.revealAnswers;
      await tx.exam.update({ where: { id }, data, select: { id: true } });
      // An online draft turned manual keeps no linked question (a manual exam asks none).
      const unlinked = row.delivery === 'online' && nextOnline.delivery === 'manual' ? await this.examQuestions.unlinkAll(tx, id) : 0;
      await this.audit.record(
        {
          action: EXAMS_AUDIT_ACTIONS.updated,
          actorUserId: caller.id,
          entityType: EXAMS_ENTITY_TYPE,
          entityId: id,
          metadata: { classId: row.classId, code: row.class.code, fields: [...plan.fields, ...onlineFields], ...(unlinked > 0 ? { unlinkedQuestions: unlinked } : {}) },
          ...ctx,
        },
        tx,
      );
      return this.read(tx, id);
    });
  }

  /**
   * schedule / unschedule / publish / unpublish (exams.status.ts). Since
   * MOD-12-T03 an effective `schedule` or `publish` also writes its
   * notifications in this transaction (`notifyStatusChange()`); their e-mail
   * copies are handed to the dispatcher after the commit.
   */
  async changeStatus(id: string, input: ChangeExamStatusDto, caller: AuthPrincipal, ctx: RequestContext): Promise<ExamDto> {
    // J-F67: the attempts `publish` closes, for the certificate check after the commit.
    const closed: ClosedAttempt[] = [];
    const { dto, batch } = await this.prisma.db.$transaction(async (tx) => {
      const row = await this.lockExam(tx, id, caller, 'NO KEY UPDATE');
      if (actionNeedsLiveClass(input.action) && isClassFrozenForExams(row.class.status)) throw gradesError.classClosed(row.classId, row.class.status);
      const to = nextExamStatus(input.action, row.status);
      if (to === null) throw gradesError.invalidTransition(row.status, input.action, allowedExamActions(row.status));
      if (input.action === 'unschedule') {
        const resultCount = await tx.examResult.count({ where: { examId: id } });
        if (resultCount > 0) throw gradesError.examHasResults(input.action, resultCount);
      }
      if (row.delivery === 'online') await this.moveOnlineExam(tx, input.action, row, closed);
      const data: Prisma.ExamUncheckedUpdateInput = { status: to };
      if (input.action === 'publish') data.publishedAt = new Date();
      if (input.action === 'unpublish') data.publishedAt = null;
      await tx.exam.update({ where: { id }, data, select: { id: true } });
      await this.audit.record(
        {
          action: EXAMS_AUDIT_ACTIONS.statusChanged,
          actorUserId: caller.id,
          entityType: EXAMS_ENTITY_TYPE,
          entityId: id,
          metadata: { classId: row.classId, code: row.class.code, action: input.action, from: row.status, to, ...(input.reason !== undefined ? { reason: input.reason } : {}) },
          ...ctx,
        },
        tx,
      );
      const dto = await this.read(tx, id);
      // Only reached once the status has moved: a refusal threw above and wrote nothing.
      const batch = await this.notifyStatusChange(tx, input.action, row, dto);
      return { dto, batch };
      // The limits of a grading transaction: publishing an online exam closes and grades what is still open.
    }, GRADING_TX);
    this.notifications.dispatch(batch);
    await this.grading.awardAfterClose(closed);
    // CH-0244: publishing releases the results, so a student who passed the last exam of the class may now earn the course certificate.
    if (input.action === 'publish') await this.autoCertificates.awardForExam(id);
    return dto;
  }

  /** Deletes a draft or scheduled exam without any result (whatever the class status); anything else is 409 exam_not_deletable. */
  async remove(id: string, caller: AuthPrincipal, ctx: RequestContext): Promise<void> {
    await this.prisma.db.$transaction(async (tx) => {
      const row = await this.lockExam(tx, id, caller, 'UPDATE');
      const resultCount = await tx.examResult.count({ where: { examId: id } });
      if (!isExamDeletable(row.status, resultCount)) throw gradesError.examNotDeletable(row.status, resultCount);
      // An online exam somebody has started holds no result yet, but it is no longer deletable either.
      const attemptCount = row.delivery === 'online' ? await tx.examAttempt.count({ where: { examId: id } }) : 0;
      if (attemptCount > 0) throw gradesError.examNotDeletable(row.status, resultCount, attemptCount);
      await tx.exam.delete({ where: { id }, select: { id: true } });
      await this.audit.record(
        { action: EXAMS_AUDIT_ACTIONS.deleted, actorUserId: caller.id, entityType: EXAMS_ENTITY_TYPE, entityId: id, metadata: { classId: row.classId, code: row.class.code }, ...ctx },
        tx,
      );
    });
  }

  // ---------------------------------------------------------------------------

  /**
   * MOD-09 phase 2 — what a status action means for an ONLINE exam, inside the
   * action's transaction and under the exam-row lock (a manual exam never gets
   * here):
   *   - `schedule`: the exam must be ready — at least one linked question,
   *     every one of them ready, points summing to `maxScore`, its window and
   *     its time limit (`409 exam_not_ready`) — and a copy of each question is
   *     frozen (D-R158/D-R159);
   *   - `unschedule`: refused once somebody has started (`409
   *     exam_has_attempts`); otherwise the copies are dropped and the exam
   *     follows its bank questions again;
   *   - `publish`: the results are released after the window has closed
   *     (`409 exam_window_open`), so nobody is still answering (D-R157); an
   *     attempt the server has not closed yet is closed and graded here with
   *     what was saved (D-R154), so the released results are complete and the
   *     `exam.results_published` notification below sees them;
   *   - `unpublish`: nothing more.
   */
  private async moveOnlineExam(tx: Tx, action: ExamStatusAction, row: ExamRow, closed: ClosedAttempt[]): Promise<void> {
    const now = new Date();
    if (action === 'schedule') {
      await this.examQuestions.freeze(tx, row, now);
      return;
    }
    if (action === 'unschedule') {
      const attemptCount = await tx.examAttempt.count({ where: { examId: row.id } });
      if (attemptCount > 0) throw gradesError.examHasAttempts(action, attemptCount);
      await this.examQuestions.thaw(tx, row.id);
      return;
    }
    if (action === 'publish') {
      if (windowStateOf(row.scheduledAt, row.closesAt, now) !== 'closed') throw gradesError.examWindowOpen(row.closesAt ? toIso(row.closesAt) : null);
      await this.grading.closeAllOpenOfExam(tx, row.id, now, closed);
    }
  }

  /**
   * MOD-12-T03 — what a status action that really moved the exam tells the
   * learners (roadmap §4j.5; D-R80/D-R81), written inside the action's own
   * transaction:
   *   - `schedule` → `exam.scheduled`, a class event: the students with an
   *     active enrollment and their guardians, the date in the exam's display
   *     zone (the `timeZone` of the DTO — D-R41);
   *   - `publish` → `exam.results_published`, a student event: one item per
   *     recorded result with that student's own status and score — never the
   *     feedback or the recorder. No result row, no notification: an exam
   *     published without any result tells nobody;
   *   - `unschedule` / `unpublish` → nobody.
   * `row` is the exam as it was locked (an action changes neither its date nor
   * its maximum score); `dto` is what the route answers — the localized texts
   * and the display zone are taken from it, so both always say the same.
   */
  private async notifyStatusChange(tx: Tx, action: ExamStatusAction, row: ExamRow, dto: ExamDto): Promise<NotificationBatch> {
    if (action === 'schedule') {
      return this.notifications.notifyClass(tx, 'exam.scheduled', row.classId, {
        examId: row.id,
        classId: row.classId,
        title: dto.title,
        className: dto.class.name,
        scheduledAt: row.scheduledAt,
        timeZone: dto.timeZone,
      });
    }
    if (action === 'publish') {
      const results = await tx.examResult.findMany({ where: { examId: row.id }, orderBy: { studentUserId: 'asc' }, select: { studentUserId: true, status: true, score: true } });
      const maxScore = formatNumber(row.maxScore);
      return this.notifications.notifyStudents(
        tx,
        'exam.results_published',
        results.map((result) => ({
          studentId: result.studentUserId,
          params: {
            examId: row.id,
            classId: row.classId,
            title: dto.title,
            result: result.status,
            score: result.status === 'scored' && result.score !== null ? formatNumber(result.score) : null,
            maxScore,
          },
        })),
      );
    }
    return EMPTY_BATCH;
  }

  /** Locks the class row (the MOD-05 lock) and applies the visibility rule; an unknown or invisible class is 404. */
  private async lockClass(tx: Tx, classId: string, caller: AuthPrincipal): Promise<{ code: string; status: ClassStatus }> {
    const locked = await tx.$queryRaw<{ code: string; status: ClassStatus }[]>`
      SELECT code, status FROM classes WHERE id = ${classId}::uuid FOR NO KEY UPDATE`;
    const klass = locked[0];
    if (!klass) throw gradesError.classNotFound(classId);
    if (!seesEveryClass(caller)) {
      const assigned = await tx.classTeacher.findFirst({ where: { classId, ...teachingRowWhere(caller.id) }, select: { classId: true } });
      if (!assigned) throw gradesError.classNotFound(classId);
    }
    return klass;
  }

  /** Locks the exam row and reads it with the visibility rule; an unknown or invisible exam is 404. */
  private async lockExam(tx: Tx, id: string, caller: AuthPrincipal, mode: 'NO KEY UPDATE' | 'UPDATE'): Promise<ExamRow> {
    const locked =
      mode === 'UPDATE'
        ? await tx.$queryRaw<{ id: string }[]>`SELECT id FROM exams WHERE id = ${id}::uuid FOR UPDATE`
        : await tx.$queryRaw<{ id: string }[]>`SELECT id FROM exams WHERE id = ${id}::uuid FOR NO KEY UPDATE`;
    if (locked.length === 0) throw gradesError.examNotFound(id);
    const row = await tx.exam.findFirst({ where: { AND: [{ id }, visibleExamsWhere(caller)] }, select: EXAM_SELECT });
    if (!row) throw gradesError.examNotFound(id);
    return row;
  }

  private async assertLessonOfClass(tx: Tx, lessonId: string, classId: string): Promise<void> {
    const lesson = await tx.lesson.findUnique({ where: { id: lessonId }, select: { classId: true } });
    if (!lesson) throw gradesError.lessonNotFound(lessonId);
    if (lesson.classId !== classId) throw gradesError.lessonMismatch(lessonId, classId);
  }

  private async read(db: Db, id: string): Promise<ExamDto> {
    const row = await db.exam.findUniqueOrThrow({ where: { id }, select: EXAM_SELECT });
    const [dto] = await this.toDtos(db, [row]);
    return dto!;
  }

  /** The DTOs of a page: one grouped query for the results, one for the active enrollments, one read of the academy's zone (sequential — `db` may be a transaction). */
  private async toDtos(db: Db, rows: readonly ExamRow[]): Promise<ExamDto[]> {
    if (rows.length === 0) return [];
    const results = await db.examResult.groupBy({ by: ['examId', 'status'], where: { examId: { in: rows.map((row) => row.id) } }, _count: { _all: true } });
    const counts: Record<string, ExamResultCountsDto> = {};
    for (const group of results) {
      const entry = (counts[group.examId] ??= { ...EMPTY_COUNTS });
      entry[group.status] += group._count._all;
      entry.students += group._count._all;
    }
    const actives = await db.enrollment.groupBy({ by: ['classId'], where: { classId: { in: [...new Set(rows.map((row) => row.classId))] }, status: { in: [...SUBMISSION_ROSTER_ENROLLMENT_STATUSES] } }, _count: { _all: true } });
    const active = Object.fromEntries(actives.map((group) => [group.classId, group._count._all]));
    const academy = await db.academy.findFirst({ select: { timezone: true } });
    const timeZone = academy?.timezone ?? FALLBACK_TIME_ZONE;
    // Nothing is read here for a page of manual exams.
    const online = await this.examQuestions.summaries(db, rows, new Date());
    return rows.map((row) => toExamDto(row, counts[row.id] ?? EMPTY_COUNTS, active[row.classId] ?? 0, timeZone, online.get(row.id) ?? null));
  }
}
