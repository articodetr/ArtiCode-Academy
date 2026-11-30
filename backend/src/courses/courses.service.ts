import { Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { authError } from '../auth/auth.errors.js';
import type { AuthPrincipal, RequestContext } from '../auth/principal.js';
import { readLocalizedText } from '../authorization/localized-text.js';
import type { LocalizedText } from '../authorization/localized-text.js';
import { decodeKeysetCursor, encodeKeysetCursor } from '../common/keyset-cursor.js';
import type { SortOrder } from '../common/keyset-cursor.js';
import { Prisma } from '../generated/prisma/client.js';
import type { CourseStatus } from '../generated/prisma/client.js';
import { COURSE_PLAN_SELECT, coursePlanFits, toCourseFeePlan } from '../catalog/course-pricing.js';
import { FEE_PLANS_MANAGE_PERMISSION } from '../finance/finance.policy.js';
import { reserveNumbers } from '../finance/numbering.js';
import { parseLessonResources, readLessonResources } from '../learning/learning.content.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { toLocalizedText } from '../roles/roles.dto.js';
import { escapeLikePattern } from '../users/users.validation.js';
import { COURSE_CODE_SEQUENCE_KEY, COURSE_CODE_SEQUENCE_PERIOD, generateCourseCode } from './course-code.js';
import { hoursToDecimalString, invalidAgeRange, isEmptyCoursePatch, planCourseUpdate } from './courses.changes.js';
import type { CoursePatch, CourseValues } from './courses.changes.js';
import { COURSES_PAGE_DEFAULT } from './courses.dto.js';
import type {
  ChangeCourseStatusDto,
  CourseDto,
  CourseListDto,
  CourseSortField,
  CreateCourseDto,
  ListCoursesQueryDto,
  MoveCourseDto,
  UpdateCourseDto,
} from './courses.dto.js';
import { coursesError } from './courses.errors.js';
import { canManageCourses, MANAGE_COURSES_PERMISSION } from './courses.policy.js';
import { allowedCourseActions, isDeletable, nextCourseStatus } from './courses.status.js';
import { assertNotSchoolCourse } from '../school/school.access.js';
import { NOT_SCHOOL_COURSE, readableCourseWhere } from '../school/school.policy.js';

export const COURSES_AUDIT_ACTIONS = {
  created: 'courses.created',
  updated: 'courses.updated',
  statusChanged: 'courses.status.changed',
  deleted: 'courses.deleted',
  // PORTAL-04-COURSE-ORDER: one step of a course's place (POST /api/courses/:id/move).
  reordered: 'courses.reordered',
} as const;

/** PORTAL-04-COURSE-ORDER: every move takes this transaction-scoped advisory lock, so two moves never interleave. */
const COURSES_ORDER_LOCK = 'articode.courses.order';

/** Audit `entity_type` of course events. */
export const COURSES_ENTITY_TYPE = 'courses';

const COURSE_SELECT = {
  id: true,
  code: true,
  name: true,
  summary: true,
  description: true,
  status: true,
  durationHours: true,
  sessionsCount: true,
  minAge: true,
  maxAge: true,
  createdAt: true,
  updatedAt: true,
  coverImageUrl: true,
  resources: true,
  sortOrder: true,
  level: { select: { id: true, code: true, name: true, isActive: true } },
  // PORTAL-04: the school subject, read in the same query.
  subject: { select: { id: true, code: true, name: true } },
  enrollmentFeePlan: { select: COURSE_PLAN_SELECT },
  _count: { select: { syllabusItems: true } },
} satisfies Prisma.CourseSelect;

type CourseRow = Prisma.CourseGetPayload<{ select: typeof COURSE_SELECT }>;

/** `currency` = the academy currency, the unit of a plan's total (D15). */
function toCourseDto(row: CourseRow, currency: string): CourseDto {
  return {
    id: row.id,
    code: row.code,
    name: readLocalizedText(row.name) ?? { ar: row.code },
    summary: readLocalizedText(row.summary),
    description: readLocalizedText(row.description),
    level: row.level
      ? { id: row.level.id, code: row.level.code, name: readLocalizedText(row.level.name) ?? { ar: row.level.code }, isActive: row.level.isActive }
      : null,
    subject: row.subject ? { id: row.subject.id, code: row.subject.code, name: readLocalizedText(row.subject.name) ?? { ar: row.subject.code } } : null,
    status: row.status,
    durationHours: row.durationHours === null ? null : Number(row.durationHours),
    sessionsCount: row.sessionsCount,
    minAge: row.minAge,
    maxAge: row.maxAge,
    syllabusCount: row._count.syllabusItems,
    sortOrder: row.sortOrder,
    coverImageUrl: row.coverImageUrl,
    resources: readLessonResources(row.resources),
    pricing: row.enrollmentFeePlan ? 'paid' : 'free',
    enrollmentFeePlan: row.enrollmentFeePlan ? toCourseFeePlan(row.enrollmentFeePlan, currency) : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function valuesOf(row: CourseRow): CourseValues {
  return {
    code: row.code,
    name: readLocalizedText(row.name) ?? { ar: row.code },
    summary: readLocalizedText(row.summary),
    description: readLocalizedText(row.description),
    levelId: row.level?.id ?? null,
    durationHours: row.durationHours === null ? null : hoursToDecimalString(row.durationHours.toString()),
    sessionsCount: row.sessionsCount,
    minAge: row.minAge,
    maxAge: row.maxAge,
    coverImageUrl: row.coverImageUrl,
    enrollmentFeePlanId: row.enrollmentFeePlan?.id ?? null,
    subjectId: row.subject?.id ?? null,
    resources: readLessonResources(row.resources),
  };
}

/** Optional localized jsonb: null is the database NULL (the CHECK refuses a JSON null). */
function optionalJson(value: LocalizedText | null): Prisma.InputJsonValue | typeof Prisma.DbNull {
  return value === null ? Prisma.DbNull : (value as Prisma.InputJsonValue);
}

function toUpdateInput(data: CoursePatch): Prisma.CourseUncheckedUpdateInput {
  const input: Prisma.CourseUncheckedUpdateInput = {};
  if (data.code !== undefined) input.code = data.code;
  if (data.name !== undefined) input.name = data.name as Prisma.InputJsonValue;
  if (data.summary !== undefined) input.summary = optionalJson(data.summary);
  if (data.description !== undefined) input.description = optionalJson(data.description);
  if (data.levelId !== undefined) input.levelId = data.levelId;
  if (data.durationHours !== undefined) input.durationHours = data.durationHours;
  if (data.sessionsCount !== undefined) input.sessionsCount = data.sessionsCount;
  if (data.minAge !== undefined) input.minAge = data.minAge;
  if (data.maxAge !== undefined) input.maxAge = data.maxAge;
  if (data.coverImageUrl !== undefined) input.coverImageUrl = data.coverImageUrl;
  if (data.enrollmentFeePlanId !== undefined) input.enrollmentFeePlanId = data.enrollmentFeePlanId;
  if (data.subjectId !== undefined) input.subjectId = data.subjectId;
  if (data.resources !== undefined) input.resources = data.resources as unknown as Prisma.InputJsonValue;
  return input;
}

/** The place carried by a `position` cursor: a positive integer, else 400 cursor_invalid. */
function positionKey(key: string | null): number {
  const value = Number(key);
  if (key === null || !/^[1-9][0-9]{0,9}$/.test(key) || !Number.isSafeInteger(value)) throw coursesError.cursorInvalid();
  return value;
}

/** A create without a code tries again once when a concurrent typed code took the generated one. */
const GENERATED_CODE_ATTEMPTS = 2;

function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}

/**
 * Concurrent requests can beat the friendly checks: a duplicate code (P2002),
 * a level deleted meanwhile (P2003 on courses.level_id) or a course deleted
 * meanwhile (P2025).
 */
function translateKnownError(
  error: unknown,
  courseId: string | null,
  code: string | null,
  levelId: string | null,
  feePlanId: string | null = null,
  subjectId: string | null = null,
): unknown {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError)) return error;
  if (error.code === 'P2002' && code !== null) return coursesError.courseCodeTaken(code);
  // A foreign key failed: the level, (MOD-19) the fee plan or (PORTAL-04) the subject deleted meanwhile.
  if (error.code === 'P2003' && feePlanId !== null && JSON.stringify(error.meta ?? {}).includes('enrollment_fee_plan')) return coursesError.feePlanNotFound(feePlanId);
  if (error.code === 'P2003' && subjectId !== null && JSON.stringify(error.meta ?? {}).includes('subject_id')) return coursesError.subjectNotFound(subjectId);
  if (error.code === 'P2003' && levelId !== null) return coursesError.levelNotFound(levelId);
  if (error.code === 'P2025' && courseId !== null) return coursesError.courseNotFound(courseId);
  return error;
}

