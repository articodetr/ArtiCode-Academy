// TEST-383 — «الكتاب المدرسي» on a learner's lesson (MOD-22): the books the server shows to learners (API-231), each
// with its unit, pages and edition and a link that opens the file at its source in a new tab. Nothing else changes.
import { fireEvent, screen, within } from '@testing-library/react'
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
    render([{ title: { ar: QURAN_TITLE }, part: 2, edition: '2023', unit: 'سورة الفاتحة', pageFrom: 5, pageTo: 9, instructions: null, url: 'https://drive.google.com/file/d/book-2/view' }])
    const section = screen.getByText(ar.library.learner.section).closest('section') as HTMLElement
    expect(within(section).getByText(`${QURAN_TITLE} — الجزء 2`)).toBeInTheDocument()
    expect(section).toHaveTextContent('الوحدة: سورة الفاتحة · الصفحات 5–9 · الطبعة: 2023')
    const link = within(section).getByText(ar.library.actions.open).closest('a') as HTMLAnchorElement
    expect(link.href).toBe('https://drive.google.com/file/d/book-2/view')
    expect(link.target).toBe('_blank')
    expect(link.rel).toBe('noopener noreferrer')
  })

  it('names a book without pages and never links an unsafe address', () => {
    render([{ title: { ar: 'التربية الوطنية' }, part: null, edition: null, unit: null, pageFrom: null, pageTo: null, instructions: null, url: 'http://example.com/book.pdf' }])
    const section = screen.getByText(ar.library.learner.section).closest('section') as HTMLElement
    expect(within(section).getByText('التربية الوطنية')).toBeInTheDocument()
    expect(within(section).queryByText(ar.library.actions.open)).not.toBeInTheDocument()
  })

  it('TSK-090: shows the teacher’s reading instructions and reads the part inside the page', () => {
    const url = 'https://drive.google.com/file/d/1561K7AwfpcwyNutsEk5o65IbR6m7yD7c/view'
    render([{ title: { ar: QURAN_TITLE }, part: 1, edition: null, unit: 'قصار السور', pageFrom: 5, pageTo: 7, instructions: 'اقرأ سورة الإخلاص ثلاث مرات.', url }])
    const section = screen.getByText(ar.library.learner.section).closest('section') as HTMLElement
    expect(section).toHaveTextContent('اقرأ سورة الإخلاص ثلاث مرات.')
    fireEvent.click(within(section).getByText(ar.library.reader.read).closest('button')!)
    const reader = screen.getByText(ar.library.reader.driveHint.replace('{{pages}}', 'الصفحات 5–7')).closest('[role="dialog"]') as HTMLElement
    expect((reader.querySelector('iframe') as HTMLIFrameElement).src).toBe('https://drive.google.com/file/d/1561K7AwfpcwyNutsEk5o65IbR6m7yD7c/preview')
    expect(within(reader).getByTestId('book-reader-instructions')).toHaveTextContent('اقرأ سورة الإخلاص ثلاث مرات.')
  })

  it('offers no reader for a link that cannot be embedded', () => {
    render([{ title: { ar: QURAN_TITLE }, part: 1, edition: null, unit: null, pageFrom: null, pageTo: null, instructions: null, url: 'https://meoh.gov.ye/services/subjects' }])
    const section = screen.getByText(ar.library.learner.section).closest('section') as HTMLElement
    expect(within(section).queryByText(ar.library.reader.read)).toBeNull()
    expect(within(section).getByText(ar.library.actions.open)).toBeInTheDocument()
  })

  it('shows no textbook section for a lesson without a book', () => {
    render([])
    expect(screen.queryByText(ar.library.learner.section)).not.toBeInTheDocument()
    render(undefined)
    expect(screen.queryByText(ar.library.learner.section)).not.toBeInTheDocument()
  })
})
