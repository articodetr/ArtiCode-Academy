// TEST-383 — «مكتبة المناهج» (MOD-22): the office's list of books with its review actions, the coverage of the taught
// subjects and the import of a book from an approved source as a draft linked to its own grade. Every request is
// mocked by method and path; the assertions are on what is sent and on what the server's answers show.
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { ar } from '../i18n/ar'
import { jsonResponse, mockFetch } from '../test/http'
import { BOOK_IDS, CATALOG_SOURCE, ISLAMIC_SUBJECT_ID, QURAN_TITLE, makeBook, makeCatalogEntry, makeCoverageRow } from '../test/library'
import { makeAuth, makeUser, renderWithProviders } from '../test/render'
import { GRADE_ID, SCHOOL_ADMIN_PERMISSIONS, SCHOOL_SUBJECT_ID } from '../test/school'
import { makeSubject, makeSubjectList } from '../test/subjects'
import { LibraryManager } from './LibraryManager'

const l = ar.library

interface Call {
  method: string
  path: string
  body: unknown
}

type Answers = Record<string, unknown | ((body: unknown) => Response | unknown)>

function mockApi(answers: Answers) {
  const calls: Call[] = []
  mockFetch((url, init) => {
    const parsed = new URL(url, 'http://localhost')
    const method = init?.method ?? 'GET'
    const body = init?.body ? JSON.parse(String(init.body)) : undefined
    calls.push({ method, path: `${parsed.pathname}${parsed.search}`, body })
    const answer = answers[`${method} ${parsed.pathname}`]
    if (answer === undefined) return jsonResponse(404, { statusCode: 404, message: `no answer for ${method} ${parsed.pathname}` })
    const value = typeof answer === 'function' ? (answer as (body: unknown) => unknown)(body) : answer
    return value instanceof Response ? value : jsonResponse(200, value)
  })
  return { calls, writes: () => calls.filter((call) => call.method !== 'GET') }
}

const SUBJECTS = makeSubjectList([
  makeSubject({ id: SCHOOL_SUBJECT_ID, code: 'QURAN', name: { ar: 'القرآن الكريم' } }),
  makeSubject({ id: ISLAMIC_SUBJECT_ID, code: 'ISLAMIC', name: { ar: 'التربية الإسلامية' }, sortOrder: 1 }),
])

const render = () => renderWithProviders(<LibraryManager />, { auth: makeAuth({ user: makeUser({ permissions: SCHOOL_ADMIN_PERMISSIONS }) }) })
const confirmIn = async (title: string, ok: string) => {
  const popup = (await screen.findByText(title)).closest('.ant-popover') as HTMLElement
  fireEvent.click(within(popup).getByText(ok).closest('button')!)
}

describe('«مكتبة المناهج» — the books (TEST-383)', () => {
  it('lists a book shared by two subjects and publishes it after a confirmation', async () => {
    let published = false
    const { writes, calls } = mockApi({
      'GET /api/subjects': SUBJECTS,
      'GET /api/library/books': () => ({ items: [makeBook({ status: published ? 'published' : 'draft' })] }),
      [`POST /api/library/books/${BOOK_IDS[0]}/status`]: () => {
        published = true
        return makeBook({ status: 'published' })
      },
    })
    render()
    const title = await screen.findByText(`${QURAN_TITLE} — الجزء 1`)
    const row = title.closest('tr') as HTMLElement
    expect(row).toHaveTextContent('القرآن الكريم · الصف الأول')
    expect(row).toHaveTextContent('التربية الإسلامية · الصف الأول')
    expect(row).toHaveTextContent(l.imported)
    expect(row).toHaveTextContent(l.status.draft)
    fireEvent.click(within(row).getByText(l.actions.publish).closest('button')!)
    await confirmIn(l.confirm.publish, l.actions.publish)
    await waitFor(() => expect(writes()).toEqual([{ method: 'POST', path: `/api/library/books/${BOOK_IDS[0]}/status`, body: { action: 'publish' } }]))
    expect(await screen.findByText(l.status.published)).toBeInTheDocument()
    expect(calls.filter((call) => call.path.startsWith('/api/library/books') && call.method === 'GET').length).toBeGreaterThanOrEqual(2)
  })

  it('never offers to delete a book a lesson uses', async () => {
    mockApi({ 'GET /api/subjects': SUBJECTS, 'GET /api/library/books': { items: [makeBook({ status: 'published', lessonCount: 2 })] } })
    render()
    const row = (await screen.findByText(`${QURAN_TITLE} — الجزء 1`)).closest('tr') as HTMLElement
    expect(row).toHaveTextContent('درسان')
    expect(within(row).getByRole('button', { name: l.actions.delete })).toBeDisabled()
  })

  it('words a refusal of the server', async () => {
    mockApi({
      'GET /api/subjects': SUBJECTS,
      'GET /api/library/books': { items: [makeBook({ fileUrl: null, sourceUrl: null })] },
      [`POST /api/library/books/${BOOK_IDS[0]}/status`]: () => jsonResponse(422, { statusCode: 422, code: 'book_not_publishable', message: 'x' }),
    })
    render()
    const row = (await screen.findByText(`${QURAN_TITLE} — الجزء 1`)).closest('tr') as HTMLElement
    fireEvent.click(within(row).getByText(l.actions.publish).closest('button')!)
    await confirmIn(l.confirm.publish, l.actions.publish)
    expect(await screen.findByText(l.errors.book_not_publishable)).toBeInTheDocument()
  })
})

