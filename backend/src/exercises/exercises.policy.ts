// TSK-089 (local, provisional — roadmap §4u): the pure rules of a lesson's elements and its interactive exercises.
// No Nest, no Prisma; unit-tested in exercises.policy.spec.ts.
//
//   - A lesson keeps its own content first; its ELEMENTS follow in their order: a text, an image, a video, an audio, a
//     PDF (each in the shape of the lesson content of that kind — learning.content.ts) or an EXERCISE (a bank question
//     with its points, whether it is required, its attempts and when its answer is shown). «أسئلة المراجعة» are optional
//     exercises with a title.
//   - An exercise is DONE when an attempt was correct, or when its attempts are used up (a limited number only): a
//     required exercise that is not done keeps the lesson from completing (D-R191); an optional one never does.
//   - The answer (and the explanation) is shown by the exercise's rule: never, after any attempt, or once it is done.
//   - Every attempt keeps a copy of the question as it was answered, so editing the bank question later changes no
//     past result; an exercise somebody answered keeps its question and is not removed.
import type { LocalizedText } from '../authorization/localized-text.js';
import { sameLocalizedText } from '../authorization/localized-text.js';
import { canonicalJson } from '../grades/gradebook.calc.js';
import { parseLessonContent } from '../learning/learning.content.js';
import type { LessonContent } from '../learning/learning.content.js';

export const LESSON_BLOCK_KINDS = ['text', 'image', 'video', 'audio', 'pdf', 'exercise'] as const;
export type LessonBlockKindValue = (typeof LESSON_BLOCK_KINDS)[number];
export const MEDIA_BLOCK_KINDS = ['text', 'image', 'video', 'audio', 'pdf'] as const;
export type MediaBlockKind = (typeof MEDIA_BLOCK_KINDS)[number];
export const EXERCISE_REVEALS = ['never', 'after_attempt', 'after_done'] as const;
export type ExerciseRevealValue = (typeof EXERCISE_REVEALS)[number];

/** At most this many elements per lesson. */
export const LESSON_BLOCKS_MAX = 30;
/** An exercise allows 1..20 attempts, or unlimited (null). */
export const EXERCISE_ATTEMPTS_MAX = 20;
/** `numeric(6,2)`. */
export const EXERCISE_POINTS_LIMIT = 9999.99;
/** A block heading, per locale. */
export const BLOCK_TITLE_MAX = 200;

export const BLOCK_PROBLEMS = ['question_required', 'exercise_fields_not_allowed', 'content_required', 'content_not_allowed', 'content_invalid'] as const;
export type BlockProblemCode = (typeof BLOCK_PROBLEMS)[number];

export interface BlockProblem {
  /** The element's position in the request. */
  index: number;
  problem: BlockProblemCode;
  /** content_invalid: what the content schema refused. */
  details?: string[];
}

/** One element as the author sends it (API-378), already through the DTO's shape checks. */
export interface BlockRequest {
  id: string | null;
  kind: LessonBlockKindValue;
  title: LocalizedText | null;
  content: unknown;
  questionId: string | null;
  points: number | null;
  isRequired: boolean;
  attemptsAllowed: number | null;
  revealAnswer: ExerciseRevealValue | null;
}

/** One element as it is written. */
export interface PlannedBlock {
  id: string | null;
  kind: LessonBlockKindValue;
  title: LocalizedText | null;
  content: LessonContent | null;
  questionId: string | null;
  /** `numeric(6,2)` text; null for a media element (and for an exercise whose points come from its question). */
  points: string | null;
  isRequired: boolean;
  attemptsAllowed: number | null;
  revealAnswer: ExerciseRevealValue;
}

export function isMediaKind(kind: LessonBlockKindValue): kind is MediaBlockKind {
  return kind !== 'exercise';
}

/** `numeric(6,2)` text of a JSON number. */
export function pointsText(value: number): string {
  return value.toFixed(2);
}

/**
 * The checks of each element, in request order: an exercise names a question and carries no content; a media element
 * carries content of its kind and none of the exercise's fields. On success the content is the parsed one.
 */
export function checkBlocks(requests: readonly BlockRequest[]): { ok: true; blocks: PlannedBlock[] } | { ok: false; problems: BlockProblem[] } {
  const problems: BlockProblem[] = [];
  const blocks: PlannedBlock[] = [];
  requests.forEach((request, index) => {
    if (request.kind === 'exercise') {
      if (request.questionId === null) problems.push({ index, problem: 'question_required' });
      if (request.content !== null && request.content !== undefined) problems.push({ index, problem: 'content_not_allowed' });
      blocks.push({
        id: request.id,
        kind: 'exercise',
        title: request.title,
        content: null,
        questionId: request.questionId,
        points: request.points === null ? null : pointsText(request.points),
        isRequired: request.isRequired,
        attemptsAllowed: request.attemptsAllowed,
        revealAnswer: request.revealAnswer ?? 'after_done',
      });
      return;
    }
    if (request.questionId !== null || request.points !== null || request.isRequired || request.attemptsAllowed !== null || request.revealAnswer !== null) {
      problems.push({ index, problem: 'exercise_fields_not_allowed' });
    }
    if (request.content === null || request.content === undefined) {
      problems.push({ index, problem: 'content_required' });
      return;
    }
    // A YouTube/Vimeo video read back from the server carries its `videoId`; the server derives it from the URL again.
    const input =
      request.kind === 'video' && typeof request.content === 'object' && !Array.isArray(request.content)
        ? Object.fromEntries(Object.entries(request.content as Record<string, unknown>).filter(([key]) => key !== 'videoId'))
        : request.content;
    const parsed = parseLessonContent(request.kind, input);
    if (!parsed.ok) {
      problems.push({ index, problem: 'content_invalid', details: parsed.problems });
      return;
    }
    blocks.push({ id: request.id, kind: request.kind, title: request.title, content: parsed.content, questionId: null, points: null, isRequired: false, attemptsAllowed: null, revealAnswer: 'after_done' });
  });
  return problems.length > 0 ? { ok: false, problems } : { ok: true, blocks };
}

