// TEST-383 — «كتب الدرس» (MOD-22): the authors pick the published books of their subject in their grade (API-360) and
// save the lesson's whole list in ONE request (API-361); the page checks run before any request.
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { CourseBooks, LessonBook } from '../api/library'
import { ar } from '../i18n/ar'
import { COURSE_ID } from '../test/courses'
import { ITEM_IDS, makeCurriculumItem } from '../test/curriculum'
import { jsonResponse, mockFetch } from '../test/http'
import { BOOK_IDS, QURAN_TITLE, makeAvailableBook, makeLessonBook } from '../test/library'
import { makeAuth, makeUser, renderWithProviders } from '../test/render'
import { GRADE_ID, SCHOOL_SUBJECT_ID, SECTION_ID } from '../test/school'
import { LessonBooksModal } from './LessonBooksModal'

const l = ar.library.lessonBooks
const BOOKS_PATH = `/api/courses/${COURSE_ID}/curriculum/books`
const ITEM_BOOKS_PATH = `/api/courses/${COURSE_ID}/curriculum/items/${ITEM_IDS[0]}/books`
const SCHOOL = { subjectId: SCHOOL_SUBJECT_ID, gradeId: GRADE_ID, sectionId: SECTION_ID }

interface Call {
  method: string
  path: string
  body: unknown
}

function mockApi(available: CourseBooks, save: (body: unknown) => Response = (body) => jsonResponse(200, { itemId: ITEM_IDS[0], books: savedOf(body) })) {
  const calls: Call[] = []
  mockFetch((url, init) => {
    const path = new URL(url, 'http://localhost').pathname
    const method = init?.method ?? 'GET'
    const body = init?.body ? JSON.parse(String(init.body)) : undefined
    calls.push({ method, path, body })
    if (method === 'GET' && path === BOOKS_PATH) return jsonResponse(200, available)
    if (method === 'PUT' && path === ITEM_BOOKS_PATH) return save(body)
    return jsonResponse(404, { statusCode: 404, message: `no answer for ${method} ${path}` })
  })
  return { calls, puts: () => calls.filter((call) => call.method === 'PUT') }
}

function savedOf(body: unknown): LessonBook[] {
  const books = (body as { books: { bookId: string; unit: string | null; pageFrom: number | null; pageTo: number | null; visibleToLearners: boolean }[] }).books
  return books.map((book, index) => makeLessonBook({ id: `saved-${index}`, ...book }))
}

function open(item = makeCurriculumItem(), onSaved = vi.fn()) {
  renderWithProviders(<LessonBooksModal courseId={COURSE_ID} item={item} title="الدرس الأول" onSaved={onSaved} onClose={vi.fn()} />, {
    auth: makeAuth({ user: makeUser({ permissions: ['courses.read'] }) }),
  })
  return onSaved
}

const dialog = async () => (await screen.findByText(`${l.title} — الدرس الأول`)).closest('[role="dialog"]') as HTMLElement
const pick = async (row: HTMLElement, label: string) => {
  fireEvent.mouseDown(within(row).getByRole('combobox'))
  const option = await waitFor(() => {
    const found = [...document.querySelectorAll('.ant-select-item-option-content')].find((node) => node.textContent === label)
    if (!found) throw new Error(`no option ${label}`)
    return found
  })
  fireEvent.click(option)
}
const saveButton = (modal: HTMLElement) => within(modal).getByText(l.save).closest('button')!

