// The auto-grading engine of MOD-09 phase 2 (roadmap §4r; decisions D-R153,
// D-R159, D-R163) as pure functions, unit-tested in online-grading.spec.ts.
// It runs on the server only, from the frozen copy of each question
// (`exam_questions.snapshot` — D-R158): the browser never sees a key before
// the release rules allow it and never computes a score.
//
//   - A response is typed JSON: `{ optionId }` for `single_choice`, `{ value }`
//     for `true_false`, and since TSK-089 `{ text }` / `{ order }` / `{ pairs }`
//     for fill-in-the-blank, ordering and matching. Anything else is malformed
//     for that question — refused when it is saved, and worth nothing if it ever
//     reached a grading. The rules of every type live in ONE engine,
//     questions/question-engine.ts, shared with the lesson exercises.
//   - A correct answer earns the question's points in full; a wrong one and a
//     question left unanswered earn 0. No negative marks, no partial credit.
//   - Points are `numeric(6,2)` texts added as decimals (never floats); the
//     total is capped at the attempt's maximum score.
//   - With several attempts the counted result is the highest score among the
//     finished ones; on a tie the earliest attempt counts (D-R153).
import { Prisma } from '../generated/prisma/client.js';
import { isCorrectResponse as engineIsCorrect, parseResponse as engineParse } from '../questions/question-engine.js';
import type { EngineResponse, ParsedResponse as EngineParsed, ResponseProblem as EngineProblem } from '../questions/question-engine.js';
import type { QuestionSnapshot } from './exams.online.js';

export type AnswerResponse = EngineResponse;

/** Why a response does not fit its question. */
export type ResponseProblem = EngineProblem;

export type ParsedResponse = EngineParsed;

/** Checks a response against the frozen question it answers. */
export function parseResponse(snapshot: QuestionSnapshot, raw: unknown): ParsedResponse {
  return engineParse(snapshot, raw);
}

/** True when the response is the question's key. */
export function isCorrectResponse(snapshot: QuestionSnapshot, response: AnswerResponse): boolean {
  return engineIsCorrect(snapshot, response);
}

export interface GradableQuestion {
  /** The id of the `exam_questions` link — what an answer names. */
  id: string;
  /** `numeric(6,2)` text. */
  points: string;
  snapshot: QuestionSnapshot;
}

export interface GradedAnswer {
  examQuestionId: string;
  isCorrect: boolean;
  /** `numeric(6,2)` text. */
  pointsAwarded: string;
}

export interface AttemptGrade {
  /** `numeric(6,2)` text, within 0..maxScore. */
  score: string;
  correctCount: number;
  /** One entry per ANSWERED question, in the exam's order; an unanswered question has none (and earns 0). */
  answers: GradedAnswer[];
}

/**
 * Grades one attempt: `responses` maps the id of an exam question to the
 * stored response. A response that does not fit its question is wrong.
 */
export function gradeAttempt(questions: readonly GradableQuestion[], responses: ReadonlyMap<string, unknown>, maxScore: string): AttemptGrade {
  let total = new Prisma.Decimal(0);
  let correctCount = 0;
  const answers: GradedAnswer[] = [];
  for (const question of questions) {
    if (!responses.has(question.id)) continue;
    const parsed = parseResponse(question.snapshot, responses.get(question.id));
    const correct = parsed.ok && isCorrectResponse(question.snapshot, parsed.response);
    const awarded = correct ? new Prisma.Decimal(question.points) : new Prisma.Decimal(0);
    if (correct) correctCount += 1;
    total = total.plus(awarded);
    answers.push({ examQuestionId: question.id, isCorrect: correct, pointsAwarded: awarded.toFixed(2) });
  }
  const cap = new Prisma.Decimal(maxScore);
  return { score: (total.greaterThan(cap) ? cap : total).toFixed(2), correctCount, answers };
}

export interface FinishedAttemptScore {
  attemptNo: number;
  /** `numeric(6,2)` text. */
  score: string;
}

/** The attempt that counts (D-R153): the highest score; on a tie the earliest attempt. Null without a finished attempt. */
export function countedAttempt<T extends FinishedAttemptScore>(attempts: readonly T[]): T | null {
  let best: T | null = null;
  for (const attempt of attempts) {
    if (best === null) {
      best = attempt;
      continue;
    }
    const comparison = new Prisma.Decimal(attempt.score).comparedTo(best.score);
    if (comparison > 0 || (comparison === 0 && attempt.attemptNo < best.attemptNo)) best = attempt;
  }
  return best;
}

/** True when the score reaches the pass score; null when the exam names none (D-R42: informational). */
export function passOutcome(score: string, passScore: string | null): boolean | null {
  return passScore === null ? null : new Prisma.Decimal(score).greaterThanOrEqualTo(passScore);
}
