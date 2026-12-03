// TEST-383 — the small rules of the library screens (MOD-22): the review states, the pages check of a lesson's book,
// the https check, the worded labels and failures, and the list path of API-350.
import type { TFunction } from 'i18next'
import { describe, expect, it } from 'vitest'
import { libraryBooksPath } from '../api/library'
import { ApiError } from '../api/client'
import i18n from '../i18n'
import { allowedBookActions } from './library.actions'
import { bookLabel, isHttpsLink, lessonPagesProblem, libraryFailureMessage, pagesLabel } from './library.format'

const t = ((key: string, options?: Record<string, unknown>) => i18n.t(key, options)) as TFunction
const apiError = (status: number, body: Record<string, unknown>) => new ApiError(status, String(body.message ?? 'x'), body)

describe('allowedBookActions (a mirror of the backend)', () => {
  it('offers each state its own moves in a stable order', () => {
    expect(allowedBookActions('draft')).toEqual(['publish', 'archive'])
    expect(allowedBookActions('published')).toEqual(['unpublish', 'archive'])
    expect(allowedBookActions('archived')).toEqual(['restore'])
  })
})

describe('lessonPagesProblem', () => {
  it('accepts no pages, one page and an ordered range', () => {
    expect(lessonPagesProblem(null, null)).toBeNull()
    expect(lessonPagesProblem(undefined, undefined)).toBeNull()
    expect(lessonPagesProblem(5, null)).toBeNull()
    expect(lessonPagesProblem(5, 5)).toBeNull()
    expect(lessonPagesProblem(5, 9)).toBeNull()
  })

  it('refuses a last page without a first one and a range that runs backwards', () => {
    expect(lessonPagesProblem(null, 9)).toBe('pagesNeedFrom')
    expect(lessonPagesProblem(9, 5)).toBe('pagesOrder')
  })
})

describe('isHttpsLink', () => {
  it('accepts an absolute https link only', () => {
    expect(isHttpsLink('https://drive.google.com/file/d/abc/view')).toBe(true)
    expect(isHttpsLink('http://example.com/book.pdf')).toBe(false)
    expect(isHttpsLink('https://localhost/book.pdf')).toBe(false)
    expect(isHttpsLink('https://example.com/a b')).toBe(false)
    expect(isHttpsLink('example.com/book.pdf')).toBe(false)
    expect(isHttpsLink('')).toBe(false)
  })
})

describe('the worded labels', () => {
  it('names a book with its part', () => {
    expect(bookLabel({ title: { ar: 'القرآن الكريم والتربية الإسلامية', en: 'Quran' }, part: 2 }, 'ar', t)).toBe('القرآن الكريم والتربية الإسلامية — الجزء 2')
    expect(bookLabel({ title: { ar: 'التربية الوطنية', en: 'National Education' }, part: null }, 'en', t)).toBe('National Education')
  })

  it('words one page and a range of pages', () => {
    expect(pagesLabel(null, null, t)).toBeNull()
    expect(pagesLabel(5, null, t)).toBe('الصفحة 5')
    expect(pagesLabel(5, 5, t)).toBe('الصفحة 5')
    expect(pagesLabel(5, 9, t)).toBe('الصفحات 5–9')
  })

  it('words a known code and falls back for anything else', () => {
    expect(libraryFailureMessage(apiError(409, { code: 'book_in_use', lessonCount: 2 }), t)).toBe('تستخدم الدروس هذا الكتاب، فلا يُحذف. أرشفه بدلاً من ذلك.')
    expect(libraryFailureMessage(apiError(422, { code: 'grade_mismatch' }), t)).toBe('يُربط الكتاب المستورد بالصف الذي كُتب له فقط.')
    expect(libraryFailureMessage(apiError(500, { code: 'something_else' }), t)).toBe('تعذّر إتمام العملية. حاول مرة أخرى.')
    expect(libraryFailureMessage(new Error('network'), t)).toBe('تعذّر إتمام العملية. حاول مرة أخرى.')
  })
})

describe('libraryBooksPath (API-350)', () => {
  it('sends only the filters that are set, the search trimmed', () => {
    expect(libraryBooksPath()).toBe('/api/library/books')
    expect(libraryBooksPath({ status: 'draft', subjectId: 's1', q: '  القرآن  ' })).toBe(`/api/library/books?status=draft&subjectId=s1&q=${encodeURIComponent('القرآن')}`)
    expect(libraryBooksPath({ q: '   ' })).toBe('/api/library/books')
  })
})
