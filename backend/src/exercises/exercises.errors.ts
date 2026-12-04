// TSK-089 (local, provisional — roadmap §4u): the error dictionary of a lesson's elements and exercises. The body is
// `{ statusCode, error, code, message, ...details }`; the frontend maps the stable `code` to a localized message. A
// detail is never named `code`.
//
//   blocks_invalid               400 — an element breaks a rule, or ids are unknown or repeated
//                                      ({ problems [{ index, problem, details? }], unknownIds, duplicateIds })
//   exercise_has_attempts        409 — learners answered these exercises: they stay, with their kind and question ({ blockIds })
//   question_not_available       422 — a new exercise names a question that is not ready or not visible to the caller ({ questionIds })
//   question_not_found           404 — the preview check names a question the caller does not see ({ questionId })
//   exercise_not_found           404 — no exercise with this id in this published lesson, or its question is a draft ({ blockId })
//   exercise_response_invalid    400 — the answer does not fit the question ({ problem })
//   exercise_done                409 — the exercise was answered correctly; no new attempt ({ blockId })
//   exercise_attempts_exhausted  409 — no attempt left ({ blockId, attemptsAllowed })
import { HttpException, HttpStatus } from '@nestjs/common';
import { STATUS_CODES } from 'node:http';
import type { BlockProblem } from './exercises.policy.js';

export const EXERCISE_ERROR_CODES = [
  'blocks_invalid',
  'exercise_has_attempts',
  'question_not_available',
  'question_not_found',
  'exercise_not_found',
  'exercise_response_invalid',
  'exercise_done',
  'exercise_attempts_exhausted',
] as const;
export type ExerciseErrorCode = (typeof EXERCISE_ERROR_CODES)[number];

export class ExercisesHttpException extends HttpException {
  readonly code: ExerciseErrorCode;

  constructor(status: HttpStatus, code: ExerciseErrorCode, message: string, details: Record<string, unknown> = {}) {
    super({ statusCode: status, error: STATUS_CODES[status] ?? 'Error', code, message, ...details }, status);
    this.code = code;
  }
}

export const exercisesError = {
  blocksInvalid: (problems: readonly BlockProblem[], unknownIds: readonly string[] = [], duplicateIds: readonly string[] = []) =>
    new ExercisesHttpException(HttpStatus.BAD_REQUEST, 'blocks_invalid', 'An element of the lesson breaks a rule, or names an unknown or repeated id', {
      problems: [...problems],
      unknownIds: [...unknownIds],
      duplicateIds: [...duplicateIds],
    }),
  exerciseHasAttempts: (blockIds: readonly string[]) =>
    new ExercisesHttpException(HttpStatus.CONFLICT, 'exercise_has_attempts', 'Learners answered these exercises; they keep their question and are not removed', {
      blockIds: [...blockIds],
    }),
  questionNotAvailable: (questionIds: readonly string[]) =>
    new ExercisesHttpException(HttpStatus.UNPROCESSABLE_ENTITY, 'question_not_available', 'A new exercise needs a ready question of a bank you can see', {
      questionIds: [...questionIds],
    }),
  questionNotFound: (questionId: string) => new ExercisesHttpException(HttpStatus.NOT_FOUND, 'question_not_found', 'No question with this id', { questionId }),
  exerciseNotFound: (blockId: string) => new ExercisesHttpException(HttpStatus.NOT_FOUND, 'exercise_not_found', 'No exercise with this id in this lesson', { blockId }),
  responseInvalid: (problem: string) =>
    new ExercisesHttpException(HttpStatus.BAD_REQUEST, 'exercise_response_invalid', 'The answer does not fit the question', { problem }),
  exerciseDone: (blockId: string) => new ExercisesHttpException(HttpStatus.CONFLICT, 'exercise_done', 'You already answered this exercise correctly', { blockId }),
  attemptsExhausted: (blockId: string, attemptsAllowed: number) =>
    new ExercisesHttpException(HttpStatus.CONFLICT, 'exercise_attempts_exhausted', 'No attempt is left on this exercise', { blockId, attemptsAllowed }),
};
