// TSK-089 (local, provisional — roadmap §4u): the reads of a lesson's elements shared by the author's routes
// (exercises.service.ts), the learner's lesson and attempts (learning/my-learning.service.ts) and a class's results.
import { readLocalizedText } from '../authorization/localized-text.js';
import { buildSnapshot } from '../exams/exams.online.js';
import type { Prisma } from '../generated/prisma/client.js';
import { readLessonContent } from '../learning/learning.content.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { presentQuestion, revealKey, shownResponse } from '../questions/question-engine.js';
import type { EngineQuestion, PresentedQuestion } from '../questions/question-engine.js';
import type { AuthorBlockDto, ExerciseKeyDto, LearnerBlockDto, PresentedQuestionDto } from './exercises.dto.js';
import { exerciseDone, pendingExercises, revealAllowed } from './exercises.policy.js';
import type { ExerciseRevealValue, LessonBlockKindValue, StoredBlock } from './exercises.policy.js';

type Db = Prisma.TransactionClient | PrismaService['db'];

export const BLOCK_QUESTION_SELECT = {
  id: true,
  bankId: true,
  type: true,
  status: true,
  prompt: true,
  explanation: true,
  imageUrl: true,
  points: true,
  correctBoolean: true,
  options: { orderBy: { sortOrder: 'asc' }, select: { id: true, text: true, isCorrect: true, matchText: true, imageUrl: true } },
} satisfies Prisma.QuestionSelect;

export const BLOCK_SELECT = {
  id: true,
  itemId: true,
  courseId: true,
  sortOrder: true,
  kind: true,
  title: true,
  content: true,
  questionId: true,
  points: true,
  isRequired: true,
  attemptsAllowed: true,
  revealAnswer: true,
  updatedAt: true,
  question: { select: BLOCK_QUESTION_SELECT },
} satisfies Prisma.LessonBlockSelect;

export type BlockRow = Prisma.LessonBlockGetPayload<{ select: typeof BLOCK_SELECT }>;
export type BlockQuestionRow = Prisma.QuestionGetPayload<{ select: typeof BLOCK_QUESTION_SELECT }>;

export interface AttemptRow {
  blockId: string;
  studentUserId: string;
  attemptNo: number;
  isCorrect: boolean;
  pointsAwarded: Prisma.Decimal;
  response: Prisma.JsonValue;
  createdAt: Date;
}

/** The current bank question in the frozen shape the engine reads (the copy an attempt keeps). */
export function engineQuestionOf(question: BlockQuestionRow): EngineQuestion {
  return buildSnapshot({
    type: question.type,
    prompt: question.prompt,
    explanation: question.explanation,
    correctBoolean: question.correctBoolean,
    imageUrl: question.imageUrl,
    options: question.options,
  });
}

/** A learner sees an exercise whose question is ready or archived — never a draft (it may lack its key). */
export function servesLearners(row: Pick<BlockRow, 'kind' | 'question'>): boolean {
  return row.kind !== 'exercise' || (row.question !== null && row.question.status !== 'draft');
}

export function storedBlockOf(row: BlockRow): StoredBlock {
  return {
    id: row.id,
    sortOrder: row.sortOrder,
    kind: row.kind as LessonBlockKindValue,
    title: readLocalizedText(row.title),
    content: row.content,
    questionId: row.questionId,
    points: row.points === null ? null : row.points.toFixed(2),
    isRequired: row.isRequired,
    attemptsAllowed: row.attemptsAllowed,
    revealAnswer: row.revealAnswer as ExerciseRevealValue,
  };
}

/** The elements of these lessons, each lesson's in order. */
export async function loadBlocks(db: Db, itemIds: readonly string[]): Promise<Map<string, BlockRow[]>> {
  const out = new Map<string, BlockRow[]>();
  if (itemIds.length === 0) return out;
  const rows = await db.lessonBlock.findMany({ where: { itemId: { in: [...itemIds] } }, orderBy: [{ itemId: 'asc' }, { sortOrder: 'asc' }], select: BLOCK_SELECT });
  for (const row of rows) {
    const list = out.get(row.itemId) ?? [];
    list.push(row);
    out.set(row.itemId, list);
  }
  return out;
}

/** The attempts of these learners on these exercises, keyed `${blockId}|${studentId}`, oldest first. */
export async function loadAttempts(db: Db, blockIds: readonly string[], studentIds: readonly string[]): Promise<Map<string, AttemptRow[]>> {
  const out = new Map<string, AttemptRow[]>();
  if (blockIds.length === 0 || studentIds.length === 0) return out;
  const rows = await db.exerciseAttempt.findMany({
    where: { blockId: { in: [...blockIds] }, studentUserId: { in: [...studentIds] } },
    orderBy: [{ blockId: 'asc' }, { studentUserId: 'asc' }, { attemptNo: 'asc' }],
    select: { blockId: true, studentUserId: true, attemptNo: true, isCorrect: true, pointsAwarded: true, response: true, createdAt: true },
  });
  for (const row of rows) {
    const key = `${row.blockId}|${row.studentUserId}`;
    const list = out.get(key) ?? [];
    list.push(row);
    out.set(key, list);
  }
  return out;
}

/** The required exercises of a lesson the learner has not done yet (what a completion waits for — D-R191). */
export async function pendingExercisesOf(db: Db, itemId: string, studentId: string): Promise<string[]> {
  const required = await db.lessonBlock.findMany({
    where: { itemId, kind: 'exercise', isRequired: true, question: { status: { not: 'draft' } } },
    orderBy: { sortOrder: 'asc' },
    select: { id: true, attemptsAllowed: true },
  });
  if (required.length === 0) return [];
  const attempts = await loadAttempts(
    db,
    required.map((block) => block.id),
    [studentId],
  );
  return pendingExercises(required, new Map(required.map((block) => [block.id, attempts.get(`${block.id}|${studentId}`) ?? []])));
}