/** An element as it is stored (what a write compares with). */
export interface StoredBlock {
  id: string;
  sortOrder: number;
  kind: LessonBlockKindValue;
  title: LocalizedText | null;
  content: unknown;
  questionId: string | null;
  /** `numeric(6,2)` text or null. */
  points: string | null;
  isRequired: boolean;
  attemptsAllowed: number | null;
  revealAnswer: ExerciseRevealValue;
}

export interface BlocksPlan {
  create: { index: number; block: PlannedBlock }[];
  update: { index: number; id: string; block: PlannedBlock }[];
  remove: string[];
  /** Ids the request names that are not elements of this lesson. */
  unknownIds: string[];
  duplicateIds: string[];
  /** Kept elements whose order or content changed, and elements added or removed: false = nothing to write. */
  changed: boolean;
}

/** True when a kept element is written exactly as stored, at the same position. */
export function sameBlock(stored: StoredBlock, planned: PlannedBlock, index: number): boolean {
  return (
    stored.sortOrder === index &&
    stored.kind === planned.kind &&
    sameLocalizedText(stored.title, planned.title) &&
    canonicalJson(stored.content ?? null) === canonicalJson(planned.content ?? null) &&
    stored.questionId === planned.questionId &&
    stored.points === planned.points &&
    stored.isRequired === planned.isRequired &&
    stored.attemptsAllowed === planned.attemptsAllowed &&
    stored.revealAnswer === planned.revealAnswer
  );
}

/** The whole ordered list replaces the lesson's elements: kept by id, created without one, removed when left out. */
export function planBlocks(current: readonly StoredBlock[], requested: readonly PlannedBlock[]): BlocksPlan {
  const byId = new Map(current.map((block) => [block.id, block]));
  const seen = new Set<string>();
  const duplicateIds: string[] = [];
  const unknownIds: string[] = [];
  const create: BlocksPlan['create'] = [];
  const update: BlocksPlan['update'] = [];
  let changed = false;
  requested.forEach((block, index) => {
    if (block.id === null) {
      create.push({ index, block });
      changed = true;
      return;
    }
    if (seen.has(block.id)) {
      if (!duplicateIds.includes(block.id)) duplicateIds.push(block.id);
      return;
    }
    seen.add(block.id);
    const stored = byId.get(block.id);
    if (!stored) {
      unknownIds.push(block.id);
      return;
    }
    update.push({ index, id: block.id, block });
    if (!sameBlock(stored, block, index)) changed = true;
  });
  const remove = current.filter((block) => !seen.has(block.id)).map((block) => block.id);
  if (remove.length > 0) changed = true;
  return { create, update, remove, unknownIds, duplicateIds, changed };
}

/**
 * The elements a write may not touch because learners answered them: an exercise with attempts is never removed, and
 * keeps its kind and its question (its points, rules and title may change — past attempts keep their own points).
 */
export function lockedByAttempts(plan: BlocksPlan, current: readonly StoredBlock[], answered: ReadonlySet<string>): string[] {
  const byId = new Map(current.map((block) => [block.id, block]));
  const locked = new Set<string>();
  for (const id of plan.remove) if (answered.has(id)) locked.add(id);
  for (const entry of plan.update) {
    const stored = byId.get(entry.id);
    if (stored && answered.has(entry.id) && (stored.kind !== entry.block.kind || stored.questionId !== entry.block.questionId)) locked.add(entry.id);
  }
  return [...locked];
}

// ---------------------------------------------------------------------------
// A learner's exercise
// ---------------------------------------------------------------------------

export interface AttemptFacts {
  isCorrect: boolean;
}

/** Done: an attempt was correct, or a limited number of attempts is used up. */
export function exerciseDone(attempts: readonly AttemptFacts[], attemptsAllowed: number | null): boolean {
  return attempts.some((attempt) => attempt.isCorrect) || (attemptsAllowed !== null && attempts.length >= attemptsAllowed);
}

/** Why a new attempt is refused: the exercise was answered correctly, or no attempt is left; null = allowed. */
export function attemptRefusal(attempts: readonly AttemptFacts[], attemptsAllowed: number | null): 'exercise_done' | 'attempts_exhausted' | null {
  if (attempts.some((attempt) => attempt.isCorrect)) return 'exercise_done';
  if (attemptsAllowed !== null && attempts.length >= attemptsAllowed) return 'attempts_exhausted';
  return null;
}

/** Whether the learner may see the key and the explanation now. */
export function revealAllowed(reveal: ExerciseRevealValue, attemptCount: number, done: boolean): boolean {
  if (reveal === 'never') return false;
  if (reveal === 'after_attempt') return attemptCount > 0;
  return done;
}

export interface RequiredExercise {
  id: string;
  attemptsAllowed: number | null;
}

/** The required exercises not done yet, in order (the ids a completion waits for). */
export function pendingExercises(required: readonly RequiredExercise[], attemptsByBlock: ReadonlyMap<string, readonly AttemptFacts[]>): string[] {
  return required.filter((block) => !exerciseDone(attemptsByBlock.get(block.id) ?? [], block.attemptsAllowed)).map((block) => block.id);
}

/** The pass rate of an exercise, floored: the learners who answered it correctly ÷ the learners who tried it; null with none. */
export function passRate(correct: number, attempted: number): number | null {
  return attempted === 0 ? null : Math.floor((correct * 100) / attempted);
}
