// TSK-098 (roadmap §4x, D-R226..D-R230, D-R237) — the office's diplomas and their batches: a diploma is a list of
// published courses in order with one price; a batch of a diploma owns one hidden class per course, each with its
// teacher. API-384..API-395. Lock order: the diploma row, then the batch row, then the classes in id order.
import { Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { authError } from '../auth/auth.errors.js';
import type { AuthPrincipal, RequestContext } from '../auth/principal.js';
import { reserveNumbers } from '../finance/numbering.js';
import { Prisma } from '../generated/prisma/client.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import type { NotificationBatch } from '../notifications/notifications.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { text } from '../school/school.read.js';
import { assertEligibleTeacher, lockClasses, stopClasses } from '../school/school.sync.js';
import { calendarDateToDate } from '../users/users.validation.js';
import { DiplomaProgressService } from './diploma-progress.service.js';
import { DIPLOMA_AUDIT_ACTIONS, DIPLOMA_ENTITY_TYPES } from './diplomas.audit.js';
import type {
  BatchDto,
  BatchStatusActionDto,
  CreateBatchDto,
  CreateDiplomaDto,
  DiplomaDetailDto,
  DiplomaDto,
  DiplomaListDto,
  DiplomaStatusActionDto,
  ListDiplomasQueryDto,
  ReplaceBatchTeachersDto,
  ReplaceDiplomaCoursesDto,
  UpdateBatchDto,
  UpdateDiplomaDto,
} from './diplomas.dto.js';
import { diplomaError } from './diplomas.errors.js';
import {
  allowedBatchActions,
  allowedDiplomaActions,
  batchTransition,
  DIPLOMA_BATCH_CODE_SEQUENCE_KEY,
  DIPLOMA_CLASS_CAPACITY,
  DIPLOMA_CODE_SEQUENCE_KEY,
  DIPLOMA_CODE_SEQUENCE_PERIOD,
  diplomaTransition,
  duplicatesOf,
  MANAGE_BATCHES_PERMISSION,
  MANAGE_DIPLOMAS_PERMISSION,
  SET_PRICE_PERMISSION,
} from './diplomas.policy.js';
import type { BatchStatus, DiplomaStatus } from './diplomas.policy.js';
import { BATCH_SELECT, batchCounts, DIPLOMA_SELECT, feePlanRefs, toBatchDto, toDiplomaDto } from './diplomas.read.js';
import type { Db } from './diplomas.read.js';

type Tx = Prisma.TransactionClient;

/** A batch writes one class per course: more than Prisma's default 5 s on a long diploma. */
const BATCH_TX = { maxWait: 10_000, timeout: 30_000 } as const;

function formatCode(prefix: string, value: number): string {
  return `${prefix}-${String(value).padStart(5, '0')}`;
}

/**
 * D-R239 — the batch classes somebody studied in: an enrollment of any state, a lesson, an assignment, an exam, a
 * certificate, a fee plan or a recitation. Such a class keeps its course in the diploma; any other class holds at most
 * its teacher and weekly slots and is deleted with the course.
 */
export async function usedClassIds(tx: Tx, classIds: readonly string[]): Promise<Set<string>> {
  if (classIds.length === 0) return new Set();
  const where = { classId: { in: [...classIds] } };
  const found = await Promise.all([
    tx.enrollment.findMany({ where, select: { classId: true }, distinct: ['classId'] }),
    tx.lesson.findMany({ where, select: { classId: true }, distinct: ['classId'] }),
    tx.assignment.findMany({ where, select: { classId: true }, distinct: ['classId'] }),
    tx.exam.findMany({ where, select: { classId: true }, distinct: ['classId'] }),
    tx.certificate.findMany({ where, select: { classId: true }, distinct: ['classId'] }),
    tx.feePlan.findMany({ where, select: { classId: true }, distinct: ['classId'] }),
    tx.lessonRecitation.findMany({ where, select: { classId: true }, distinct: ['classId'] }),
  ]);
  return new Set(found.flat().map((row) => row.classId).filter((classId): classId is string => classId !== null));
}

/** The next free `<batch code>-<n>` (a class code is unique and a removed course may have freed a lower number). */
async function freeClassCode(tx: Tx, batchCode: string): Promise<string> {
  const taken = await tx.class.findMany({ where: { code: { startsWith: `${batchCode}-` } }, select: { code: true } });
  const numbers = taken.map((row) => Number(row.code.slice(batchCode.length + 1))).filter((value) => Number.isInteger(value));
  return `${batchCode}-${(numbers.length > 0 ? Math.max(...numbers) : 0) + 1}`;
}

@Injectable()
export class DiplomasService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly progress: DiplomaProgressService,
    private readonly notifications: NotificationsService,
  ) {}

  // -------------------------------------------------------------------------
  // Diplomas
  // -------------------------------------------------------------------------

  /** API-384 — `courses.manage` sees every diploma; a reader the published ones only. */
  async list(query: ListDiplomasQueryDto, caller: AuthPrincipal): Promise<DiplomaListDto> {
    const manages = caller.permissions.includes(MANAGE_DIPLOMAS_PERMISSION);
    const where: Prisma.DiplomaWhereInput = manages ? (query.status ? { status: query.status } : {}) : { status: 'published' };
    const rows = await this.prisma.db.diploma.findMany({ where, orderBy: { id: 'desc' }, select: DIPLOMA_SELECT });
    const plans = await feePlanRefs(this.prisma.db, rows.map((row) => row.enrollmentFeePlanId));
    return { items: rows.map((row) => toDiplomaDto(row, row.enrollmentFeePlanId ? (plans.get(row.enrollmentFeePlanId) ?? null) : null)) };
  }

  /** API-386 — a reader sees a published diploma and its open/running batches; the office everything. */
  async get(id: string, caller: AuthPrincipal): Promise<DiplomaDetailDto> {
    return this.detail(this.prisma.db, id, caller);
  }

  /** API-385. */
  async create(input: CreateDiplomaDto, caller: AuthPrincipal, ctx: RequestContext): Promise<DiplomaDetailDto> {
    const id = await this.prisma.db.$transaction(async (tx) => {
      const code = formatCode('DIP', await reserveNumbers(tx, DIPLOMA_CODE_SEQUENCE_KEY, DIPLOMA_CODE_SEQUENCE_PERIOD, 1));
      const row = await tx.diploma.create({
        data: {
          code,
          name: input.name as unknown as Prisma.InputJsonValue,
          ...(input.description ? { description: input.description as unknown as Prisma.InputJsonValue } : {}),
          coverImageUrl: input.coverImageUrl ?? null,
          sequential: input.sequential ?? false,
          createdById: caller.id,
        },
        select: { id: true },
      });
      await this.record(tx, DIPLOMA_AUDIT_ACTIONS.created, DIPLOMA_ENTITY_TYPES.diploma, row.id, { code, sequential: input.sequential ?? false }, caller, ctx);
      return row.id;
    });
    return this.detail(this.prisma.db, id, caller);
  }

  /** API-387 — the smallest change; the price needs `fee_plans.manage` too. */
  async update(id: string, input: UpdateDiplomaDto, caller: AuthPrincipal, ctx: RequestContext): Promise<DiplomaDetailDto> {
    const fields = Object.entries(input)
      .filter(([, value]) => value !== undefined)
      .map(([key]) => key);
    if (fields.length === 0) throw diplomaError.nothingToUpdate();
    if (input.enrollmentFeePlanId !== undefined && !caller.permissions.includes(SET_PRICE_PERMISSION)) throw authError.permissionDenied([SET_PRICE_PERMISSION]);
    await this.prisma.db.$transaction(async (tx) => {
      const current = await this.lockDiploma(tx, id);
      const data: Prisma.DiplomaUpdateInput = {};
      const changed: string[] = [];
      if (input.name !== undefined && JSON.stringify(text(current.name)) !== JSON.stringify(input.name)) {
        data.name = input.name as unknown as Prisma.InputJsonValue;
        changed.push('name');
      }
      if (input.description !== undefined && JSON.stringify(current.description) !== JSON.stringify(input.description)) {
        data.description = input.description === null ? Prisma.DbNull : (input.description as unknown as Prisma.InputJsonValue);
        changed.push('description');
      }
      if (input.coverImageUrl !== undefined && current.coverImageUrl !== input.coverImageUrl) {
        data.coverImageUrl = input.coverImageUrl;
        changed.push('coverImageUrl');
      }
      if (input.sequential !== undefined && current.sequential !== input.sequential) {
        data.sequential = input.sequential;
        changed.push('sequential');
      }
      if (input.enrollmentFeePlanId !== undefined && current.enrollmentFeePlanId !== input.enrollmentFeePlanId) {
        if (input.enrollmentFeePlanId !== null) {
          const plan = await tx.feePlan.findUnique({ where: { id: input.enrollmentFeePlanId }, select: { isActive: true } });
          if (!plan) throw diplomaError.feePlanNotFound(input.enrollmentFeePlanId);
          if (!plan.isActive) throw diplomaError.feePlanInactive(input.enrollmentFeePlanId);
          data.enrollmentFeePlan = { connect: { id: input.enrollmentFeePlanId } };
        } else {
          data.enrollmentFeePlan = { disconnect: true };
        }
        changed.push('enrollmentFeePlanId');
      }
      if (changed.length === 0) return;
      await tx.diploma.update({ where: { id }, data, select: { id: true } });
      await this.record(tx, DIPLOMA_AUDIT_ACTIONS.updated, DIPLOMA_ENTITY_TYPES.diploma, id, { fields: changed }, caller, ctx);
    });
    return this.detail(this.prisma.db, id, caller);
  }

  /**
   * API-388 — the whole ordered list of published courses. D-R237 as refined by D-R239: a course leaves the diploma
   * unless one of its batch classes was studied (`usedClassIds()`) — its unused batch classes go with it; an added
   * course gets a class in every batch still going (planned, open, running — the batch's state and dates), and while a
   * batch is open or running it needs a published lesson, as opening one does. The active students of the open and
   * running batches then move on (`advance()`: the new course's class when it is due, the certificate when nothing is
   * left). Lock order: the diploma row, the batch rows, the classes, the diploma enrollment rows.
   */
  async replaceCourses(id: string, input: ReplaceDiplomaCoursesDto, caller: AuthPrincipal, ctx: RequestContext): Promise<DiplomaDetailDto> {
    const duplicates = duplicatesOf(input.courseIds);
    if (duplicates.length > 0) throw diplomaError.coursesInvalid(duplicates);
    const notices: NotificationBatch[] = [];
    await this.prisma.db.$transaction(async (tx) => {
      const current = await this.lockDiploma(tx, id);
      const before = current.courses.map((link) => link.courseId);
      const removed = before.filter((courseId) => !input.courseIds.includes(courseId));
      const added = input.courseIds.filter((courseId) => !before.includes(courseId));
      if (removed.length === 0 && added.length === 0 && before.every((courseId, at) => input.courseIds[at] === courseId)) return;
      if (input.courseIds.length === 0 && current.status === 'published') throw diplomaError.diplomaWithoutCourses();
      const live = await this.lockLiveBatches(tx, id);
      let addedCourses: { id: string; code: string; name: Prisma.JsonValue }[] = [];
      if (added.length > 0) {
        const courses = await tx.course.findMany({ where: { id: { in: added } }, select: { id: true, status: true, code: true, name: true } });
        const found = new Set(courses.map((course) => course.id));
        const missing = added.filter((courseId) => !found.has(courseId));
        if (missing.length > 0) throw diplomaError.courseNotFound(missing);
        const unpublished = courses.filter((course) => course.status !== 'published').map((course) => course.id);
        if (unpublished.length > 0) throw diplomaError.courseNotPublished(unpublished);
        // A school subject's hidden course is not a catalog course.
        const school = await tx.sectionSubject.findMany({ where: { courseId: { in: added } }, select: { courseId: true } });
        if (school.length > 0) throw diplomaError.courseNotFound(school.map((row) => row.courseId));
        // A batch that takes or teaches students studies every course at once: the added one needs a lesson too.
        if (live.some((batch) => batch.status === 'open' || batch.status === 'running')) {
          const withLessons = await tx.courseSyllabusItem.groupBy({ by: ['courseId'], where: { courseId: { in: added }, isPublished: true }, _count: { _all: true } });
          const ready = new Set(withLessons.map((row) => row.courseId));
          const bare = added.filter((courseId) => !ready.has(courseId));
          if (bare.length > 0) throw diplomaError.courseWithoutLessons(bare);
        }
        addedCourses = courses;
      }
      let removedClasses = 0;
      if (removed.length > 0) {
        const links = await tx.diplomaBatchClass.findMany({ where: { diplomaId: id, courseId: { in: removed } }, select: { courseId: true, classId: true } });
        const classIds = links.map((link) => link.classId);
        await lockClasses(tx, classIds);
        const used = await usedClassIds(tx, classIds);
        if (used.size > 0) throw diplomaError.courseInUse([...new Set(links.filter((link) => used.has(link.classId)).map((link) => link.courseId))]);
        if (classIds.length > 0) {
          await tx.diplomaBatchClass.deleteMany({ where: { classId: { in: classIds } } });
          // An unused class holds at most its teacher and weekly slots (Cascade).
          await tx.class.deleteMany({ where: { id: { in: classIds } } });
          removedClasses = classIds.length;
        }
        await tx.diplomaCourse.deleteMany({ where: { diplomaId: id, courseId: { in: removed } } });
      }
      // Positions are a deferred unique (ADR-046): the rows may share a place until the commit.
      for (const [at, courseId] of input.courseIds.entries()) {
        if (added.includes(courseId)) await tx.diplomaCourse.create({ data: { diplomaId: id, courseId, position: at + 1 } });
        else await tx.diplomaCourse.update({ where: { diplomaId_courseId: { diplomaId: id, courseId } }, data: { position: at + 1 } });
      }
      let addedClasses = 0;
      if (addedCourses.length > 0 && live.length > 0) {
        const diplomaName = text(current.name, current.code);
        for (const batch of live) {
          for (const course of addedCourses) {
            const courseName = text(course.name, course.code);
            const klass = await tx.class.create({
              data: {
                courseId: course.id,
                code: await freeClassCode(tx, batch.code),
                name: { ar: `${courseName.ar} — ${diplomaName.ar} — ${batch.name}` },
                capacity: batch.capacity ?? DIPLOMA_CLASS_CAPACITY,
                status: batch.status,
                startsOn: batch.startsOn,
                selfEnrollment: false,
                createdById: caller.id,
              },
              select: { id: true },
            });
            await tx.diplomaBatchClass.create({ data: { batchId: batch.id, diplomaId: id, courseId: course.id, classId: klass.id } });
            addedClasses += 1;
          }
        }
      }
      await tx.diploma.update({ where: { id }, data: { updatedAt: new Date() }, select: { id: true } });
      await this.record(
        tx,
        DIPLOMA_AUDIT_ACTIONS.coursesChanged,
        DIPLOMA_ENTITY_TYPES.diploma,
        id,
        { added, removed, courseIds: input.courseIds, ...(removedClasses > 0 ? { removedClasses } : {}), ...(addedClasses > 0 ? { addedClasses } : {}) },
        caller,
        ctx,
      );
      // The students of the batches that teach move on to what the new list makes due (the record above comes first).
      const teaching = live.filter((batch) => batch.status === 'open' || batch.status === 'running').map((batch) => batch.id);
      if (teaching.length > 0) {
        const active = await tx.diplomaEnrollment.findMany({ where: { batchId: { in: teaching }, status: 'active' }, orderBy: { id: 'asc' }, select: { id: true } });
        for (const enrollment of active) {
          await tx.$queryRaw`SELECT id FROM diploma_enrollments WHERE id = ${enrollment.id}::uuid FOR NO KEY UPDATE`;
          notices.push(...(await this.progress.advance(tx, enrollment.id, caller.id)));
        }
      }
    }, BATCH_TX);
    for (const batch of notices) this.notifications.dispatch(batch);
    return this.detail(this.prisma.db, id, caller);
  }

  /** API-389 — publish (with courses), unpublish, archive, restore. */
  async changeStatus(id: string, input: DiplomaStatusActionDto, caller: AuthPrincipal, ctx: RequestContext): Promise<DiplomaDetailDto> {
    await this.prisma.db.$transaction(async (tx) => {
      const current = await this.lockDiploma(tx, id);
      const from = current.status as DiplomaStatus;
      const to = diplomaTransition(from, input.action);
      if (!to) throw diplomaError.invalidTransition(from, input.action, allowedDiplomaActions(from));
      if (input.action === 'publish' && current.courses.length === 0) throw diplomaError.diplomaWithoutCourses();
      await tx.diploma.update({ where: { id }, data: { status: to }, select: { id: true } });
      await this.record(tx, DIPLOMA_AUDIT_ACTIONS.statusChanged, DIPLOMA_ENTITY_TYPES.diploma, id, { action: input.action, from, to }, caller, ctx);
    });
    return this.detail(this.prisma.db, id, caller);
  }

  /** API-390 — a draft without batches; anything else is archived. */
  async remove(id: string, caller: AuthPrincipal, ctx: RequestContext): Promise<void> {
    await this.prisma.db.$transaction(async (tx) => {
      const current = await this.lockDiploma(tx, id);
      if (current.status !== 'draft') throw diplomaError.diplomaNotDeletable(current.status);
      const batchCount = await tx.diplomaBatch.count({ where: { diplomaId: id } });
      if (batchCount > 0) throw diplomaError.diplomaHasBatches(batchCount);
      await tx.diploma.delete({ where: { id } });
      await this.record(tx, DIPLOMA_AUDIT_ACTIONS.deleted, DIPLOMA_ENTITY_TYPES.diploma, id, { code: current.code }, caller, ctx);
    });
  }

  // -------------------------------------------------------------------------
  // Batches (D-R230)
  // -------------------------------------------------------------------------

  /** API-391 — a batch of a published diploma: one planned class per course, each with its teacher. */
  async createBatch(diplomaId: string, input: CreateBatchDto, caller: AuthPrincipal, ctx: RequestContext): Promise<BatchDto> {
    const batchId = await this.prisma.db.$transaction(async (tx) => {
      const diploma = await this.lockDiploma(tx, diplomaId);
      if (diploma.status !== 'published') throw diplomaError.diplomaNotPublished(diploma.status);
      if (diploma.courses.length === 0) throw diplomaError.diplomaWithoutCourses();
      const teachers = await this.checkTeachers(
        tx,
        diploma.courses.map((link) => link.courseId),
        input.teachers ?? [],
      );
      const code = formatCode('DB', await reserveNumbers(tx, DIPLOMA_BATCH_CODE_SEQUENCE_KEY, DIPLOMA_CODE_SEQUENCE_PERIOD, 1));
      const startsOn = calendarDateToDate(input.startsOn);
      const batch = await tx.diplomaBatch.create({
        data: { diplomaId, code, name: input.name, startsOn, capacity: input.capacity ?? null, createdById: caller.id },
        select: { id: true },
      });
      const diplomaName = text(diploma.name, diploma.code);
      for (const link of diploma.courses) {
        const courseName = text(link.course.name, link.course.code);
        const klass = await tx.class.create({
          data: {
            courseId: link.courseId,
            code: `${code}-${link.position}`,
            name: { ar: `${courseName.ar} — ${diplomaName.ar} — ${input.name}` },
            capacity: input.capacity ?? DIPLOMA_CLASS_CAPACITY,
            status: 'planned',
            startsOn,
            selfEnrollment: false,
            createdById: caller.id,
          },
          select: { id: true },
        });
        const teacherUserId = teachers.get(link.courseId) ?? null;
        if (teacherUserId) await tx.classTeacher.create({ data: { classId: klass.id, teacherUserId, role: 'lead', assignedById: caller.id } });
        await tx.diplomaBatchClass.create({ data: { batchId: batch.id, diplomaId, courseId: link.courseId, classId: klass.id } });
      }
      await this.record(
        tx,
        DIPLOMA_AUDIT_ACTIONS.batchCreated,
        DIPLOMA_ENTITY_TYPES.batch,
        batch.id,
        { diplomaId, code, classes: diploma.courses.length, teachers: teachers.size },
        caller,
        ctx,
      );
      return batch.id;
    }, BATCH_TX);
    return this.batchDto(this.prisma.db, batchId);
  }

  /** API-395. */
  async getBatch(batchId: string, caller: AuthPrincipal): Promise<BatchDto> {
    const found = await this.prisma.db.diplomaBatch.findUnique({ where: { id: batchId }, select: { status: true } });
    if (!found || (!caller.permissions.includes(MANAGE_BATCHES_PERMISSION) && !['open', 'running'].includes(found.status))) throw diplomaError.batchNotFound(batchId);
    return this.batchDto(this.prisma.db, batchId);
  }

  /** API-392 — name, start day, seats. */
  async updateBatch(batchId: string, input: UpdateBatchDto, caller: AuthPrincipal, ctx: RequestContext): Promise<BatchDto> {
    const fields = Object.entries(input)
      .filter(([, value]) => value !== undefined)
      .map(([key]) => key);
    if (fields.length === 0) throw diplomaError.nothingToUpdate();
    await this.prisma.db.$transaction(async (tx) => {
      const batch = await this.lockBatch(tx, batchId);
      const data: Prisma.DiplomaBatchUpdateInput = {};
      const changed: string[] = [];
      if (input.name !== undefined && input.name !== batch.name) {
        data.name = input.name;
        changed.push('name');
      }
      if (input.startsOn !== undefined && input.startsOn !== batch.startsOn.toISOString().slice(0, 10)) {
        data.startsOn = calendarDateToDate(input.startsOn);
        changed.push('startsOn');
      }
      if (input.capacity !== undefined && input.capacity !== batch.capacity) {
        data.capacity = input.capacity;
        changed.push('capacity');
      }
      if (changed.length === 0) return;
      await tx.diplomaBatch.update({ where: { id: batchId }, data, select: { id: true } });
      const classIds = batch.classes.map((link) => link.classId);
      const classData: Prisma.ClassUpdateManyMutationInput = {};
      if (data.startsOn) classData.startsOn = data.startsOn as Date;
      if (input.capacity !== undefined) classData.capacity = input.capacity ?? DIPLOMA_CLASS_CAPACITY;
      if (Object.keys(classData).length > 0) await tx.class.updateMany({ where: { id: { in: classIds } }, data: classData });
      await this.record(tx, DIPLOMA_AUDIT_ACTIONS.batchUpdated, DIPLOMA_ENTITY_TYPES.batch, batchId, { fields: changed }, caller, ctx);
    });
    return this.batchDto(this.prisma.db, batchId);
  }

  /**
   * API-393 — open (every course has a published lesson — D-R237), start, complete (the classes complete as MOD-05
   * does it), cancel (only an empty batch).
   */
  async changeBatchStatus(batchId: string, input: BatchStatusActionDto, caller: AuthPrincipal, ctx: RequestContext): Promise<BatchDto> {
    await this.prisma.db.$transaction(async (tx) => {
      const batch = await this.lockBatch(tx, batchId);
      const from = batch.status as BatchStatus;
      const to = batchTransition(from, input.action);
      if (!to) throw diplomaError.invalidTransition(from, input.action, allowedBatchActions(from));
      const classIds = batch.classes.map((link) => link.classId);
      if (input.action === 'open' || input.action === 'start') {
        const diploma = await tx.diploma.findUniqueOrThrow({ where: { id: batch.diplomaId }, select: { status: true } });
        if (diploma.status !== 'published') throw diplomaError.diplomaNotPublished(diploma.status);
        const courseIds = batch.classes.map((link) => link.courseId);
        const withLessons = await tx.courseSyllabusItem.groupBy({ by: ['courseId'], where: { courseId: { in: courseIds }, isPublished: true }, _count: { _all: true } });
        const ready = new Set(withLessons.map((row) => row.courseId));
        const bare = courseIds.filter((courseId) => !ready.has(courseId));
        if (bare.length > 0) throw diplomaError.courseWithoutLessons(bare);
      }
      if (input.action === 'cancel') {
        const students = await tx.diplomaEnrollment.count({ where: { batchId, status: { in: ['pending', 'active', 'completed'] } } });
        if (students > 0) throw diplomaError.batchHasStudents(students);
      }
      await lockClasses(tx, classIds);
      await tx.diplomaBatch.update({ where: { id: batchId }, data: { status: to }, select: { id: true } });
      if (input.action === 'complete') await stopClasses(tx, classIds);
      else await tx.class.updateMany({ where: { id: { in: classIds } }, data: { status: to } });
      await this.record(tx, DIPLOMA_AUDIT_ACTIONS.batchStatusChanged, DIPLOMA_ENTITY_TYPES.batch, batchId, { action: input.action, from, to }, caller, ctx);
    });
    return this.batchDto(this.prisma.db, batchId);
  }

  /** API-394 — one teacher per course (D-R230); the list names the courses it changes. */
  async replaceTeachers(batchId: string, input: ReplaceBatchTeachersDto, caller: AuthPrincipal, ctx: RequestContext): Promise<BatchDto> {
    await this.prisma.db.$transaction(async (tx) => {
      const batch = await this.lockBatch(tx, batchId);
      const wanted = await this.checkTeachers(
        tx,
        batch.classes.map((link) => link.courseId),
        input.teachers,
        true,
      );
      const classOf = new Map(batch.classes.map((link) => [link.courseId, link.classId]));
      await lockClasses(
        tx,
        input.teachers.map((entry) => classOf.get(entry.courseId)!),
      );
      const changed: string[] = [];
      for (const entry of input.teachers) {
        const classId = classOf.get(entry.courseId)!;
        const lead = await tx.classTeacher.findFirst({ where: { classId, role: 'lead' }, select: { teacherUserId: true } });
        const next = wanted.get(entry.courseId) ?? null;
        if ((lead?.teacherUserId ?? null) === next) continue;
        await tx.classTeacher.deleteMany({ where: { classId, role: 'lead' } });
        if (next) {
          await tx.classTeacher.deleteMany({ where: { classId, teacherUserId: next } });
          await tx.classTeacher.create({ data: { classId, teacherUserId: next, role: 'lead', assignedById: caller.id } });
        }
        changed.push(entry.courseId);
      }
      if (changed.length === 0) return;
      await this.record(tx, DIPLOMA_AUDIT_ACTIONS.batchTeachersChanged, DIPLOMA_ENTITY_TYPES.batch, batchId, { courseIds: changed }, caller, ctx);
    });
    return this.batchDto(this.prisma.db, batchId);
  }

  // -------------------------------------------------------------------------

  /** The teachers of a batch by course: courses of the diploma, each once, each teacher eligible. */
  private async checkTeachers(
    tx: Tx,
    courseIds: readonly string[],
    entries: ReadonlyArray<{ courseId: string; teacherUserId: string | null }>,
    keepNulls = false,
  ): Promise<Map<string, string | null>> {
    const named = entries.map((entry) => entry.courseId);
    const outside = named.filter((courseId) => !courseIds.includes(courseId));
    const twice = duplicatesOf(named);
    if (outside.length > 0 || twice.length > 0) throw diplomaError.teachersInvalid([...new Set([...outside, ...twice])]);
    const out = new Map<string, string | null>();
    for (const entry of entries) {
      if (entry.teacherUserId) await assertEligibleTeacher(tx, entry.teacherUserId);
      if (entry.teacherUserId || keepNulls) out.set(entry.courseId, entry.teacherUserId);
    }
    return out;
  }

  private async lockDiploma(tx: Tx, id: string) {
    const locked = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM diplomas WHERE id = ${id}::uuid FOR NO KEY UPDATE`;
    if (locked.length === 0) throw diplomaError.diplomaNotFound(id);
    return tx.diploma.findUniqueOrThrow({
      where: { id },
      select: {
        id: true,
        code: true,
        name: true,
        description: true,
        coverImageUrl: true,
        sequential: true,
        status: true,
        enrollmentFeePlanId: true,
        courses: { orderBy: { position: 'asc' }, select: { courseId: true, position: true, course: { select: { code: true, name: true } } } },
      },
    });
  }

  /** The batches still going (planned, open, running), locked in id order after their diploma's row. */
  private async lockLiveBatches(tx: Tx, diplomaId: string) {
    const live = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM diploma_batches WHERE diploma_id = ${diplomaId}::uuid AND status IN ('planned', 'open', 'running') ORDER BY id FOR NO KEY UPDATE`;
    if (live.length === 0) return [];
    return tx.diplomaBatch.findMany({
      where: { id: { in: live.map((row) => row.id) } },
      orderBy: { id: 'asc' },
      select: { id: true, code: true, name: true, startsOn: true, capacity: true, status: true },
    });
  }

  /** The batch row after its diploma's (the lock order of §4x). */
  private async lockBatch(tx: Tx, batchId: string) {
    const found = await tx.diplomaBatch.findUnique({ where: { id: batchId }, select: { diplomaId: true } });
    if (!found) throw diplomaError.batchNotFound(batchId);
    await tx.$queryRaw`SELECT id FROM diplomas WHERE id = ${found.diplomaId}::uuid FOR NO KEY UPDATE`;
    await tx.$queryRaw`SELECT id FROM diploma_batches WHERE id = ${batchId}::uuid FOR NO KEY UPDATE`;
    return tx.diplomaBatch.findUniqueOrThrow({
      where: { id: batchId },
      select: { id: true, diplomaId: true, name: true, startsOn: true, capacity: true, status: true, classes: { select: { courseId: true, classId: true } } },
    });
  }

  private async detail(db: Db, id: string, caller: AuthPrincipal): Promise<DiplomaDetailDto> {
    const row = await db.diploma.findUnique({ where: { id }, select: DIPLOMA_SELECT });
    if (!row || (row.status !== 'published' && !caller.permissions.includes(MANAGE_DIPLOMAS_PERMISSION))) throw diplomaError.diplomaNotFound(id);
    const plans = await feePlanRefs(db, [row.enrollmentFeePlanId]);
    const seesAll = caller.permissions.includes(MANAGE_BATCHES_PERMISSION);
    const batches = await db.diplomaBatch.findMany({
      where: { diplomaId: id, ...(seesAll ? {} : { status: { in: ['open', 'running'] } }) },
      orderBy: { id: 'desc' },
      select: BATCH_SELECT,
    });
    const counts = await batchCounts(
      db,
      batches.map((batch) => batch.id),
    );
    const base: DiplomaDto = toDiplomaDto(row, row.enrollmentFeePlanId ? (plans.get(row.enrollmentFeePlanId) ?? null) : null);
    return { ...base, batches: batches.map((batch) => toBatchDto(batch, counts.get(batch.id))) };
  }

  private async batchDto(db: Db, batchId: string): Promise<BatchDto> {
    const row = await db.diplomaBatch.findUniqueOrThrow({ where: { id: batchId }, select: BATCH_SELECT });
    const counts = await batchCounts(db, [batchId]);
    return toBatchDto(row, counts.get(batchId));
  }

  private record(tx: Tx, action: string, entityType: string, entityId: string, metadata: Record<string, unknown>, caller: AuthPrincipal, ctx: RequestContext) {
    return this.audit.record({ action, actorUserId: caller.id, entityType, entityId, metadata, ...ctx }, tx);
  }
}