export function toPresentedDto(presented: PresentedQuestion): PresentedQuestionDto {
  return {
    type: presented.type,
    prompt: presented.prompt,
    imageUrl: presented.imageUrl,
    options: presented.options,
    items: presented.items,
    matches: presented.matches,
  };
}

export function toKeyDto(question: EngineQuestion): ExerciseKeyDto {
  const key = revealKey(question);
  return {
    correctOptionId: key.correctOptionId,
    correctAnswer: key.correctAnswer,
    acceptedAnswers: key.acceptedAnswers,
    correctOrder: key.correctOrder,
    correctPairs: key.correctPairs,
    explanation: key.explanation,
  };
}

function mediaContentOf(row: Pick<BlockRow, 'kind' | 'content'>): Record<string, unknown> | null {
  if (row.kind === 'exercise') return null;
  return readLessonContent(row.kind, row.content) as unknown as Record<string, unknown> | null;
}

/** The seed of a learner's shuffle: fixed per exercise and learner, so a reload or a retry shows the same order. */
export function learnerSeed(blockId: string, studentId: string): string {
  return `${blockId}:${studentId}`;
}

/** One element as its learner sees it (SEC-R-24: no key before the exercise's rule allows it); null = not shown. */
export function toLearnerBlock(row: BlockRow, attempts: readonly AttemptRow[], studentId: string): LearnerBlockDto | null {
  if (!servesLearners(row)) return null;
  const title = readLocalizedText(row.title);
  if (row.kind !== 'exercise') {
    const content = mediaContentOf(row);
    return content === null ? null : { id: row.id, kind: row.kind as LessonBlockKindValue, title, content, exercise: null };
  }
  const question = engineQuestionOf(row.question!);
  const done = exerciseDone(attempts, row.attemptsAllowed);
  const last = attempts.at(-1);
  const reveal = revealAllowed(row.revealAnswer as ExerciseRevealValue, attempts.length, done);
  return {
    id: row.id,
    kind: 'exercise',
    title,
    content: null,
    exercise: {
      points: Number(row.points),
      isRequired: row.isRequired,
      attemptsAllowed: row.attemptsAllowed,
      attemptsUsed: attempts.length,
      done,
      revealAnswer: row.revealAnswer as ExerciseRevealValue,
      question: toPresentedDto(presentQuestion(question, learnerSeed(row.id, studentId))),
      lastAttempt: last
        ? { attemptNo: last.attemptNo, isCorrect: last.isCorrect, pointsAwarded: Number(last.pointsAwarded), answer: shownResponse(last.response), at: last.createdAt.toISOString() }
        : null,
      key: reveal ? toKeyDto(question) : null,
    },
  };
}

/** A lesson's elements as its learner sees them, and the required exercises still pending. */
export async function learnerBlocksOf(db: Db, itemId: string, studentId: string): Promise<{ blocks: LearnerBlockDto[]; pending: string[] }> {
  const rows = (await loadBlocks(db, [itemId])).get(itemId) ?? [];
  const exercises = rows.filter((row) => row.kind === 'exercise' && servesLearners(row));
  const attempts = await loadAttempts(
    db,
    exercises.map((row) => row.id),
    [studentId],
  );
  const blocks: LearnerBlockDto[] = [];
  for (const row of rows) {
    const block = toLearnerBlock(row, attempts.get(`${row.id}|${studentId}`) ?? [], studentId);
    if (block) blocks.push(block);
  }
  const pending = pendingExercises(
    exercises.filter((row) => row.isRequired),
    new Map(exercises.map((row) => [row.id, attempts.get(`${row.id}|${studentId}`) ?? []])),
  );
  return { blocks, pending };
}

/** One element as its authors see it: the question with its key, the learner's view of it, and the attempts made. */
export function toAuthorBlock(row: BlockRow, attemptCount: number, seesQuestion: boolean): AuthorBlockDto {
  const base = {
    id: row.id,
    sortOrder: row.sortOrder,
    kind: row.kind as LessonBlockKindValue,
    title: readLocalizedText(row.title),
    content: mediaContentOf(row),
    updatedAt: row.updatedAt.toISOString(),
  };
  if (row.kind !== 'exercise' || row.question === null) return { ...base, exercise: null };
  const question = row.question;
  return {
    ...base,
    exercise: {
      questionId: question.id,
      points: Number(row.points),
      isRequired: row.isRequired,
      attemptsAllowed: row.attemptsAllowed,
      revealAnswer: row.revealAnswer as ExerciseRevealValue,
      attemptCount,
      question: seesQuestion
        ? {
            id: question.id,
            bankId: question.bankId,
            type: question.type,
            status: question.status,
            prompt: readLocalizedText(question.prompt) ?? { ar: '' },
            explanation: readLocalizedText(question.explanation),
            imageUrl: question.imageUrl,
            points: Number(question.points),
            correctAnswer: question.correctBoolean,
            options: question.options.map((option) => ({
              id: option.id,
              text: readLocalizedText(option.text) ?? { ar: '' },
              isCorrect: option.isCorrect,
              matchText: readLocalizedText(option.matchText),
              imageUrl: option.imageUrl,
            })),
          }
        : null,
      presented: toPresentedDto(presentQuestion(engineQuestionOf(question), `${row.id}:preview`)),
    },
  };
}
