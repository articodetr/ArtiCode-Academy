// MOD-22 — the small rules of the library screens: how a book, its pages and a failure are worded, and the checks
// the forms run before a request (mirrors of backend/src/library/library.policy.ts and library.dto.ts — keep them in
// sync). Every value shown is the server's.
import type { TFunction } from 'i18next'
import { ApiError } from '../api/client'
import type { LocalizedLabel } from '../api/users'
import type { Language } from '../i18n/language'
import { localizedLabel } from '../users/users.format'

/** «عنوان — الجزء 2». */
export function bookLabel(book: { title: LocalizedLabel; part: number | null }, language: Language, t: TFunction): string {
  const title = localizedLabel(book.title, language)
  return book.part === null ? title : `${title} — ${t('library.part', { part: book.part })}`
}

/** «الصفحة 5» / «الصفحات 5–9», or null without a page. */
export function pagesLabel(pageFrom: number | null, pageTo: number | null, t: TFunction): string | null {
  if (pageFrom === null) return null
  if (pageTo === null || pageTo === pageFrom) return t('library.learner.page', { from: pageFrom })
  return t('library.learner.pages', { from: pageFrom, to: pageTo })
}

/** The problems of a lesson's pages, as lessonBookProblems() of the server words them (one per row). */
export function lessonPagesProblem(pageFrom: number | null | undefined, pageTo: number | null | undefined): 'pagesNeedFrom' | 'pagesOrder' | null {
  const from = pageFrom ?? null
  const to = pageTo ?? null
  if (to !== null && from === null) return 'pagesNeedFrom'
  if (to !== null && from !== null && to < from) return 'pagesOrder'
  return null
}

/** True for an absolute https URL (the server's IsUrl with https only, and the CHECK). */
export function isHttpsLink(value: string): boolean {
  if (!/^https:\/\/\S+$/.test(value)) return false
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && url.hostname.includes('.')
  } catch {
    return false
  }
}

const KNOWN_CODES = new Set([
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
  'subject_not_found',
  'grade_not_found',
  'section_not_found',
  'permission_denied',
])

/** The worded message of a failure of the library's routes. */
export function libraryFailureMessage(error: unknown, t: TFunction): string {
  if (error instanceof ApiError && error.code && KNOWN_CODES.has(error.code)) return t(`library.errors.${error.code}`)
  return t('library.errors.generic')
}