/**
 * MOD-04-T03 — courses. `courses.read` sees published courses only (any other
 * state is 404 and a non-published status filter is 403 — D-R13);
 * `courses.manage` sees every state and writes. Archiving replaces deletion:
 * only a draft can be deleted (D-R14). Every write is one transaction with
 * exactly one audit event (`courses.*`); metadata holds the code, the status
 * transition or field names — never values.
 */
@Injectable()
export class CoursesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(query: ListCoursesQueryDto, caller: AuthPrincipal): Promise<CourseListDto> {
    const manager = canManageCourses(caller.permissions);
    if (!manager && query.status !== undefined && query.status !== 'published') {
      throw authError.permissionDenied([MANAGE_COURSES_PERMISSION]);
    }
    const sort: CourseSortField = query.sort ?? 'code';
    const order: SortOrder = query.order ?? (sort === 'createdAt' ? 'desc' : 'asc');
    // `code` and `position` carry their value in the cursor; `createdAt` sorts by the time-ordered id alone.
    const keyed = sort !== 'createdAt';
    const limit = query.limit ?? COURSES_PAGE_DEFAULT;

    // MOD-21: the hidden courses of the school subjects are reached through the school pages, never listed here.
    const filters: Prisma.CourseWhereInput[] = [NOT_SCHOOL_COURSE];
    const status: CourseStatus | undefined = manager ? query.status : 'published';
    if (status) filters.push({ status });
    if (query.levelId) filters.push({ levelId: query.levelId });
    if (query.q) {
      const pattern = escapeLikePattern(query.q);
      filters.push({
        OR: [{ code: { contains: pattern, mode: 'insensitive' } }, { id: { in: await this.courseIdsByName(pattern) } }],
      });
    }
    if (query.cursor) {
      const cursor = decodeKeysetCursor(query.cursor, sort, order, keyed, () => coursesError.cursorInvalid());
      const cmp = order === 'asc' ? 'gt' : 'lt';
      if (sort === 'code') filters.push({ code: { [cmp]: cursor.key as string } });
      else if (sort === 'position') filters.push({ sortOrder: { [cmp]: positionKey(cursor.key) } });
      else filters.push({ id: { [cmp]: cursor.id } });
    }

