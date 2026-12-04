// Lesson files (TSK-092): the error dictionary of the upload (API-370) and the
// public file route (API-371). Every error carries a stable `code`.
//
//   media_type_unsupported   415  — the Content-Type is not a lesson file type { contentTypes }
//   media_too_large          413  — the file is larger than its type allows { contentType, maxBytes }
//   media_invalid            400  — empty, or the bytes are not the declared type { reason }
//   media_quota_exceeded     413  — the academy's uploaded files would pass the total { usedBytes, maxBytes }
//   media_not_found          404  — no stored lesson file with this name
//   media_range_invalid      416  — the Range lies outside the file { size }
//   media_storage_unavailable 503 — the file could not be stored
import { HttpException, HttpStatus } from '@nestjs/common';
import { STATUS_CODES } from 'node:http';

export const MEDIA_ERROR_CODES = [
  'media_type_unsupported',
  'media_too_large',
  'media_invalid',
  'media_quota_exceeded',
  'media_not_found',
  'media_range_invalid',
  'media_storage_unavailable',
] as const;

export type MediaErrorCode = (typeof MEDIA_ERROR_CODES)[number];

export type MediaInvalidReason = 'empty' | 'type_mismatch' | 'corrupt' | 'dimensions';

/** HttpException whose body is `{ statusCode, error, code, message, ...details }`. */
export class MediaHttpException extends HttpException {
  readonly code: MediaErrorCode;

  constructor(status: HttpStatus, code: MediaErrorCode, message: string, details: Record<string, unknown> = {}) {
    super({ statusCode: status, error: STATUS_CODES[status] ?? 'Error', code, message, ...details }, status);
    this.code = code;
  }
}

export const mediaError = {
  typeUnsupported: (contentTypes: readonly string[]) =>
    new MediaHttpException(HttpStatus.UNSUPPORTED_MEDIA_TYPE, 'media_type_unsupported', 'This file type cannot be uploaded', { contentTypes: [...contentTypes] }),
  tooLarge: (contentType: string | null, maxBytes: number) =>
    new MediaHttpException(HttpStatus.PAYLOAD_TOO_LARGE, 'media_too_large', 'The file is larger than the accepted maximum', { contentType, maxBytes }),
  invalid: (reason: MediaInvalidReason) => new MediaHttpException(HttpStatus.BAD_REQUEST, 'media_invalid', 'The file is not a valid file of its type', { reason }),
  quotaExceeded: (usedBytes: number, maxBytes: number) =>
    new MediaHttpException(HttpStatus.PAYLOAD_TOO_LARGE, 'media_quota_exceeded', 'The academy has no room left for uploaded files', { usedBytes, maxBytes }),
  notFound: () => new MediaHttpException(HttpStatus.NOT_FOUND, 'media_not_found', 'No such file'),
  rangeInvalid: (size: number) => new MediaHttpException(HttpStatus.REQUESTED_RANGE_NOT_SATISFIABLE, 'media_range_invalid', 'The requested range is outside the file', { size }),
  storageUnavailable: () => new MediaHttpException(HttpStatus.SERVICE_UNAVAILABLE, 'media_storage_unavailable', 'The file could not be stored'),
};
