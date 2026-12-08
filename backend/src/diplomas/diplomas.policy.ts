// TSK-098 (roadmap §4x) — the pure rules of diplomas: the two state machines, the credit a student holds for each
// course, which course classes to enroll next, and the diploma grade. No database here (diplomas.policy.spec.ts).
import type { LocalizedText } from '../authorization/localized-text.js';

export const MANAGE_DIPLOMAS_PERMISSION = 'courses.manage';
export const READ_DIPLOMAS_PERMISSION = 'courses.read';
export const MANAGE_BATCHES_PERMISSION = 'classes.manage';
export const MANAGE_DIPLOMA_ENROLLMENTS_PERMISSION = 'enrollments.manage';
export const SELF_ENROLL_PERMISSION = 'enrollments.self_enroll';
export const SET_PRICE_PERMISSION = 'fee_plans.manage';

/** A batch's class holds this many seats when the batch has no limit (the batch itself counts its seats). */
export const DIPLOMA_CLASS_CAPACITY = 1000;
export const DIPLOMA_CODE_SEQUENCE_KEY = 'diploma_code';
export const DIPLOMA_BATCH_CODE_SEQUENCE_KEY = 'diploma_batch_code';
export const DIPLOMA_CODE_SEQUENCE_PERIOD = 'all';

export const DIPLOMA_WITHDRAWAL_REASON = 'انسحاب من الدبلوم';

// --- Diploma states (D-R226) ----------------------------------------------------

export type DiplomaStatus = 'draft' | 'published' | 'archived';
export const DIPLOMA_ACTIONS = ['publish', 'unpublish', 'archive', 'restore'] as const;
export type DiplomaAction = (typeof DIPLOMA_ACTIONS)[number];

const DIPLOMA_TRANSITIONS: Readonly<Record<DiplomaAction, { from: readonly DiplomaStatus[]; to: DiplomaStatus }>> = {
  publish: { from: ['draft'], to: 'published' },
  unpublish: { from: ['published'], to: 'draft' },
  archive: { from: ['draft', 'published'], to: 'archived' },
  restore: { from: ['archived'], to: 'draft' },
};

/** The new state, or null when the action does not apply. */
export function diplomaTransition(from: DiplomaStatus, action: DiplomaAction): DiplomaStatus | null {
  const rule = DIPLOMA_TRANSITIONS[action];
  return rule.from.includes(from) ? rule.to : null;
}

export function allowedDiplomaActions(from: DiplomaStatus): DiplomaAction[] {
  return DIPLOMA_ACTIONS.filter((action) => diplomaTransition(from, action) !== null);
}

// --- Batch states (D-R230) ------------------------------------------------------

export type BatchStatus = 'planned' | 'open' | 'running' | 'completed' | 'cancelled';
export const BATCH_ACTIONS = ['open', 'start', 'complete', 'cancel'] as const;
export type BatchAction = (typeof BATCH_ACTIONS)[number];

const BATCH_TRANSITIONS: Readonly<Record<BatchAction, { from: readonly BatchStatus[]; to: BatchStatus }>> = {
  open: { from: ['planned'], to: 'open' },
  start: { from: ['planned', 'open'], to: 'running' },
  complete: { from: ['running'], to: 'completed' },
  cancel: { from: ['planned', 'open', 'running'], to: 'cancelled' },
};

export function batchTransition(from: BatchStatus, action: BatchAction): BatchStatus | null {
  const rule = BATCH_TRANSITIONS[action];
  return rule.from.includes(from) ? rule.to : null;
}

export function allowedBatchActions(from: BatchStatus): BatchAction[] {
  return BATCH_ACTIONS.filter((action) => batchTransition(from, action) !== null);
}

/** A batch takes enrollments while it is open or running. */
export function batchEnrollable(status: BatchStatus): boolean {
  return status === 'open' || status === 'running';
}

// --- Credits and progress (D-R229, D-R232, D-R233) --------------------------------

/** A passing final grade the student holds in one course. */
export interface CourseCredit {
  courseId: string;
  percent: number;
  label: LocalizedText;
  letter: string | null;
  /** True when it was earned in this batch's own class of the course; false = prior credit (D-R232). */
  inBatch: boolean;
}

export interface FinalForCredit {
  courseId: string;
  classId: string;
  percent: number;
  label: LocalizedText;
  letter: string | null;
  isPass: boolean;
}

/**
 * The credit of each course: the passing grade of the batch's own class when there is one, else the best passing grade
 * the student holds in any class of the course (prior credit — D-R232). A failing grade is no credit.
 */
export function creditsOf(finals: readonly FinalForCredit[], batchClassIds: ReadonlySet<string>): Map<string, CourseCredit> {
  const out = new Map<string, CourseCredit>();
  for (const row of finals) {
    if (!row.isPass) continue;
    const candidate: CourseCredit = { courseId: row.courseId, percent: row.percent, label: row.label, letter: row.letter, inBatch: batchClassIds.has(row.classId) };
    const held = out.get(row.courseId);
    if (!held || (candidate.inBatch && !held.inBatch) || (candidate.inBatch === held.inBatch && candidate.percent > held.percent)) out.set(row.courseId, candidate);
  }
  return out;
}

export type CourseState = 'passed' | 'studying' | 'waiting' | 'locked';

/**
 * Each course's state for one student, in the diploma's order: `passed` (credited), `studying` (enrolled in the batch
 * class, not passed yet), `locked` (sequential and an earlier course is not passed), `waiting` (free order, or the next
 * sequential course, not enrolled yet — the request is not active, or the class was just opened).
 */
export function courseStates(courseIds: readonly string[], sequential: boolean, credits: ReadonlyMap<string, CourseCredit>, enrolled: ReadonlySet<string>): Map<string, CourseState> {
  const out = new Map<string, CourseState>();
  let blocked = false;
  for (const courseId of courseIds) {
    if (credits.has(courseId)) {
      out.set(courseId, 'passed');
      continue;
    }
    if (blocked) out.set(courseId, 'locked');
    else out.set(courseId, enrolled.has(courseId) ? 'studying' : 'waiting');
    if (sequential) blocked = true;
  }
  return out;
}

/**
 * The courses whose batch class the student should be enrolled in now: in free order every course not passed; in
 * sequence the first course not passed. Courses already enrolled are left out.
 */
export function coursesToEnroll(courseIds: readonly string[], sequential: boolean, credits: ReadonlyMap<string, CourseCredit>, enrolled: ReadonlySet<string>): string[] {
  const open = courseIds.filter((courseId) => !credits.has(courseId));
  const due = sequential ? open.slice(0, 1) : open;
  return due.filter((courseId) => !enrolled.has(courseId));
}

/** Every course of the diploma passed (and the diploma has at least one course). */
export function diplomaComplete(courseIds: readonly string[], credits: ReadonlyMap<string, CourseCredit>): boolean {
  return courseIds.length > 0 && courseIds.every((courseId) => credits.has(courseId));
}

/** D-R233: the plain average of the courses' passing grades, half-up to two decimals; null without any. */
export function diplomaAverage(percents: readonly number[]): number | null {
  if (percents.length === 0) return null;
  const sum = percents.reduce((total, value) => total + value, 0);
  return Math.round((sum / percents.length + Number.EPSILON) * 100) / 100;
}

/** The ids that appear more than once, each once. */
export function duplicatesOf(ids: readonly string[]): string[] {
  const seen = new Set<string>();
  const twice = new Set<string>();
  for (const id of ids) (seen.has(id) ? twice : seen).add(id);
  return [...twice];
}
