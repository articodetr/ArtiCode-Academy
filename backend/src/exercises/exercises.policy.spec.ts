// TEST-392 (local, provisional — TSK-089): the pure rules of a lesson's elements and exercises — the checks of each
// element, the plan of a replacement, what learners' attempts lock, when an exercise is done, when a new attempt is
// refused, when the answer shows, and what a completion waits for.
import { describe, expect, it } from 'vitest';
import type { BlockRequest, PlannedBlock, StoredBlock } from './exercises.policy.js';
import { attemptRefusal, checkBlocks, exerciseDone, lockedByAttempts, passRate, pendingExercises, planBlocks, revealAllowed } from './exercises.policy.js';

const Q1 = '0194c000-0000-7000-8000-000000000001';
const Q2 = '0194c000-0000-7000-8000-000000000002';
const B1 = '0194c000-0000-7000-8000-0000000000b1';
const B2 = '0194c000-0000-7000-8000-0000000000b2';

const request = (over: Partial<BlockRequest>): BlockRequest => ({
  id: null,
  kind: 'exercise',
  title: null,
  content: null,
  questionId: Q1,
  points: null,
  isRequired: false,
  attemptsAllowed: null,
  revealAnswer: null,
  ...over,
});

const planned = (over: Partial<PlannedBlock>): PlannedBlock => ({
  id: null,
  kind: 'exercise',
  title: null,
  content: null,
  questionId: Q1,
  points: '1.00',
  isRequired: false,
  attemptsAllowed: null,
  revealAnswer: 'after_done',
  ...over,
});

const stored = (over: Partial<StoredBlock>): StoredBlock => ({
  id: B1,
  sortOrder: 0,
  kind: 'exercise',
  title: null,
  content: null,
  questionId: Q1,
  points: '1.00',
  isRequired: false,
  attemptsAllowed: null,
  revealAnswer: 'after_done',
  ...over,
});

describe('checkBlocks()', () => {
  it('accepts media elements of every kind and exercises, with defaults', () => {
    const result = checkBlocks([
      request({ kind: 'text', questionId: null, content: { body: { ar: 'سورة الفاتحة مكية، وآياتها سبع.' } } }),
      request({ kind: 'image', questionId: null, content: { url: 'https://example.org/mushaf.png' } }),
      request({ kind: 'video', questionId: null, content: { provider: 'youtube', url: 'https://www.youtube.com/watch?v=abcdefghijk' } }),
      request({ kind: 'audio', questionId: null, content: { url: 'https://example.org/fatiha.mp3', durationSeconds: 60 } }),
      request({ kind: 'pdf', questionId: null, content: { url: 'https://example.org/tajweed.pdf' } }),
      request({ title: { ar: 'أسئلة المراجعة' }, points: 2, isRequired: true, attemptsAllowed: 3, revealAnswer: 'after_attempt' }),
      request({ questionId: Q2 }),
    ]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.blocks.map((block) => block.kind)).toEqual(['text', 'image', 'video', 'audio', 'pdf', 'exercise', 'exercise']);
    expect(result.blocks[2]!.content).toMatchObject({ provider: 'youtube', videoId: 'abcdefghijk' });
    expect(result.blocks[5]).toMatchObject({ points: '2.00', isRequired: true, attemptsAllowed: 3, revealAnswer: 'after_attempt', title: { ar: 'أسئلة المراجعة' } });
    expect(result.blocks[6]).toMatchObject({ points: null, isRequired: false, attemptsAllowed: null, revealAnswer: 'after_done' });
  });

  it('accepts a stored YouTube video sent back with its videoId', () => {
    const result = checkBlocks([request({ kind: 'video', questionId: null, content: { provider: 'youtube', url: 'https://youtu.be/abcdefghijk', videoId: 'abcdefghijk', durationSeconds: null } })]);
    expect(result.ok).toBe(true);
  });

  it('names what each element breaks, by its position', () => {
    const result = checkBlocks([
      request({ questionId: null }),
      request({ content: { body: { ar: 'x' } } }),
      request({ kind: 'text', questionId: Q1, content: { body: { ar: 'x' } } }),
      request({ kind: 'pdf', questionId: null }),
      request({ kind: 'image', questionId: null, content: { url: 'http://example.org/a.png' } }),
    ]);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.problems.map((problem) => [problem.index, problem.problem])).toEqual([
      [0, 'question_required'],
      [1, 'content_not_allowed'],
      [2, 'exercise_fields_not_allowed'],
      [3, 'content_required'],
      [4, 'content_invalid'],
    ]);
  });
});

