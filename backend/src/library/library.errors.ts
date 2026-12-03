// Error vocabulary of MOD-22 (the curriculum library). Same shape as the school's: the body is
// `{ statusCode, error, code, message, ...details }` and the frontend maps the stable `code` to a localized
// message. A detail is never named `code`. A grade, section or subject that does not exist answers with the school
// dictionary (school.errors.ts: grade_not_found, section_not_found, subject_not_found).
//
//   book_not_found           404 — no library book with this id ({ bookId })
//   catalog_entry_not_found  404 — no entry of the approved sources with this key ({ key })
//   book_already_imported    409 — the entry was imported already ({ key, bookId })
//   book_not_publishable     409 — a book is published only with its file or its source page ({ missing })
//   invalid_transition       409 — the action does not apply in the book's state ({ from, action, allowed })
//   book_in_use              409 — a book a lesson is taught from is archived, never deleted ({ lessonCount })
//   links_invalid            400 — the same subject, grade and section named twice ({ duplicates })
//   section_not_in_grade     422 — a link's section belongs to another grade ({ sectionId, gradeId })
//   grade_mismatch           422 — an imported book is linked to its own grade only ({ gradeId, grade })
//   book_not_available       422 — a lesson takes published books of its own subject, grade and section ({ bookIds })
//   lesson_books_invalid     400 — the pages of a lesson's books do not hold together ({ problems })
//   pages_out_of_range       422 — a page beyond the book's page count ({ pages: [{ index, bookId, pageCount }] })
//   nothing_to_update        400 — PATCH body without any field
import { HttpException, HttpStatus } from '@nestjs/common';
import { STATUS_CODES } from 'node:http';
import type { BookAction, BookStatus } from './library.policy.js';
import type { BookLinkTarget } from './library.policy.js';

export const LIBRARY_ERROR_CODES = [
  'book_not_found',
  'catalog_entry_not_found',
  'book_already_imported',
  'book_not_publishable',
  'invalid_transition',
  'book_in_use',
  'links_invalid',
  'section_not_in_grade',
  'grade_mismatch',
  'book_not_available',
  'lesson_books_invalid',
  'pages_out_of_range',
  'nothing_to_update',
] as const;

export type LibraryErrorCode = (typeof LIBRARY_ERROR_CODES)[number];

/** HttpException whose body is `{ statusCode, error, code, message, ...details }`. */
export class LibraryHttpException extends HttpException {
  readonly code: LibraryErrorCode;

  constructor(status: HttpStatus, code: LibraryErrorCode, message: string, details: Record<string, unknown> = {}) {
    super({ statusCode: status, error: STATUS_CODES[status] ?? 'Error', code, message, ...details }, status);
    this.code = code;
  }
}

export const libraryError = {
  bookNotFound: (bookId: string) => new LibraryHttpException(HttpStatus.NOT_FOUND, 'book_not_found', 'No library book with this id', { bookId }),
  catalogEntryNotFound: (key: string) => new LibraryHttpException(HttpStatus.NOT_FOUND, 'catalog_entry_not_found', 'No entry of the approved sources with this key', { key }),
  bookAlreadyImported: (key: string, bookId: string | null) =>
    new LibraryHttpException(HttpStatus.CONFLICT, 'book_already_imported', 'This book was imported already', { key, bookId }),
  bookNotPublishable: (missing: readonly string[]) =>
    new LibraryHttpException(HttpStatus.CONFLICT, 'book_not_publishable', 'A book is published with its file or its source page', { missing: [...missing] }),
  invalidTransition: (from: BookStatus, action: BookAction, allowed: readonly BookAction[]) =>
    new LibraryHttpException(HttpStatus.CONFLICT, 'invalid_transition', `A ${from} book cannot be given the action ${action}`, { from, action, allowed: [...allowed] }),
  bookInUse: (lessonCount: number) =>
    new LibraryHttpException(HttpStatus.CONFLICT, 'book_in_use', 'Lessons are taught from this book: archive it instead', { lessonCount }),
  linksInvalid: (duplicates: readonly BookLinkTarget[]) =>
    new LibraryHttpException(HttpStatus.BAD_REQUEST, 'links_invalid', 'A subject, grade and section are named more than once', {
      duplicates: duplicates.map((link) => ({ ...link })),
    }),
  sectionNotInGrade: (sectionId: string, gradeId: string) =>
    new LibraryHttpException(HttpStatus.UNPROCESSABLE_ENTITY, 'section_not_in_grade', 'The section belongs to another grade', { sectionId, gradeId }),
  gradeMismatch: (gradeId: string, grade: number) =>
    new LibraryHttpException(HttpStatus.UNPROCESSABLE_ENTITY, 'grade_mismatch', 'An imported book is linked to the grade it is written for only', { gradeId, grade }),
  bookNotAvailable: (bookIds: readonly string[]) =>
    new LibraryHttpException(HttpStatus.UNPROCESSABLE_ENTITY, 'book_not_available', 'A lesson takes the published books of its own subject, grade and section', {
      bookIds: [...bookIds],
    }),
  lessonBooksInvalid: (problems: readonly string[]) =>
    new LibraryHttpException(HttpStatus.BAD_REQUEST, 'lesson_books_invalid', 'The books of the lesson do not hold together', { problems: [...problems] }),
  pagesOutOfRange: (pages: ReadonlyArray<{ index: number; bookId: string; pageCount: number }>) =>
    new LibraryHttpException(HttpStatus.UNPROCESSABLE_ENTITY, 'pages_out_of_range', 'A page lies beyond the book’s page count', { pages: pages.map((page) => ({ ...page })) }),
  nothingToUpdate: () => new LibraryHttpException(HttpStatus.BAD_REQUEST, 'nothing_to_update', 'The request body contains no field to update'),
};
