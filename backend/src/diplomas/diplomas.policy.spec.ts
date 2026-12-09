// TEST-403 — the pure rules of diplomas (TSK-098, roadmap §4x).
import { describe, expect, it } from 'vitest';
import {
  allowedBatchActions,
  allowedDiplomaActions,
  batchEnrollable,
  batchTransition,
  courseStates,
  coursesToEnroll,
  creditsOf,
  diplomaAverage,
  diplomaComplete,
  diplomaTransition,
  duplicatesOf,
} from './diplomas.policy.js';

const label = { ar: 'جيد' };

describe('diploma and batch state machines', () => {
  it('publishes a draft, unpublishes, archives and restores to draft', () => {
    expect(diplomaTransition('draft', 'publish')).toBe('published');
    expect(diplomaTransition('published', 'unpublish')).toBe('draft');
    expect(diplomaTransition('published', 'archive')).toBe('archived');
    expect(diplomaTransition('archived', 'restore')).toBe('draft');
    expect(diplomaTransition('archived', 'publish')).toBeNull();
    expect(allowedDiplomaActions('draft')).toEqual(['publish', 'archive']);
  });

  it('opens, starts, completes and cancels a batch; enrollment only while open or running', () => {
    expect(batchTransition('planned', 'open')).toBe('open');
    expect(batchTransition('open', 'start')).toBe('running');
    expect(batchTransition('running', 'complete')).toBe('completed');
    expect(batchTransition('completed', 'cancel')).toBeNull();
    expect(allowedBatchActions('open')).toEqual(['start', 'cancel']);
    expect([batchEnrollable('planned'), batchEnrollable('open'), batchEnrollable('running'), batchEnrollable('completed')]).toEqual([false, true, true, false]);
  });
});

describe('credits (D-R232)', () => {
  const batch = new Set(['k-batch']);
  it('takes the batch class’s grade first, else the best prior passing grade; a failing grade is no credit', () => {
    const credits = creditsOf(
      [
        { courseId: 'c1', classId: 'k-old', percent: 95, label, letter: 'A', isPass: true },
        { courseId: 'c1', classId: 'k-batch', percent: 70, label, letter: 'C', isPass: true },
        { courseId: 'c2', classId: 'k-a', percent: 60, label, letter: 'D', isPass: true },
        { courseId: 'c2', classId: 'k-b', percent: 82, label, letter: 'B', isPass: true },
        { courseId: 'c3', classId: 'k-c', percent: 40, label, letter: 'F', isPass: false },
      ],
      batch,
    );
    expect(credits.get('c1')).toMatchObject({ percent: 70, inBatch: true });
    expect(credits.get('c2')).toMatchObject({ percent: 82, inBatch: false });
    expect(credits.has('c3')).toBe(false);
  });
});

describe('progress (D-R229)', () => {
  const courses = ['c1', 'c2', 'c3'];
  const credit = (courseId: string) => [courseId, { courseId, percent: 80, label, letter: 'B', inBatch: true }] as const;

  it('in sequence opens the first course not passed and locks the rest', () => {
    const credits = new Map([credit('c1')]);
    expect(coursesToEnroll(courses, true, credits, new Set())).toEqual(['c2']);
    expect(coursesToEnroll(courses, true, credits, new Set(['c2']))).toEqual([]);
    expect([...courseStates(courses, true, credits, new Set(['c2'])).values()]).toEqual(['passed', 'studying', 'locked']);
  });

  it('in free order opens every course not passed', () => {
    const credits = new Map([credit('c2')]);
    expect(coursesToEnroll(courses, false, credits, new Set(['c1']))).toEqual(['c3']);
    expect([...courseStates(courses, false, credits, new Set(['c1'])).values()]).toEqual(['studying', 'passed', 'waiting']);
  });

  it('is complete when every course is passed, and averages them plainly (D-R233)', () => {
    expect(diplomaComplete(courses, new Map([credit('c1'), credit('c2')]))).toBe(false);
    expect(diplomaComplete(courses, new Map([credit('c1'), credit('c2'), credit('c3')]))).toBe(true);
    expect(diplomaComplete([], new Map())).toBe(false);
    expect(diplomaAverage([90, 80, 75.5])).toBe(81.83);
    expect(diplomaAverage([])).toBeNull();
    expect(duplicatesOf(['a', 'b', 'a', 'a'])).toEqual(['a']);
  });
});
