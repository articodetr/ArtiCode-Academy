// TSK-094 — the learner's recorded recitation (D-R191..D-R195).
//
// Who sees what:
// - the learner: their own recitations, of the lessons of a course they study
//   (the MOD-20 ownership rule — an `active`/`completed` enrollment of their
//   own in an open class of the course, the lesson published, its level open);
//   they send one only through an `active` enrollment;
// - a guardian: the recitations of their linked, not soft-deleted children
//   while they hold the `guardian` role — read and play, never send or review;
// - the teachers of the class (and `classes.manage`): the recitations sent in
//   that class — the `visibleClassesWhere()` rule — to play, rate or return.
// Anyone else gets 404 `recitation_not_found` for a recitation, as if it did
// not exist.
//
// The audio lives in `lesson_recitations.data`, never in `media_files` (whose
// files are public — API-371): API-376 serves it with `private, no-store`.
import { HttpException, Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import type { AuthPrincipal, RequestContext } from '../auth/principal.js';
import { readLocalizedText } from '../authorization/localized-text.js';
import type { LocalizedText } from '../authorization/localized-text.js';
import { visibleClassesWhere } from '../classes/classes.policy.js';
import { classesError } from '../classes/classes.errors.js';
import { relationOf, seesChildren } from '../enrollments/my-classes.policy.js';
import { Prisma } from '../generated/prisma/client.js';
import { levelStateOf } from '../learning/learning.curriculum.js';
import { learningError } from '../learning/learning.errors.js';
import { learningAccessOf } from '../learning/my-learning.policy.js';
import { EMPTY_BATCH, NotificationsService } from '../notifications/notifications.service.js';
import type { NotificationBatch } from '../notifications/notifications.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { calendarDateIn } from '../schedule/schedule.time.js';
import { OPEN_CLASS } from '../school/school.policy.js';
import type { ByteRange } from '../media/media.rules.js';
import type {
  ListClassRecitationsQueryDto,
  ListMyRecitationsQueryDto,
  MyItemRecitationsDto,
  RecitationDto,
  RecitationListDto,
  RecitationListItemDto,
  ReviewRecitationDto,
} from './recitations.dto.js';
import { recitationError } from './recitations.errors.js';
import {
  durationOf,
  planReview,
  RECITATION_CONTENT_TYPES,
  RECITATION_MAX_BYTES,
  RECITATION_MAX_SECONDS,
  recitationBlocker,
  recitationBytesMatch,
  recitationsToPrune,
  recitationTypeOf,
} from './recitations.rules.js';

export const RECITATIONS_ENTITY_TYPE = 'lesson_recitations';
export const RECITATION_AUDIT_ACTIONS = {
  submitted: 'recitations.submitted',
  reviewed: 'recitations.reviewed',
  returned: 'recitations.returned',
} as const;

/** A list returns at most this many recitations, newest first. */
export const RECITATION_LIST_MAX = 200;

const FALLBACK_TIME_ZONE = 'UTC';

type Db = PrismaService['db'] | Prisma.TransactionClient;

const PERSON_SELECT = { fullName: true, displayName: true } as const;

/** Everything but the bytes. */
const RECITATION_SELECT = {
  id: true,
  syllabusItemId: true,
  courseId: true,
  classId: true,
  studentUserId: true,
  status: true,
  contentType: true,
  bytes: true,
  durationSeconds: true,
  submittedAt: true,
  rating: true,
  comment: true,
  reviewedAt: true,
  reviewer: { select: PERSON_SELECT },
} satisfies Prisma.LessonRecitationSelect;

const LIST_SELECT = {
  ...RECITATION_SELECT,
  student: { select: { id: true, ...PERSON_SELECT } },
  syllabusItem: { select: { id: true, courseId: true, title: true } },
  class: { select: { id: true, code: true, name: true } },
} satisfies Prisma.LessonRecitationSelect;

type RecitationRow = Prisma.LessonRecitationGetPayload<{ select: typeof RECITATION_SELECT }>;
type ListRow = Prisma.LessonRecitationGetPayload<{ select: typeof LIST_SELECT }>;

const ACCESS_SELECT = { id: true, status: true, enrolledAt: true, class: { select: { id: true, startsOn: true } } } satisfies Prisma.EnrollmentSelect;

export interface RecitationAudioHead {
  id: string;
  contentType: string;
  bytes: number;
  etag: string;
}

function text(value: unknown): LocalizedText {
  return readLocalizedText(value) ?? { ar: '' };
}

export function recitationAudioPath(id: string): string {
  return `/api/recitations/${id}/audio`;
}

function toDto(row: RecitationRow): RecitationDto {
  return {
    id: row.id,
    status: row.status,
    contentType: row.contentType,
    bytes: row.bytes,
    durationSeconds: row.durationSeconds,
    submittedAt: row.submittedAt.toISOString(),
    rating: row.rating,
    comment: row.comment,
    reviewedAt: row.reviewedAt ? row.reviewedAt.toISOString() : null,
    reviewer: row.reviewer ? { fullName: row.reviewer.fullName, displayName: row.reviewer.displayName } : null,
    audioUrl: recitationAudioPath(row.id),
  };
}

function toListItem(row: ListRow, relation: RecitationListItemDto['relation']): RecitationListItemDto {
  return {
    ...toDto(row),
    student: { id: row.student.id, fullName: row.student.fullName, displayName: row.student.displayName },
    lesson: { id: row.syllabusItem.id, courseId: row.syllabusItem.courseId, title: text(row.syllabusItem.title) },
    class: { id: row.class.id, code: row.class.code, name: text(row.class.name) },
    relation,
  };
}

function dateOnly(value: Date | null): string | null {
  return value ? value.toISOString().slice(0, 10) : null;
}

@Injectable()
export class RecitationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  // -------------------------------------------------------------------------
  // API-372 — my recitations of a lesson
  // -------------------------------------------------------------------------

  async mine(itemId: string, caller: AuthPrincipal): Promise<MyItemRecitationsDto> {
    const db = this.prisma.db;
    const { item, enrollment } = await this.learnerAccess(db, itemId, caller.id);
    const rows = await db.lessonRecitation.findMany({
      where: { studentUserId: caller.id, syllabusItemId: item.id },
      orderBy: [{ submittedAt: 'desc' }, { id: 'desc' }],
      select: RECITATION_SELECT,
    });
    return {
      itemId: item.id,
      acceptsRecitation: item.acceptsRecitation,
      blocker: recitationBlocker({ acceptsRecitation: item.acceptsRecitation, enrollmentActive: enrollment.status === 'active', latestStatus: rows[0]?.status ?? null }),
      maxSeconds: RECITATION_MAX_SECONDS,
      maxBytes: RECITATION_MAX_BYTES,
      contentTypes: [...RECITATION_CONTENT_TYPES],
      items: rows.map(toDto),
    };
  }

  // -------------------------------------------------------------------------
  // API-373 — sending a recitation
  // -------------------------------------------------------------------------

  async submit(
    itemId: string,
    contentTypeHeader: string | undefined,
    body: unknown,
    durationHeader: string | undefined,
    caller: AuthPrincipal,
    ctx: RequestContext,
  ): Promise<RecitationDto> {
    const db = this.prisma.db;
    const { item, enrollment } = await this.learnerAccess(db, itemId, caller.id);
    if (!item.acceptsRecitation) throw recitationError.notAccepted(item.id);
    if (enrollment.status !== 'active') throw recitationError.notActive(item.id);
    const pending = await db.lessonRecitation.findFirst({ where: { studentUserId: caller.id, syllabusItemId: item.id, status: 'submitted' }, select: { id: true } });
    if (pending) throw recitationError.pending(pending.id);

    const type = recitationTypeOf(contentTypeHeader);
    if (type === null) throw recitationError.typeUnsupported(RECITATION_CONTENT_TYPES);
    // The raw parser left a Buffer only for an accepted type with a bearer token; anything else is no recording.
    if (!Buffer.isBuffer(body) || body.length === 0) throw recitationError.invalid('empty');
    if (body.length > RECITATION_MAX_BYTES) throw recitationError.tooLarge(RECITATION_MAX_BYTES);
    if (!recitationBytesMatch(body, type)) throw recitationError.invalid('type_mismatch');
    const durationSeconds = durationOf(durationHeader);
    if (durationSeconds === null) throw recitationError.invalid('duration');

    let batch: NotificationBatch = EMPTY_BATCH;
    let created: RecitationRow;
    try {
      created = await db.$transaction(async (tx) => {
        const row = await tx.lessonRecitation.create({
          data: {
            syllabusItemId: item.id,
            courseId: item.courseId,
            classId: enrollment.class.id,
            studentUserId: caller.id,
            status: 'submitted',
            contentType: type,
            bytes: body.length,
            data: new Uint8Array(body),
            durationSeconds,
          },
          select: RECITATION_SELECT,
        });
        // D-R192: the newest three are kept; the others go with their audio.
        const ids = await tx.lessonRecitation.findMany({
          where: { studentUserId: caller.id, syllabusItemId: item.id },
          orderBy: [{ submittedAt: 'desc' }, { id: 'desc' }],
          select: { id: true },
        });
        const pruned = recitationsToPrune(ids.map((entry) => entry.id));
        if (pruned.length > 0) await tx.lessonRecitation.deleteMany({ where: { id: { in: pruned }, status: { not: 'submitted' } } });
        await this.audit.record(
          {
            action: RECITATION_AUDIT_ACTIONS.submitted,
            actorUserId: caller.id,
            entityType: RECITATIONS_ENTITY_TYPE,
            entityId: row.id,
            metadata: { itemId: item.id, classId: enrollment.class.id, contentType: type, bytes: body.length, durationSeconds, pruned: pruned.length },
            ...ctx,
          },
          tx,
        );
        const klass = await tx.class.findUniqueOrThrow({ where: { id: enrollment.class.id }, select: { name: true } });
        batch = await this.notifications.notifyTeachers(
          tx,
          'recitation.submitted',
          { recitationId: row.id, classId: enrollment.class.id, studentName: caller.displayName ?? caller.fullName, lessonTitle: text(item.title), className: text(klass.name) },
          [caller.id],
        );
        return row;
      });
    } catch (error) {
      if (error instanceof HttpException) throw error;
      // Two sends at once: the partial unique index lets one through.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw recitationError.pending(null);
      throw error;
    }
    this.notifications.dispatch(batch);
    return toDto(created);
  }

  // -------------------------------------------------------------------------
  // API-374 — the recitations of a class (its teachers, `classes.manage`)
  // -------------------------------------------------------------------------

  async ofClass(classId: string, query: ListClassRecitationsQueryDto, caller: AuthPrincipal): Promise<RecitationListDto> {
    const db = this.prisma.db;
    const klass = await db.class.findFirst({ where: { AND: [{ id: classId }, visibleClassesWhere(caller)] }, select: { id: true } });
    if (!klass) throw classesError.classNotFound(classId);
    const base: Prisma.LessonRecitationWhereInput = { classId, ...(query.itemId ? { syllabusItemId: query.itemId } : {}) };
    const status = query.status && query.status !== 'all' ? { status: query.status } : {};
    const [rows, pendingCount] = await Promise.all([
      db.lessonRecitation.findMany({ where: { ...base, ...status }, orderBy: [{ submittedAt: 'desc' }, { id: 'desc' }], take: RECITATION_LIST_MAX, select: LIST_SELECT }),
      db.lessonRecitation.count({ where: { ...base, status: 'submitted' } }),
    ]);
    return { items: rows.map((row) => toListItem(row, 'teacher')), pendingCount };
  }

  // -------------------------------------------------------------------------
  // API-377 — my recitations and my children's (read only for a guardian)
  // -------------------------------------------------------------------------

  async myList(query: ListMyRecitationsQueryDto, caller: AuthPrincipal): Promise<RecitationListDto> {
    const db = this.prisma.db;
    const owners: Prisma.LessonRecitationWhereInput[] = [{ studentUserId: caller.id }];
    if (seesChildren(caller.roles)) owners.push({ student: { deletedAt: null, guardians: { some: { guardianUserId: caller.id } } } });
    const where: Prisma.LessonRecitationWhereInput = {
      OR: owners,
      ...(query.studentId ? { studentUserId: query.studentId } : {}),
      ...(query.classId ? { classId: query.classId } : {}),
    };
    const [rows, pendingCount] = await Promise.all([
      db.lessonRecitation.findMany({ where, orderBy: [{ submittedAt: 'desc' }, { id: 'desc' }], take: RECITATION_LIST_MAX, select: LIST_SELECT }),
      db.lessonRecitation.count({ where: { ...where, status: 'submitted' } }),
    ]);
    return { items: rows.map((row) => toListItem(row, relationOf(row.studentUserId, caller.id))), pendingCount };
  }

  // -------------------------------------------------------------------------
  // API-375 — the teacher's review
  // -------------------------------------------------------------------------

  async review(id: string, body: ReviewRecitationDto, caller: AuthPrincipal, ctx: RequestContext): Promise<RecitationDto> {
    const db = this.prisma.db;
    const current = await db.lessonRecitation.findFirst({
      where: { id, class: visibleClassesWhere(caller) },
      select: { id: true, status: true, classId: true, studentUserId: true, syllabusItemId: true, syllabusItem: { select: { title: true } } },
    });
    if (!current) throw recitationError.notFound();
    const plan = planReview({ action: body.action, rating: body.rating ?? null, comment: body.comment ?? null });
    if (!plan.ok) throw recitationError.reviewInvalid(plan.problem);
    if (current.status !== 'submitted') throw recitationError.notPending(current.status);

    let batch: NotificationBatch = EMPTY_BATCH;
    const updated = await db.$transaction(async (tx) => {
      const written = await tx.lessonRecitation.updateMany({
        where: { id, status: 'submitted' },
        data: { status: plan.status, rating: plan.rating, comment: plan.comment, reviewedBy: caller.id, reviewedAt: new Date() },
      });
      if (written.count === 0) {
        const now = await tx.lessonRecitation.findUniqueOrThrow({ where: { id }, select: { status: true } });
        throw recitationError.notPending(now.status);
      }
      await this.audit.record(
        {
          action: plan.status === 'reviewed' ? RECITATION_AUDIT_ACTIONS.reviewed : RECITATION_AUDIT_ACTIONS.returned,
          actorUserId: caller.id,
          entityType: RECITATIONS_ENTITY_TYPE,
          entityId: id,
          // Never the comment: the rating word and whether a comment was written.
          metadata: { itemId: current.syllabusItemId, classId: current.classId, studentId: current.studentUserId, rating: plan.rating, commented: plan.comment !== null },
          ...ctx,
        },
        tx,
      );
      batch = await this.notifications.notifyStudents(tx, plan.status === 'reviewed' ? 'recitation.reviewed' : 'recitation.returned', [
        { studentId: current.studentUserId, params: { recitationId: id, classId: current.classId, lessonTitle: text(current.syllabusItem.title) } },
      ]);
      return tx.lessonRecitation.findUniqueOrThrow({ where: { id }, select: RECITATION_SELECT });
    });
    this.notifications.dispatch(batch);
    return toDto(updated);
  }

  // -------------------------------------------------------------------------
  // API-376 — playing a recording
  // -------------------------------------------------------------------------

  /** The head of a recording the caller may play, or 404. */
  async audioHead(id: string, caller: AuthPrincipal): Promise<RecitationAudioHead> {
    const readers: Prisma.LessonRecitationWhereInput[] = [{ studentUserId: caller.id }, { class: visibleClassesWhere(caller) }];
    if (seesChildren(caller.roles)) readers.push({ student: { deletedAt: null, guardians: { some: { guardianUserId: caller.id } } } });
    const row = await this.prisma.db.lessonRecitation.findFirst({ where: { id, OR: readers }, select: { id: true, contentType: true, bytes: true } });
    if (!row) throw recitationError.notFound();
    return { ...row, etag: `"${row.id}"` };
  }

  /** The bytes of a range of a recording (a seek reads only its part). Call after audioHead(). */
  async audioBytes(id: string, range: ByteRange | null, size: number): Promise<Buffer> {
    const start = range?.start ?? 0;
    const length = (range?.end ?? size - 1) - start + 1;
    const rows = await this.prisma.db.$queryRaw<{ part: Uint8Array }[]>`
      SELECT substring(data FROM ${start + 1}::int FOR ${length}::int) AS part FROM lesson_recitations WHERE id = ${id}::uuid`;
    if (rows.length === 0) throw recitationError.notFound();
    const part = rows[0]!.part;
    return Buffer.isBuffer(part) ? part : Buffer.from(part.buffer, part.byteOffset, part.byteLength);
  }

  // ------------------------------------------------------------- internals

  /**
   * The MOD-20 learner rule (API-231): the lesson published (404
   * lesson_not_found), the caller's own enrollment in an open class of its
   * course (403 not_enrolled), its level open for that class (403
   * level_not_open).
   */
  private async learnerAccess(db: Db, itemId: string, callerId: string) {
    const item = await db.courseSyllabusItem.findUnique({
      where: { id: itemId },
      select: { id: true, courseId: true, sectionId: true, title: true, isPublished: true, acceptsRecitation: true },
    });
    if (!item || !item.isPublished) throw learningError.lessonNotFound(itemId);
    const rows = await db.enrollment.findMany({ where: { studentUserId: callerId, class: { AND: [{ courseId: item.courseId }, OPEN_CLASS] } }, select: ACCESS_SELECT });
    const access = learningAccessOf(rows);
    if (!access.allowed) throw learningError.notEnrolled(item.courseId, access.reason);
    const enrollment = access.enrollment;
    if (item.sectionId !== null) {
      const section = await db.courseSection.findUnique({ where: { id: item.sectionId }, select: { courseId: true, releaseAfterDays: true } });
      if (section && section.courseId === item.courseId) {
        const academy = await db.academy.findFirst({ select: { timezone: true } });
        const level = levelStateOf(section, dateOnly(enrollment.class.startsOn), calendarDateIn(academy?.timezone ?? FALLBACK_TIME_ZONE));
        if (!level.isOpen && level.opensOn !== null) throw learningError.levelNotOpen(item.id, level.opensOn);
      }
    }
    return { item, enrollment };
  }
}

