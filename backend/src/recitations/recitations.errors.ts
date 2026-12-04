// TSK-094 — the error dictionary of the recitations. Every error carries a stable `code`.
//
//   recitation_type_unsupported 415 — the Content-Type is not a recording type { contentTypes }
//   recitation_too_large        413 — the recording is larger than accepted { maxBytes }
//   recitation_invalid          400 — empty, the bytes are not the declared type, or a bad length { reason }
//   recitation_not_accepted     409 — the lesson takes no recitation
//   recitation_not_active       409 — the caller's enrollment in the course is not active (a completed course is read only)
//   recitation_pending          409 — a recitation of this lesson still waits for review { recitationId }
//   recitation_not_found        404 — no recitation the caller may see with this id
//   recitation_not_pending      409 — the recitation was already reviewed or returned { status }
//   recitation_review_invalid   400 — the review lacks a rating or a comment { problem }
//   recitation_range_invalid    416 — the Range lies outside the recording { size }
import { HttpException, HttpStatus } from '@nestjs/common';
import { STATUS_CODES } from 'node:http';
import type { RecitationStatus } from '../generated/prisma/client.js';
import type { ReviewProblem } from './recitations.rules.js';

export const RECITATION_ERROR_CODES = [
  'recitation_type_unsupported',
  'recitation_too_large',
  'recitation_invalid',
  'recitation_not_accepted',
  'recitation_not_active',
  'recitation_pending',
  'recitation_not_found',
  'recitation_not_pending',
  'recitation_review_invalid',
  'recitation_range_invalid',
] as const;

export type RecitationErrorCode = (typeof RECITATION_ERROR_CODES)[number];

export type RecitationInvalidReason = 'empty' | 'type_mismatch' | 'duration';

/** HttpException whose body is `{ statusCode, error, code, message, ...details }`. */
export class RecitationHttpException extends HttpException {
  readonly code: RecitationErrorCode;

  constructor(status: HttpStatus, code: RecitationErrorCode, message: string, details: Record<string, unknown> = {}) {
    super({ statusCode: status, error: STATUS_CODES[status] ?? 'Error', code, message, ...details }, status);
    this.code = code;
  }
}

export const recitationError = {
  typeUnsupported: (contentTypes: readonly string[]) =>
    new RecitationHttpException(HttpStatus.UNSUPPORTED_MEDIA_TYPE, 'recitation_type_unsupported', 'This recording type is not accepted', { contentTypes: [...contentTypes] }),
  tooLarge: (maxBytes: number) => new RecitationHttpException(HttpStatus.PAYLOAD_TOO_LARGE, 'recitation_too_large', 'The recording is larger than accepted', { maxBytes }),
  invalid: (reason: RecitationInvalidReason) => new RecitationHttpException(HttpStatus.BAD_REQUEST, 'recitation_invalid', 'The recording is not valid', { reason }),
  notAccepted: (itemId: string) => new RecitationHttpException(HttpStatus.CONFLICT, 'recitation_not_accepted', 'This lesson takes no recitation', { itemId }),
  notActive: (itemId: string) => new RecitationHttpException(HttpStatus.CONFLICT, 'recitation_not_active', 'Only an active enrollment sends a recitation', { itemId }),
  pending: (recitationId: string | null) =>
    new RecitationHttpException(HttpStatus.CONFLICT, 'recitation_pending', 'A recitation of this lesson still waits for review', { recitationId }),
  notFound: () => new RecitationHttpException(HttpStatus.NOT_FOUND, 'recitation_not_found', 'No such recitation'),
  notPending: (status: RecitationStatus) => new RecitationHttpException(HttpStatus.CONFLICT, 'recitation_not_pending', 'The recitation was already reviewed', { status }),
  reviewInvalid: (problem: ReviewProblem) => new RecitationHttpException(HttpStatus.BAD_REQUEST, 'recitation_review_invalid', 'The review is not complete', { problem }),
  rangeInvalid: (size: number) =>
    new RecitationHttpException(HttpStatus.REQUESTED_RANGE_NOT_SATISFIABLE, 'recitation_range_invalid', 'The requested range is outside the recording', { size }),
};
