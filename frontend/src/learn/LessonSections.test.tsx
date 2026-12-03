// TEST-383 — «الكتاب المدرسي» on a learner's lesson (MOD-22): the books the server shows to learners (API-231), each
// with its unit, pages and edition and a link that opens the file at its source in a new tab. Nothing else changes.
import { screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { LearningItem } from '../api/learning'
import { ar } from '../i18n/ar'
import { QURAN_TITLE } from '../test/library'
import { makeAuth, makeUser, renderWithProviders } from '../test/render'
import { makeItem } from './learn.fixtures'
import { LessonSections } from './LessonSections'

const render = (books: LearningItem['books']) =>
  renderWithProviders(<LessonSections item={makeItem('i1', { books })} examZone={undefined} />, { auth: makeAuth({ user: makeUser({ permissions: [] }) }) })

describe('«الكتاب المدرسي» (TEST-383)', () => {
  it('shows the lesson’s book with its unit, pages and edition and opens it at its source', () => {
    render([{ title: { ar: QURAN_TITLE }, part: 2, edition: '2023', unit: 'سورة الفاتحة', pageFrom: 5, pageTo: 9, url: 'https://drive.google.com/file/d/book-2/view' }])
    const section = screen.getByText(ar.library.learner.section).closest('section') as HTMLElement
    expect(within(section).getByText(`${QURAN_TITLE} — الجزء 2`)).toBeInTheDocument()
    expect(section).toHaveTextContent('الوحدة: سورة الفاتحة · الصفحات 5–9 · الطبعة: 2023')
    const link = within(section).getByText(ar.library.actions.open).closest('a') as HTMLAnchorElement
    expect(link.href).toBe('https://drive.google.com/file/d/book-2/view')
    expect(link.target).toBe('_blank')
    expect(link.rel).toBe('noopener noreferrer')
  })

  it('names a book without pages and never links an unsafe address', () => {
    render([{ title: { ar: 'التربية الوطنية' }, part: null, edition: null, unit: null, pageFrom: null, pageTo: null, url: 'http://example.com/book.pdf' }])
    const section = screen.getByText(ar.library.learner.section).closest('section') as HTMLElement
    expect(within(section).getByText('التربية الوطنية')).toBeInTheDocument()
    expect(within(section).queryByText(ar.library.actions.open)).not.toBeInTheDocument()
  })

  it('shows no textbook section for a lesson without a book', () => {
    render([])
    expect(screen.queryByText(ar.library.learner.section)).not.toBeInTheDocument()
    render(undefined)
    expect(screen.queryByText(ar.library.learner.section)).not.toBeInTheDocument()
  })
})
