import { Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { authError } from '../auth/auth.errors.js';
import type { AuthPrincipal, RequestContext } from '../auth/principal.js';
import { readLocalizedText } from '../authorization/localized-text.js';
import { classesError } from '../classes/classes.errors.js';
import { MANAGE_ENROLLMENTS_PERMISSION } from '../classes/classes.policy.js';
import { coursesError } from '../courses/courses.errors.js';
import { canManageCourses, MANAGE_COURSES_PERMISSION } from '../courses/courses.policy.js';
import { canReadRoster } from '../enrollments/enrollments.status.js';
import { ROSTER_STUDENT_SELECT, rosterProjectionOf, toRosterStudentDto } from '../enrollments/roster-student.js';
import { Prisma } from '../generated/prisma/client.js';
import { buildCurriculum } from '../learning/learning.curriculum.js';
import { learningError } from '../learning/learning.errors.js';
import { loadCurriculumRows } from '../learning/learning.read.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { isCorrectResponse, parseResponse } from '../questions/question-engine.js';
import { visibleQuestionsWhere } from '../questions/questions.policy.js';
import { teachesSchoolCourse } from '../school/school.access.js';
import { NOT_SCHOOL_CLASS, teachingRowWhere } from '../school/school.policy.js';
import type {
  CheckExerciseDto,
  ClassExerciseDto,
  ClassExerciseResultsDto,
  ClassExerciseStudentDto,
  ExerciseCheckResultDto,
  LessonBlockInputDto,
  LessonBlocksDto,
} from './exercises.dto.js';
import { exercisesError } from './exercises.errors.js';
import { checkBlocks, exerciseDone, lockedByAttempts, passRate, planBlocks, sameBlock } from './exercises.policy.js';
import type { BlockRequest, PlannedBlock } from './exercises.policy.js';
import { BLOCK_QUESTION_SELECT, engineQuestionOf, loadAttempts, loadBlocks, servesLearners, storedBlockOf, toAuthorBlock, toKeyDto } from './exercises.read.js';
import type { BlockRow } from './exercises.read.js';

type Tx = Prisma.TransactionClient;
type Db = Tx | PrismaService['db'];

export const EXERCISES_AUDIT_ACTIONS = {
  blocksChanged: 'courses.curriculum.blocks.changed',
} as const;

const RESULT_ENROLLMENT_STATUSES = ['active', 'completed'] as const;

function requestOf(input: LessonBlockInputDto): BlockRequest {
  return {
    id: input.id ?? null,
    kind: input.kind,
    title: input.title ? { ar: input.title.ar, ...(input.title.en ? { en: input.title.en } : {}), ...(input.title.tr ? { tr: input.title.tr } : {}) } : null,
    content: input.content ?? null,
    questionId: input.questionId ?? null,
    points: input.points ?? null,
    isRequired: input.isRequired ?? false,
    attemptsAllowed: input.attemptsAllowed ?? null,
    revealAnswer: input.revealAnswer ?? null,
  };
}

/** The written columns of a planned element (a null JSON is SQL NULL — a JSON null would break the CHECKs). */
function dataOf(block: PlannedBlock, sortOrder: number) {
  return {
    sortOrder,
    kind: block.kind,
    title: block.title === null ? Prisma.DbNull : (block.title as unknown as Prisma.InputJsonValue),
    content: block.content === null ? Prisma.DbNull : (block.content as unknown as Prisma.InputJsonValue),
    questionId: block.questionId,
    points: block.points,
    isRequired: block.isRequired,
    attemptsAllowed: block.attemptsAllowed,
    revealAnswer: block.revealAnswer,
  };
}

/**
 * TSK-089 (local, provisional — roadmap §4u) — a lesson's elements and interactive exercises for their authors
 * (API-377 read, API-378 replace, API-379 check an answer) and a class's results (API-381).
 *
 *   - The authors are the curriculum's: `courses.manage`, or the teacher of the school subject whose course this is
 *     while it is taught (the MOD-21 rule of API-227/228). A teacher of a class of the course reads (API-226's rule).
 *   - A write replaces the whole ordered list under the course row lock of every curriculum writer, then locks the
 *     lesson's elements (an attempt being written waits) and the questions it names. A NEW link needs a `ready`
 *     question of a bank the caller sees (D-R162); an exercise learners answered is not removed and keeps its question.
 *     One `courses.curriculum.blocks.changed` event per effective write; the same list writes and records nothing.
 *   - The results read the attempts of the class's active/completed students on the course's published lessons; a
 *     class is read as its roster is (API-057, API-235): `enrollments.manage` or a teacher of the class, else 404.
 */
@Injectable()
export class ExercisesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /** API-377. */
  async list(courseId: string, itemId: string, caller: AuthPrincipal): Promise<LessonBlocksDto> {
    const db = this.prisma.db;
    const course = await db.course.findUnique({ where: { id: courseId }, select: { id: true } });
    if (!course) throw coursesError.courseNotFound(courseId);
    const canManage = await this.canAuthor(db, caller, courseId);
    if (!canManage) {
      const teaches = await db.classTeacher.findFirst({ where: { teacherUserId: caller.id, class: { AND: [{ courseId }, NOT_SCHOOL_CLASS] } }, select: { classId: true } });
      if (!teaches) throw coursesError.courseNotFound(courseId);
    }
    const item = await db.courseSyllabusItem.findFirst({ where: { id: itemId, courseId }, select: { id: true } });
    if (!item) throw learningError.lessonNotFound(itemId);
    return this.read(db, itemId, canManage, caller);
  }

  /** API-378: the complete, ordered list; the same list writes and records nothing. */
  async replace(courseId: string, itemId: string, input: LessonBlockInputDto[], caller: AuthPrincipal, ctx: RequestContext): Promise<LessonBlocksDto> {
    const checked = checkBlocks(input.map(requestOf));
    if (!checked.ok) throw exercisesError.blocksInvalid(checked.problems);
    await this.assertAuthor(this.prisma.db, caller, courseId);

    return this.prisma.db.$transaction(async (tx) => {
      // The lock of every curriculum writer (API-227/228, API-361): a lesson is not deleted under this write.
      const locked = await tx.$queryRaw<{ code: string }[]>`SELECT code FROM courses WHERE id = ${courseId}::uuid FOR NO KEY UPDATE`;
      if (locked.length === 0) throw coursesError.courseNotFound(courseId);
      await this.assertAuthor(tx, caller, courseId);
      const item = await tx.courseSyllabusItem.findFirst({ where: { id: itemId, courseId }, select: { id: true } });
      if (!item) throw learningError.lessonNotFound(itemId);

      // The lesson's elements, locked: an attempt being written (its foreign key takes a key-share lock) commits first
      // and is counted below, and one written later waits for this write.
      await tx.$queryRaw`SELECT id FROM learning_item_blocks WHERE item_id = ${itemId}::uuid ORDER BY id FOR UPDATE`;
      const current = (await loadBlocks(tx, [itemId])).get(itemId) ?? [];
      const stored = current.map(storedBlockOf);

      // The named questions, locked FOR KEY SHARE in id order; an exercise without points takes its question's.
      const questionIds = [...new Set(checked.blocks.flatMap((block) => (block.questionId ? [block.questionId] : [])))].sort();
      if (questionIds.length > 0) {
        await tx.$queryRaw`SELECT id FROM questions WHERE id IN (${Prisma.join(questionIds.map((id) => Prisma.sql`${id}::uuid`))}) ORDER BY id FOR KEY SHARE`;
      }
      const questions = new Map(
        (await tx.question.findMany({ where: { id: { in: questionIds } }, select: { id: true, status: true, points: true } })).map((row) => [row.id, row]),
      );
      const blocks = checked.blocks.map((block) =>
        block.kind === 'exercise' && block.points === null && block.questionId && questions.has(block.questionId)
          ? { ...block, points: questions.get(block.questionId)!.points.toFixed(2) }
          : block,
      );

      const plan = planBlocks(stored, blocks);
      if (plan.unknownIds.length > 0 || plan.duplicateIds.length > 0) throw exercisesError.blocksInvalid([], plan.unknownIds, plan.duplicateIds);
      const answered = await this.answeredBlocks(
        tx,
        current.map((row) => row.id),
      );
      const keep = lockedByAttempts(plan, stored, answered);
      if (keep.length > 0) throw exercisesError.exerciseHasAttempts(keep);

      // A NEW link (a new exercise, or a kept one given another question) needs a ready question the caller sees.
      const storedQuestion = new Map(stored.map((block) => [block.id, block.questionId]));
      const linked = [
        ...plan.create.map((entry) => entry.block.questionId),
        ...plan.update.filter((entry) => storedQuestion.get(entry.id) !== entry.block.questionId).map((entry) => entry.block.questionId),
      ].filter((id): id is string => id !== null);
      const newIds = [...new Set(linked)];
      if (newIds.length > 0) {
        const visible = await tx.question.findMany({ where: { AND: [{ id: { in: newIds } }, visibleQuestionsWhere(caller)] }, select: { id: true, status: true } });
        const ready = new Set(visible.filter((row) => row.status === 'ready').map((row) => row.id));
        const unavailable = newIds.filter((id) => !ready.has(id));
        if (unavailable.length > 0) throw exercisesError.questionNotAvailable(unavailable);
      }

      if (plan.changed) {
        const before = new Map(stored.map((block) => [block.id, block]));
        const changedKept = plan.update.filter((entry) => {
          const previous = before.get(entry.id);
          return previous !== undefined && !sameBlock(previous, entry.block, entry.index);
        });
        if (plan.remove.length > 0) await tx.lessonBlock.deleteMany({ where: { id: { in: plan.remove }, itemId } });
        // Only the kept elements that differ are written (the order unique is deferred, so positions may swap).
        for (const entry of changedKept) await tx.lessonBlock.update({ where: { id: entry.id }, data: dataOf(entry.block, entry.index), select: { id: true } });
        for (const entry of plan.create) {
          await tx.lessonBlock.create({ data: { itemId, courseId, ...dataOf(entry.block, entry.index) }, select: { id: true } });
        }
        await this.audit.record(
          {
            action: EXERCISES_AUDIT_ACTIONS.blocksChanged,
            actorUserId: caller.id,
            entityType: 'courses',
            entityId: courseId,
            metadata: {
              code: locked[0]!.code,
              itemId,
              blocks: blocks.length,
              exercises: blocks.filter((block) => block.kind === 'exercise').length,
              added: plan.create.length,
              updated: changedKept.length,
              removed: plan.remove.length,
            },
            ...ctx,
          },
          tx,
        );
      }
      return this.read(tx, itemId, true, caller);
    });
  }

  /** API-379: grades an answer against a question the caller sees, without storing anything. */
  async check(courseId: string, input: CheckExerciseDto, caller: AuthPrincipal): Promise<ExerciseCheckResultDto> {
    const db = this.prisma.db;
    const course = await db.course.findUnique({ where: { id: courseId }, select: { id: true } });
    if (!course) throw coursesError.courseNotFound(courseId);
    await this.assertAuthor(db, caller, courseId);
    const question = await db.question.findFirst({ where: { AND: [{ id: input.questionId }, visibleQuestionsWhere(caller)] }, select: BLOCK_QUESTION_SELECT });
    if (!question) throw exercisesError.questionNotFound(input.questionId);
    const engine = engineQuestionOf(question);
    const parsed = parseResponse(engine, input.response);
    if (!parsed.ok) throw exercisesError.responseInvalid(parsed.problem);
    return { isCorrect: isCorrectResponse(engine, parsed.response), key: toKeyDto(engine) };
  }

  /** API-381: the exercises of the class's course and how its students answered them. */
  async classResults(classId: string, caller: AuthPrincipal): Promise<ClassExerciseResultsDto> {
    const db = this.prisma.db;
    const klass = await db.class.findUnique({ where: { id: classId }, select: { id: true, courseId: true } });
    const manages = caller.permissions.includes(MANAGE_ENROLLMENTS_PERMISSION);
    const teaches = (await db.classTeacher.count({ where: { classId, ...teachingRowWhere(caller.id) } })) > 0;
    if (!klass || !canReadRoster(manages, teaches)) throw classesError.classNotFound(classId);
    const courseId = klass.courseId;

    const [enrollments, curricula] = await Promise.all([
      db.enrollment.findMany({
        where: { classId, status: { in: [...RESULT_ENROLLMENT_STATUSES] } },
        orderBy: [{ id: 'asc' }],
        select: { id: true, studentUserId: true, student: { select: ROSTER_STUDENT_SELECT } },
      }),
      loadCurriculumRows(db, [courseId]),
    ]);
    const rows = curricula.get(courseId) ?? { sections: [], items: [], units: [] };
    const published = buildCurriculum(rows.sections, rows.items, { learner: true, units: rows.units }).flatMap((group) => group.items);
    const byItem = await loadBlocks(
      db,
      published.map((item) => item.id),
    );
    const exercises: { row: BlockRow; lessonTitle: ReturnType<typeof readLocalizedText> }[] = [];
    for (const item of published) {
      for (const row of byItem.get(item.id) ?? []) {
        if (row.kind === 'exercise' && servesLearners(row)) exercises.push({ row, lessonTitle: readLocalizedText(item.title) });
      }
    }
    const studentIds = [...new Set(enrollments.map((row) => row.studentUserId))];
    const attempts = await loadAttempts(
      db,
      exercises.map((entry) => entry.row.id),
      studentIds,
    );

    const exerciseRows: ClassExerciseDto[] = exercises.map(({ row, lessonTitle }) => {
      let attempted = 0;
      let correct = 0;
      let total = 0;
      for (const studentId of studentIds) {
        const list = attempts.get(`${row.id}|${studentId}`) ?? [];
        if (list.length > 0) attempted += 1;
        if (list.some((attempt) => attempt.isCorrect)) correct += 1;
        total += list.length;
      }
      return {
        blockId: row.id,
        lesson: { id: row.itemId, title: lessonTitle ?? { ar: '—' } },
        title: readLocalizedText(row.title),
        questionType: row.question!.type,
        prompt: readLocalizedText(row.question!.prompt) ?? { ar: '' },
        points: Number(row.points),
        isRequired: row.isRequired,
        attempted,
        correct,
        passRate: passRate(correct, attempted),
        attempts: total,
      };
    });

    const view = rosterProjectionOf(caller);
    const maxPoints = exercises.reduce((sum, entry) => sum.plus(entry.row.points ?? 0), new Prisma.Decimal(0));
    const students: ClassExerciseStudentDto[] = enrollments.map((enrollment) => {
      let answered = 0;
      let correct = 0;
      let points = new Prisma.Decimal(0);
      let pendingRequired = 0;
      for (const { row } of exercises) {
        const list = attempts.get(`${row.id}|${enrollment.studentUserId}`) ?? [];
        if (list.length > 0) answered += 1;
        if (list.some((attempt) => attempt.isCorrect)) {
          correct += 1;
          points = points.plus(row.points ?? 0);
        }
        if (row.isRequired && !exerciseDone(list, row.attemptsAllowed)) pendingRequired += 1;
      }
      return {
        enrollmentId: enrollment.id,
        student: toRosterStudentDto(enrollment.student, view),
        answered,
        correct,
        points: Number(points.toFixed(2)),
        maxPoints: Number(maxPoints.toFixed(2)),
        pendingRequired,
      };
    });
    return { classId: klass.id, exercises: exerciseRows, students };
  }

  private async read(db: Db, itemId: string, canManage: boolean, caller: AuthPrincipal): Promise<LessonBlocksDto> {
    const rows = (await loadBlocks(db, [itemId])).get(itemId) ?? [];
    const counts = await this.attemptCounts(
      db,
      rows.map((row) => row.id),
    );
    const questionIds = rows.flatMap((row) => (row.questionId ? [row.questionId] : []));
    const visible =
      questionIds.length === 0
        ? new Set<string>()
        : new Set((await db.question.findMany({ where: { AND: [{ id: { in: questionIds } }, visibleQuestionsWhere(caller)] }, select: { id: true } })).map((row) => row.id));
    return {
      itemId,
      canManage,
      blocks: rows.map((row) => toAuthorBlock(row, counts.get(row.id) ?? 0, row.questionId !== null && visible.has(row.questionId))),
    };
  }

  private async attemptCounts(db: Db, blockIds: readonly string[]): Promise<Map<string, number>> {
    if (blockIds.length === 0) return new Map();
    const rows = await db.exerciseAttempt.groupBy({ by: ['blockId'], where: { blockId: { in: [...blockIds] } }, _count: { _all: true } });
    return new Map(rows.map((row) => [row.blockId, row._count._all]));
  }

  private async answeredBlocks(db: Db, blockIds: readonly string[]): Promise<Set<string>> {
    return new Set((await this.attemptCounts(db, blockIds)).keys());
  }

  private async canAuthor(db: Db, caller: AuthPrincipal, courseId: string): Promise<boolean> {
    return canManageCourses(caller.permissions) || teachesSchoolCourse(db, caller.id, courseId);
  }

  /** 403 permission_denied unless the caller authors the course's curriculum (the rule of API-227/228). */
  private async assertAuthor(db: Db, caller: AuthPrincipal, courseId: string): Promise<void> {
    if (!(await this.canAuthor(db, caller, courseId))) throw authError.permissionDenied([MANAGE_COURSES_PERMISSION]);
  }
}