describe('«كتب الدرس» (TEST-383)', () => {
  it('adds a published book with its unit and pages and saves the whole list once', async () => {
    const { puts } = mockApi({ courseId: COURSE_ID, school: SCHOOL, books: [makeAvailableBook()] })
    const onSaved = open()
    const modal = await dialog()
    await within(modal).findByText(l.intro)
    fireEvent.click(within(modal).getByText(l.add).closest('button')!)
    const row = within(modal).getByTestId('lesson-book-row')
    await pick(row, `${QURAN_TITLE} — الجزء 1`)
    fireEvent.change(within(row).getByRole('textbox', { name: l.unit }), { target: { value: '  الوحدة الثانية  ' } })
    fireEvent.change(within(row).getByRole('spinbutton', { name: l.pageFrom }), { target: { value: '12' } })
    fireEvent.change(within(row).getByRole('spinbutton', { name: l.pageTo }), { target: { value: '15' } })
    fireEvent.click(saveButton(modal))
    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1))
    expect(puts()).toEqual([{ method: 'PUT', path: ITEM_BOOKS_PATH, body: { books: [{ bookId: BOOK_IDS[0], unit: 'الوحدة الثانية', pageFrom: 12, pageTo: 15, visibleToLearners: true }] } }])
    expect(onSaved.mock.calls[0][0]).toHaveLength(1)
  })

  it('refuses a range that runs backwards and a row without a book before any request', async () => {
    const { puts } = mockApi({ courseId: COURSE_ID, school: SCHOOL, books: [makeAvailableBook()] })
    open(makeCurriculumItem({ books: [makeLessonBook({ pageFrom: 9, pageTo: 5 })] }))
    const modal = await dialog()
    await within(modal).findByText(l.intro)
    fireEvent.click(within(modal).getByText(l.add).closest('button')!)
    fireEvent.click(saveButton(modal))
    expect(await within(modal).findByText(l.pagesOrder)).toBeInTheDocument()
    expect(within(modal).getByText(ar.library.form.required)).toBeInTheDocument()
    expect(puts()).toHaveLength(0)
  })

  it('removes the last book and saves an empty list (the lesson itself is untouched)', async () => {
    const { puts } = mockApi({ courseId: COURSE_ID, school: SCHOOL, books: [makeAvailableBook()] })
    const onSaved = open(makeCurriculumItem({ books: [makeLessonBook()] }))
    const modal = await dialog()
    await within(modal).findByText(l.intro)
    fireEvent.click(within(modal).getByRole('button', { name: new RegExp(`${l.remove} 1`) }))
    fireEvent.click(saveButton(modal))
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith([]))
    expect(puts().map((call) => call.body)).toEqual([{ books: [] }])
  })

  it('keeps a book the office unpublished on its row and marks it', async () => {
    mockApi({ courseId: COURSE_ID, school: SCHOOL, books: [] })
    open(makeCurriculumItem({ books: [makeLessonBook({ status: 'draft' })] }))
    const modal = await dialog()
    await within(modal).findByText(l.intro)
    expect(within(modal).getByTestId('lesson-book-row')).toHaveTextContent(l.notPublished)
    expect(within(modal).queryByText(l.noBooks)).not.toBeInTheDocument()
  })

  it('says when no published book exists for the subject in the grade', async () => {
    mockApi({ courseId: COURSE_ID, school: SCHOOL, books: [] })
    open()
    const modal = await dialog()
    expect(await within(modal).findByText(l.noBooks)).toBeInTheDocument()
    expect(within(modal).getByText(l.add).closest('button')).toBeDisabled()
  })

  it('explains that a catalog course has no books and sends nothing', async () => {
    const { puts } = mockApi({ courseId: COURSE_ID, school: null, books: [] })
    open()
    const modal = await dialog()
    expect(await within(modal).findByText(l.noSchool)).toBeInTheDocument()
    expect(saveButton(modal)).toBeDisabled()
    expect(puts()).toHaveLength(0)
  })

  it('words a refusal of the server and keeps the rows', async () => {
    mockApi({ courseId: COURSE_ID, school: SCHOOL, books: [makeAvailableBook()] }, () =>
      jsonResponse(422, { statusCode: 422, code: 'pages_out_of_range', message: 'pages_out_of_range', bookId: BOOK_IDS[0], pageCount: 98 }),
    )
    const onSaved = open(makeCurriculumItem({ books: [makeLessonBook({ pageFrom: 120, pageTo: null })] }))
    const modal = await dialog()
    await within(modal).findByText(l.intro)
    fireEvent.click(saveButton(modal))
    expect(await within(modal).findByText(ar.library.errors.pages_out_of_range)).toBeInTheDocument()
    expect(onSaved).not.toHaveBeenCalled()
    expect(within(modal).getByTestId('lesson-book-row')).toBeInTheDocument()
  })
})