describe('planBlocks()', () => {
  it('plans nothing for the same list', () => {
    const plan = planBlocks([stored({})], [planned({ id: B1 })]);
    expect(plan).toMatchObject({ create: [], remove: [], unknownIds: [], duplicateIds: [], changed: false });
  });

  it('keeps by id, creates without one, removes what is left out, and sees a reorder', () => {
    const plan = planBlocks([stored({}), stored({ id: B2, sortOrder: 1, questionId: Q2 })], [planned({ id: B2, questionId: Q2 }), planned({ questionId: Q1 })]);
    expect(plan.update.map((entry) => [entry.id, entry.index])).toEqual([[B2, 0]]);
    expect(plan.create.map((entry) => entry.index)).toEqual([1]);
    expect(plan.remove).toEqual([B1]);
    expect(plan.changed).toBe(true);
  });

  it('reports unknown and repeated ids', () => {
    const plan = planBlocks([stored({})], [planned({ id: B1 }), planned({ id: B1 }), planned({ id: B2 })]);
    expect(plan.duplicateIds).toEqual([B1]);
    expect(plan.unknownIds).toEqual([B2]);
  });
});

describe('lockedByAttempts()', () => {
  it('keeps an answered exercise and its question, but lets its points and rules change', () => {
    const current = [stored({}), stored({ id: B2, sortOrder: 1, questionId: Q2 })];
    const answered = new Set([B1]);
    expect(lockedByAttempts(planBlocks(current, [planned({ id: B2, questionId: Q2 })]), current, answered)).toEqual([B1]);
    expect(lockedByAttempts(planBlocks(current, [planned({ id: B1, questionId: Q2 }), planned({ id: B2, questionId: Q2 })]), current, answered)).toEqual([B1]);
    expect(lockedByAttempts(planBlocks(current, [planned({ id: B1, points: '3.00', isRequired: true }), planned({ id: B2, questionId: Q2 })]), current, answered)).toEqual([]);
    // An exercise nobody answered may go.
    expect(lockedByAttempts(planBlocks(current, [planned({ id: B1 })]), current, answered)).toEqual([]);
  });
});

describe('a learner’s exercise', () => {
  it('is done when answered correctly, or when a limited number of attempts is used up', () => {
    expect(exerciseDone([], null)).toBe(false);
    expect(exerciseDone([{ isCorrect: false }, { isCorrect: true }], null)).toBe(true);
    expect(exerciseDone([{ isCorrect: false }, { isCorrect: false }], 2)).toBe(true);
    expect(exerciseDone([{ isCorrect: false }, { isCorrect: false }], null)).toBe(false);
  });

  it('refuses a new attempt once correct or out of attempts', () => {
    expect(attemptRefusal([], 1)).toBeNull();
    expect(attemptRefusal([{ isCorrect: true }], null)).toBe('exercise_done');
    expect(attemptRefusal([{ isCorrect: false }], 1)).toBe('attempts_exhausted');
    expect(attemptRefusal([{ isCorrect: false }], 2)).toBeNull();
  });

  it('shows the answer by the exercise’s rule', () => {
    expect(revealAllowed('never', 3, true)).toBe(false);
    expect(revealAllowed('after_attempt', 0, false)).toBe(false);
    expect(revealAllowed('after_attempt', 1, false)).toBe(true);
    expect(revealAllowed('after_done', 2, false)).toBe(false);
    expect(revealAllowed('after_done', 2, true)).toBe(true);
  });

  it('waits for the required exercises not done, in order; computes the pass rate', () => {
    const required = [
      { id: 'a', attemptsAllowed: null },
      { id: 'b', attemptsAllowed: 1 },
      { id: 'c', attemptsAllowed: null },
    ];
    expect(pendingExercises(required, new Map([['b', [{ isCorrect: false }]]]))).toEqual(['a', 'c']);
    expect(pendingExercises(required, new Map([['a', [{ isCorrect: true }]], ['b', [{ isCorrect: false }]], ['c', [{ isCorrect: true }]]]))).toEqual([]);
    expect(passRate(2, 3)).toBe(66);
    expect(passRate(0, 0)).toBeNull();
  });
});