    const rows = await this.prisma.db.course.findMany({
      where: { AND: filters },
      orderBy: sort === 'code' ? [{ code: order }] : sort === 'position' ? [{ sortOrder: order }] : [{ id: order }],
      take: limit + 1,
      select: COURSE_SELECT,
    });
    const currency = await this.currency();
    const page = rows.slice(0, limit);
    const last = page.at(-1);
    const nextCursor =
      rows.length > limit && last
        ? encodeKeysetCursor({ sort, order, key: sort === 'code' ? last.code : sort === 'position' ? String(last.sortOrder) : null, id: last.id })
        : null;
    return { items: page.map((item) => toCourseDto(item, currency)), nextCursor };
  }

  /**
   * Ids of the courses whose Arabic or English name contains `pattern` (already
   * passed through escapeLikePattern), case-insensitively. Prisma's JSON
   * `string_contains` builds a case-sensitive LIKE with the value unescaped,
   * so `%` and `_` acted as wildcards (KI-048); a parameterised ILIKE with the
   * backslash as ESCAPE matches them literally. The caller's other filters
   * (status visibility, level, cursor) still apply to the final query.
   */
  private async courseIdsByName(pattern: string): Promise<string[]> {
    const like = `%${pattern}%`;
    const rows = await this.prisma.db.$queryRaw<{ id: string }[]>`
      SELECT id FROM courses
      WHERE name ->> 'ar' ILIKE ${like} ESCAPE '\\' OR name ->> 'en' ILIKE ${like} ESCAPE '\\'`;
    return rows.map((row) => row.id);
  }

  async get(id: string, caller: AuthPrincipal): Promise<CourseDto> {
    const manager = canManageCourses(caller.permissions);
    // MOD-21: a hidden course is another section's content — without `courses.manage` only its own teachers read it.
    const row = await this.prisma.db.course.findFirst({ where: { AND: [{ id }, manager ? {} : readableCourseWhere(caller.id)] }, select: COURSE_SELECT });
    if (!row || (row.status !== 'published' && !manager)) throw coursesError.courseNotFound(id);
    return toCourseDto(row, await this.currency());
  }

  async create(input: CreateCourseDto, caller: AuthPrincipal, ctx: RequestContext): Promise<CourseDto> {
    const minAge = input.minAge ?? null;
    const maxAge = input.maxAge ?? null;
    if (minAge !== null && maxAge !== null && maxAge < minAge) throw coursesError.ageRangeInvalid(minAge, maxAge);
    // A typed code is checked before the write; a generated one is free by construction (below).
    if (input.code !== undefined) {
      const clash = await this.prisma.db.course.findUnique({ where: { code: input.code }, select: { id: true } });
      if (clash) throw coursesError.courseCodeTaken(input.code);
    }
    if (input.levelId) await this.assertLevelExists(input.levelId);
    if (input.subjectId) await this.assertSubjectUsable(input.subjectId);
    if (input.enrollmentFeePlanId !== undefined) await this.assertPricingAllowed(input.enrollmentFeePlanId, null, caller);

    let courseId: string;
    // The stored code — typed, or generated inside the transaction — for the P2002 backstop.
    let code: string | null = input.code ?? null;
    for (let attempt = 1; ; attempt++) {
      try {
        courseId = await this.prisma.db.$transaction(async (tx) => {
          // No code in the body: the next free `CRS-NNNNN` from the shared counter, whose row
          // the upsert locks until the commit (two creates never take the same number).
          const stored =
            input.code ??
            (await generateCourseCode(
              () => reserveNumbers(tx, COURSE_CODE_SEQUENCE_KEY, COURSE_CODE_SEQUENCE_PERIOD, 1),
              async (candidate) => (await tx.course.findUnique({ where: { code: candidate }, select: { id: true } })) !== null,
            ));
          code = stored;
          const course = await tx.course.create({
            data: {
              code: stored,
              name: toLocalizedText(input.name) as Prisma.InputJsonValue,
              summary: optionalJson(input.summary ? toLocalizedText(input.summary) : null),
              description: optionalJson(input.description ? toLocalizedText(input.description) : null),
              levelId: input.levelId ?? null,
              durationHours: input.durationHours === undefined ? null : hoursToDecimalString(input.durationHours),
              sessionsCount: input.sessionsCount ?? null,
              minAge,
              maxAge,
              coverImageUrl: input.coverImageUrl ?? null,
              enrollmentFeePlanId: input.enrollmentFeePlanId ?? null,
              subjectId: input.subjectId ?? null,
              createdById: caller.id,
            },
            select: { id: true },
          });
          await this.audit.record(
            {
              action: COURSES_AUDIT_ACTIONS.created,
              actorUserId: caller.id,
              entityType: COURSES_ENTITY_TYPE,
              entityId: course.id,
              metadata: { code: stored, status: 'draft', pricing: input.enrollmentFeePlanId ? 'paid' : 'free' },
              ...ctx,
            },
            tx,
          );
          return course.id;
        });
        break;
      } catch (error) {
        // A code typed by hand at the very instant it was generated wins the unique index; the
        // counter rolled back with the transaction, and the next attempt sees that course and skips it.
        if (input.code === undefined && attempt < GENERATED_CODE_ATTEMPTS && isUniqueViolation(error)) continue;
        throw translateKnownError(error, null, code, input.levelId ?? null, input.enrollmentFeePlanId ?? null, input.subjectId ?? null);
      }
    }
    return this.getForManager(courseId);
  }

  async update(id: string, input: UpdateCourseDto, caller: AuthPrincipal, ctx: RequestContext): Promise<CourseDto> {
    if (isEmptyCoursePatch(input)) throw coursesError.nothingToUpdate();
    const row = await this.prisma.db.course.findUnique({ where: { id }, select: COURSE_SELECT });
    if (!row) throw coursesError.courseNotFound(id);
    // MOD-21: the name, price and subject of a hidden course follow its section.
    await assertNotSchoolCourse(this.prisma.db, id);

    const patch: CoursePatch = {};
    if (input.code !== undefined) patch.code = input.code;
    if (input.name !== undefined) patch.name = toLocalizedText(input.name);
    if (input.summary !== undefined) patch.summary = input.summary === null ? null : toLocalizedText(input.summary);
    if (input.description !== undefined) patch.description = input.description === null ? null : toLocalizedText(input.description);
    if (input.levelId !== undefined) patch.levelId = input.levelId;
    if (input.durationHours !== undefined) patch.durationHours = hoursToDecimalString(input.durationHours);
    if (input.sessionsCount !== undefined) patch.sessionsCount = input.sessionsCount;
    if (input.minAge !== undefined) patch.minAge = input.minAge;
    if (input.maxAge !== undefined) patch.maxAge = input.maxAge;
    if (input.coverImageUrl !== undefined) patch.coverImageUrl = input.coverImageUrl;
    if (input.enrollmentFeePlanId !== undefined) patch.enrollmentFeePlanId = input.enrollmentFeePlanId;
    if (input.subjectId !== undefined) patch.subjectId = input.subjectId;
    if (input.resources !== undefined) {
      // J-F67: the rules of a lesson's resources (https, a localized title, at most 20).
      const check = parseLessonResources(input.resources);
      if (!check.ok) throw coursesError.resourcesInvalid(check.problems);
      patch.resources = check.resources;
    }

    const current = valuesOf(row);
    const badRange = invalidAgeRange(current, patch);
    if (badRange) throw coursesError.ageRangeInvalid(badRange.minAge, badRange.maxAge);
    const plan = planCourseUpdate(current, patch);
    if (plan.fields.length === 0) return toCourseDto(row, await this.currency());

    if (plan.data.code !== undefined) {
      const clash = await this.prisma.db.course.findUnique({ where: { code: plan.data.code }, select: { id: true } });
      if (clash && clash.id !== id) throw coursesError.courseCodeTaken(plan.data.code);
    }
    if (plan.data.levelId) await this.assertLevelExists(plan.data.levelId);
    // PORTAL-04: only a subject that changes is checked — a course keeps a subject deactivated later.
    if (plan.data.subjectId) await this.assertSubjectUsable(plan.data.subjectId);
    // MOD-19 (D-R122): a price change also needs fee_plans.manage; clearing it (free again) too.
    if (plan.data.enrollmentFeePlanId !== undefined) await this.assertPricingAllowed(plan.data.enrollmentFeePlanId, id, caller);

    try {
      await this.prisma.db.$transaction(async (tx) => {
        await tx.course.update({ where: { id }, data: toUpdateInput(plan.data), select: { id: true } });
        await this.audit.record(
          {
            action: COURSES_AUDIT_ACTIONS.updated,
            actorUserId: caller.id,
            entityType: COURSES_ENTITY_TYPE,
            entityId: id,
            metadata: { code: plan.data.code ?? row.code, fields: plan.fields },
            ...ctx,
          },
          tx,
        );
      });
    } catch (error) {
      throw translateKnownError(error, id, plan.data.code ?? null, plan.data.levelId ?? null, plan.data.enrollmentFeePlanId ?? null, plan.data.subjectId ?? null);
    }
    return this.getForManager(id);
  }

  /** publish / unpublish / archive / restore (courses.status.ts); a conditional update guards against a concurrent change. */
  async changeStatus(id: string, input: ChangeCourseStatusDto, caller: AuthPrincipal, ctx: RequestContext): Promise<CourseDto> {
    const row = await this.prisma.db.course.findUnique({ where: { id }, select: { id: true, code: true, status: true } });
    if (!row) throw coursesError.courseNotFound(id);
    await assertNotSchoolCourse(this.prisma.db, id);
    const to = nextCourseStatus(input.action, row.status);
    if (to === null) throw coursesError.invalidTransition(row.status, input.action, allowedCourseActions(row.status));

    await this.prisma.db.$transaction(async (tx) => {
      const written = await tx.course.updateMany({ where: { id, status: row.status }, data: { status: to } });
      if (written.count === 0) {
        // Changed (or deleted) between the read and the write: report the state now.
        const now = await tx.course.findUnique({ where: { id }, select: { status: true } });
        if (!now) throw coursesError.courseNotFound(id);
        throw coursesError.invalidTransition(now.status, input.action, allowedCourseActions(now.status));
      }
      await this.audit.record(
        {
          action: COURSES_AUDIT_ACTIONS.statusChanged,
          actorUserId: caller.id,
          entityType: COURSES_ENTITY_TYPE,
          entityId: id,
          metadata: { code: row.code, action: input.action, from: row.status, to },
          ...ctx,
        },
        tx,
      );
    });
    return this.getForManager(id);
  }

  /**
   * Deletes a draft (its syllabus cascades); any other state is 409
   * course_not_deletable — archive it instead. A draft that still has classes
   * (published, given classes, then unpublished — MOD-05-T02 AC7) is 409
   * course_in_use: `classes.course_id` is Restrict, so the delete would fail
   * in the database. The course row is locked first (`FOR UPDATE`); a class
   * insert takes `FOR KEY SHARE` on it and waits, so the count cannot miss a
   * class committed meanwhile.
   */
  async remove(id: string, caller: AuthPrincipal, ctx: RequestContext): Promise<void> {
    await this.prisma.db.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<{ code: string; status: CourseStatus }[]>`
        SELECT code, status FROM courses WHERE id = ${id}::uuid FOR UPDATE`;
      const row = locked[0];
      if (!row) throw coursesError.courseNotFound(id);
      await assertNotSchoolCourse(tx, id);
      if (!isDeletable(row.status)) throw coursesError.courseNotDeletable(row.status);
      const classCount = await tx.class.count({ where: { courseId: id } });
      if (classCount > 0) throw coursesError.courseInUse(classCount);
      await tx.course.delete({ where: { id }, select: { id: true } });
      await this.audit.record(
        {
          action: COURSES_AUDIT_ACTIONS.deleted,
          actorUserId: caller.id,
          entityType: COURSES_ENTITY_TYPE,
          entityId: id,
          metadata: { code: row.code },
          ...ctx,
        },
        tx,
      );
    });
  }

  /**
   * PORTAL-04-COURSE-ORDER — one step of a course's place: `up` swaps it with the course just before it in the order
   * (every course, whatever its state — the catalogs show the published ones in this order), `down` with the one just
   * after it. At the top (or the bottom) there is nobody to swap with: 200 with the course, no write and no event.
   * Under the advisory lock `articode.courses.order`, so two moves never interleave; the two rows share a place until
   * the second UPDATE, which the deferred `uq_courses_sort_order` allows (checked at COMMIT). One `courses.reordered`
   * event on the moved course: its code, the direction, its place before and after, and the other course's code.
   */
  async move(id: string, input: MoveCourseDto, caller: AuthPrincipal, ctx: RequestContext): Promise<CourseDto> {
    await this.prisma.db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${COURSES_ORDER_LOCK}))`;
      const row = await tx.course.findUnique({ where: { id }, select: { id: true, code: true, sortOrder: true } });
      if (!row) throw coursesError.courseNotFound(id);
      await assertNotSchoolCourse(tx, id);
      const up = input.direction === 'up';
      const neighbour = await tx.course.findFirst({
        // MOD-21: the hidden courses hold places too; a move swaps with the next course the office sees.
        where: { AND: [{ sortOrder: up ? { lt: row.sortOrder } : { gt: row.sortOrder } }, NOT_SCHOOL_COURSE] },
        orderBy: { sortOrder: up ? 'desc' : 'asc' },
        select: { id: true, code: true, sortOrder: true },
      });
      if (!neighbour) return;
      await tx.course.update({ where: { id: row.id }, data: { sortOrder: neighbour.sortOrder }, select: { id: true } });
      await tx.course.update({ where: { id: neighbour.id }, data: { sortOrder: row.sortOrder }, select: { id: true } });
      await this.audit.record(
        {
          action: COURSES_AUDIT_ACTIONS.reordered,
          actorUserId: caller.id,
          entityType: COURSES_ENTITY_TYPE,
          entityId: row.id,
          metadata: { code: row.code, direction: input.direction, from: row.sortOrder, to: neighbour.sortOrder, swappedWith: neighbour.code },
          ...ctx,
        },
        tx,
      );
    });
    return this.getForManager(id);
  }

  private async getForManager(id: string): Promise<CourseDto> {
    const row = await this.prisma.db.course.findUnique({ where: { id }, select: COURSE_SELECT });
    if (!row) throw coursesError.courseNotFound(id);
    return toCourseDto(row, await this.currency());
  }

  /** The academy currency, the unit of a plan's total (D15); `XXX` (no currency) without the academy row. */
  private async currency(): Promise<string> {
    const academy = await this.prisma.db.academy.findFirst({ select: { currency: true } });
    return academy?.currency ?? 'XXX';
  }

  /**
   * MOD-19 (D-R122): setting or clearing the price needs `fee_plans.manage`
   * besides `courses.manage` (403 permission_denied { missing }); a plan must
   * exist (404 fee_plan_not_found), be active (422 fee_plan_inactive) and price
   * no class and no other course (422 fee_plan_mismatch). `courseId` null = a
   * course being created, which only a general plan fits.
   */
  private async assertPricingAllowed(feePlanId: string | null, courseId: string | null, caller: AuthPrincipal): Promise<void> {
    if (!caller.permissions.includes(FEE_PLANS_MANAGE_PERMISSION)) throw authError.permissionDenied([FEE_PLANS_MANAGE_PERMISSION]);
    if (feePlanId === null) return;
    const plan = await this.prisma.db.feePlan.findUnique({ where: { id: feePlanId }, select: COURSE_PLAN_SELECT });
    if (!plan) throw coursesError.feePlanNotFound(feePlanId);
    if (!plan.isActive) throw coursesError.feePlanInactive(feePlanId);
    if (!coursePlanFits(plan, courseId)) throw coursesError.feePlanMismatch(feePlanId, courseId);
  }

  private async assertLevelExists(levelId: string): Promise<void> {
    const level = await this.prisma.db.level.findUnique({ where: { id: levelId }, select: { id: true } });
    if (!level) throw coursesError.levelNotFound(levelId);
  }

  /** PORTAL-04: a course is given an existing (404 subject_not_found), active (422 subject_inactive) subject. */
  private async assertSubjectUsable(subjectId: string): Promise<void> {
    const subject = await this.prisma.db.subject.findUnique({ where: { id: subjectId }, select: { isActive: true } });
    if (!subject) throw coursesError.subjectNotFound(subjectId);
    if (!subject.isActive) throw coursesError.subjectInactive(subjectId);
  }
}