describe('«مكتبة المناهج» — coverage and import (TEST-383)', () => {
  it('shows a taught subject without an approved book as missing', async () => {
    mockApi({
      'GET /api/subjects': SUBJECTS,
      'GET /api/library/books': { items: [] },
      'GET /api/library/coverage': {
        items: [
          makeCoverageRow(),
          makeCoverageRow({ subject: { id: 'national', name: { ar: 'التربية الوطنية' } }, coveredSections: 0, publishedBooks: 0, status: 'missing' }),
        ],
      },
    })
    render()
    await screen.findByText(l.empty)
    fireEvent.click(screen.getByText(l.sections.coverage))
    const missing = (await screen.findByText('التربية الوطنية')).closest('tr') as HTMLElement
    expect(missing).toHaveTextContent(l.coverage.status.missing)
    expect(missing).toHaveTextContent('0 من 2')
    expect(screen.getByText(l.coverage.status.covered)).toBeInTheDocument()
  })

  it('imports a book as a draft linked to both matched subjects of its own grade', async () => {
    const { writes } = mockApi({
      'GET /api/subjects': SUBJECTS,
      'GET /api/library/books': { items: [] },
      'GET /api/library/catalog': {
        sources: [CATALOG_SOURCE],
        items: [
          makeCatalogEntry(),
          makeCatalogEntry({ key: 'meoh:g5:national:1', title: { ar: 'التربية الوطنية — الصف الخامس', en: 'National Education — Grade 5' }, grade: { number: 5, name: { ar: 'الصف الخامس', en: 'Grade 5' }, match: null }, subjects: [{ key: 'national', label: 'التربية الوطنية', match: null }] }),
        ],
      },
      'POST /api/library/catalog/import': () => makeBook(),
    })
    render()
    await screen.findByText(l.empty)
    fireEvent.click(screen.getByText(l.sections.catalog))
    expect(await screen.findByText(`حقوق الاستخدام: ${CATALOG_SOURCE.rightsNote}`)).toBeInTheDocument()
    const row = (await screen.findByText(`${QURAN_TITLE} — الصف الأول — الجزء الأول`)).closest('tr') as HTMLElement
    // A grade the school does not have is hidden until asked for, and never importable.
    expect(screen.queryByText('التربية الوطنية — الصف الخامس')).not.toBeInTheDocument()
    fireEvent.click(within(row).getByText(l.actions.import).closest('button')!)
    await waitFor(() =>
      expect(writes()).toEqual([
        {
          method: 'POST',
          path: '/api/library/catalog/import',
          body: { key: 'meoh:g1:quran-islamic:1', links: [{ subjectId: SCHOOL_SUBJECT_ID, gradeId: GRADE_ID }, { subjectId: ISLAMIC_SUBJECT_ID, gradeId: GRADE_ID }] },
        },
      ]),
    )
    expect(await screen.findByText(l.catalog.imported)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('switch', { name: l.catalog.onlyMatchedGrades }))
    const other = (await screen.findByText('التربية الوطنية — الصف الخامس')).closest('tr') as HTMLElement
    expect(other).toHaveTextContent(l.catalog.noGrade)
    expect(within(other).getByText(l.actions.import).closest('button')).toBeDisabled()
  })

  it('shows an entry already imported with its state instead of the button', async () => {
    mockApi({
      'GET /api/subjects': SUBJECTS,
      'GET /api/library/books': { items: [] },
      'GET /api/library/catalog': { sources: [CATALOG_SOURCE], items: [makeCatalogEntry({ imported: { bookId: BOOK_IDS[0], status: 'published' } })] },
    })
    render()
    await screen.findByText(l.empty)
    fireEvent.click(screen.getByText(l.sections.catalog))
    const row = (await screen.findByText(`${QURAN_TITLE} — الصف الأول — الجزء الأول`)).closest('tr') as HTMLElement
    expect(row).toHaveTextContent('مستورد (منشور)')
    expect(within(row).queryByText(l.actions.import)).not.toBeInTheDocument()
  })
})
