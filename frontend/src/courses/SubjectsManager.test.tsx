// PORTAL-04 — the subjects list (since MOD-21 the «المواد الدراسية» tab of «الفصول الدراسية»): the list in order,
// create, the smallest PATCH, the order, delete — refused while a course or a school section uses the subject.
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import type { Subject } from '../api/subjects'
import { ar } from '../i18n/ar'
import { COURSE_MANAGER_PERMISSIONS } from '../test/courses'
import { jsonResponse, mockFetch } from '../test/http'
import { makeAuth, makeUser, renderWithProviders } from '../test/render'
import { SUBJECT_IDS, THREE_SUBJECTS, makeSubject } from '../test/subjects'
import { SubjectsManager } from './SubjectsManager'
import { useSubjects } from './useSubjects'

interface Call {
  method: string
  url: string
  body: unknown
}

const sub = ar.courses.subjects

/** GET serves `current` (re-read on every call); writes answer with `writes(method, url, body)`. */
function mockSubjectsApi(initial: Subject[], writes: (method: string, url: string, body: unknown) => Response) {
  const state = { current: initial }
  const calls: Call[] = []
  mockFetch((url, init) => {
    const method = init?.method ?? 'GET'
    const body = init?.body ? JSON.parse(String(init.body)) : undefined
    calls.push({ method, url, body })
    if (method === 'GET') return jsonResponse(200, { items: state.current })
    return writes(method, url, body)
  })
  return { calls, state }
}

function Harness() {
  const state = useSubjects()
  return <SubjectsManager state={state} />
}

function renderManager() {
  renderWithProviders(<Harness />, { auth: makeAuth({ user: makeUser({ permissions: COURSE_MANAGER_PERMISSIONS }) }), route: '/courses' })
}

function bodyRows() {
  const [, ...rows] = within(screen.getByRole('table')).getAllByRole('row')
  return rows.filter((row) => row.textContent && row.textContent.trim() !== '')
}

const namesOnScreen = () => bodyRows().map((row) => within(row).getByText(/^(البرمجة|الرياضيات|الفنون)$/).textContent)
const writesOf = (calls: Call[]) => calls.filter((call) => call.method !== 'GET')

describe('SubjectsManager (PORTAL-04)', () => {
  it('filters subjects but retains their original ordering actions', async () => {
    const { calls } = mockSubjectsApi(THREE_SUBJECTS(), () => jsonResponse(500, {}))
    renderManager()
    await screen.findByText('الرياضيات')
    await userEvent.type(screen.getByRole('textbox', { name: ar.school.ui.searchSubjects }), 'الرياضيات')
    expect(namesOnScreen()).toEqual(['الرياضيات'])
    expect(screen.getByLabelText(`${sub.moveUp}: الرياضيات`)).toBeEnabled()
    expect(screen.getByLabelText(`${sub.moveDown}: الرياضيات`)).toBeEnabled()
    expect(writesOf(calls)).toEqual([])
  })

  it('lists the subjects from GET /api/subjects in order with their description, state and uses; one in use cannot be deleted', async () => {
    const [prog, math, art] = THREE_SUBJECTS()
    const { calls } = mockSubjectsApi([prog!, { ...math!, description: { ar: 'الأعداد والهندسة' } }, { ...art!, sectionCount: 2 }], () => jsonResponse(500, {}))
    renderManager()

    expect(await screen.findByText('الرياضيات')).toBeInTheDocument()
    expect(calls[0]).toEqual({ method: 'GET', url: '/api/subjects', body: undefined })
    expect(namesOnScreen()).toEqual(['البرمجة', 'الرياضيات', 'الفنون'])
    const rows = bodyRows()
    expect(within(rows[1]!).getByText('الأعداد والهندسة')).toBeInTheDocument()
    expect(within(rows[2]!).getByText(ar.labels.inactive)).toBeInTheDocument()
    // A course uses the first one, two school sections the third (MOD-21).
    expect(screen.getByLabelText(`${sub.delete}: البرمجة`)).toBeDisabled()
    expect(screen.getByLabelText(`${sub.delete}: الرياضيات`)).toBeEnabled()
    expect(screen.getByLabelText(`${sub.delete}: الفنون`)).toBeDisabled()
    expect(screen.getByLabelText(`${sub.moveUp}: البرمجة`)).toBeDisabled()
    expect(screen.getByLabelText(`${sub.moveDown}: الفنون`)).toBeDisabled()
  })

  it('creates a subject from a name and a description (POST without a code) and appends the server row', async () => {
    const created = makeSubject({ id: '0193a000-0000-7000-8000-00000000a009', code: 'SCI', name: { ar: 'العلوم' }, sortOrder: 3, courseCount: 0 })
    const { calls } = mockSubjectsApi(THREE_SUBJECTS(), () => jsonResponse(201, created))
    renderManager()
    await screen.findByText('الرياضيات')

    fireEvent.click(screen.getByText(sub.add).closest('button')!)
    const dialog = (await screen.findByText(sub.createTitle)).closest('[role="dialog"]') as HTMLElement
    // A blank name sends nothing.
    fireEvent.click(within(dialog).getByText(sub.create).closest('button')!)
    expect(await within(dialog).findByText(sub.validation.nameRequired)).toBeInTheDocument()
    await userEvent.type(within(dialog).getByLabelText(sub.fields.name), 'العلوم')
    await userEvent.type(within(dialog).getByLabelText(sub.fields.description), 'الطبيعة')
    fireEvent.click(within(dialog).getByText(sub.create).closest('button')!)

    expect(await screen.findByText('العلوم')).toBeInTheDocument()
    expect(writesOf(calls)).toEqual([{ method: 'POST', url: '/api/subjects', body: { name: { ar: 'العلوم' }, description: { ar: 'الطبيعة' } } }])
    expect(bodyRows()).toHaveLength(4)
    expect(await screen.findByText('تم إنشاء المادة «العلوم»')).toBeInTheDocument()
  })

  it('edits with the smallest PATCH, and sends nothing when the form did not change', async () => {
    const subjects = THREE_SUBJECTS()
    const { calls } = mockSubjectsApi(subjects, (_method, _url, body) => jsonResponse(200, { ...subjects[1]!, ...(body as object), updatedAt: '2026-11-24T12:00:00.000Z' }))
    renderManager()
    await screen.findByText('الرياضيات')

    fireEvent.click(screen.getByLabelText(`${ar.common.edit}: الرياضيات`))
    let dialog = (await screen.findByText('تعديل المادة «الرياضيات»')).closest('[role="dialog"]') as HTMLElement
    const name = within(dialog).getByLabelText(sub.fields.name)
    await userEvent.clear(name)
    await userEvent.type(name, 'الحساب')
    fireEvent.click(within(dialog).getByText(ar.common.save).closest('button')!)
    expect(await screen.findByText(sub.saved)).toBeInTheDocument()
    // The English name the form does not show travels with the new Arabic one.
    expect(writesOf(calls)).toEqual([{ method: 'PATCH', url: `/api/subjects/${SUBJECT_IDS[1]}`, body: { name: { ar: 'الحساب', en: 'Mathematics' } } }])

    fireEvent.click(screen.getByLabelText(`${ar.common.edit}: الفنون`))
    dialog = (await screen.findByText('تعديل المادة «الفنون»')).closest('[role="dialog"]') as HTMLElement
    fireEvent.click(within(dialog).getByText(ar.common.save).closest('button')!)
    expect(await screen.findByText(sub.nothingChanged)).toBeInTheDocument()
    expect(writesOf(calls)).toHaveLength(1)
  })

  it('shows a refusal inside the modal and keeps it open with what was typed', async () => {
    mockSubjectsApi(THREE_SUBJECTS(), () => jsonResponse(403, { statusCode: 403, code: 'permission_denied', missing: ['courses.manage'], message: 'no' }))
    renderManager()
    await screen.findByText('الرياضيات')

    fireEvent.click(screen.getByText(sub.add).closest('button')!)
    const dialog = (await screen.findByText(sub.createTitle)).closest('[role="dialog"]') as HTMLElement
    await userEvent.type(within(dialog).getByLabelText(sub.fields.name), 'العلوم')
    fireEvent.click(within(dialog).getByText(sub.create).closest('button')!)
    expect(await within(dialog).findByRole('alert')).toBeInTheDocument()
    expect(within(dialog).getByLabelText(sub.fields.name)).toHaveValue('العلوم')
  })

  it('moves a subject down by sending the complete new order and shows the order the server returns', async () => {
    const [prog, math, art] = THREE_SUBJECTS()
    const { calls } = mockSubjectsApi([prog!, math!, art!], () => jsonResponse(200, { items: [math!, prog!, art!] }))
    renderManager()
    await screen.findByText('الرياضيات')

    fireEvent.click(screen.getByLabelText(`${sub.moveDown}: البرمجة`))
    await waitFor(() => expect(writesOf(calls)).toEqual([{ method: 'PUT', url: '/api/subjects/order', body: { subjectIds: [SUBJECT_IDS[1], SUBJECT_IDS[0], SUBJECT_IDS[2]] } }]))
    await waitFor(() => expect(namesOnScreen()).toEqual(['الرياضيات', 'البرمجة', 'الفنون']))
    expect(await screen.findByText(sub.reordered)).toBeInTheDocument()
  })

  it('deletes an unused subject after confirmation and drops its row', async () => {
    const { calls } = mockSubjectsApi(THREE_SUBJECTS(), () => jsonResponse(204))
    renderManager()
    await screen.findByText('الرياضيات')

    fireEvent.click(screen.getByLabelText(`${sub.delete}: الرياضيات`))
    const popup = (await screen.findByText('حذف المادة «الرياضيات» نهائياً؟')).closest('.ant-popover') as HTMLElement
    fireEvent.click(within(popup).getByText(sub.delete).closest('button')!)

    await waitFor(() => expect(bodyRows()).toHaveLength(2))
    expect(writesOf(calls)).toEqual([{ method: 'DELETE', url: `/api/subjects/${SUBJECT_IDS[1]}`, body: undefined }])
    expect(await screen.findByText(sub.deleted)).toBeInTheDocument()
  })

  it('shows the subject_in_use refusal when the local count was stale, then reloads the list', async () => {
    const { calls, state } = mockSubjectsApi(THREE_SUBJECTS(), () => jsonResponse(409, { statusCode: 409, code: 'subject_in_use', courseCount: 2, message: 'in use' }))
    renderManager()
    await screen.findByText('الرياضيات')
    state.current = THREE_SUBJECTS().map((subject) => (subject.code === 'MATH' ? { ...subject, sectionCount: 2 } : subject))

    fireEvent.click(screen.getByLabelText(`${sub.delete}: الرياضيات`))
    const popup = (await screen.findByText('حذف المادة «الرياضيات» نهائياً؟')).closest('.ant-popover') as HTMLElement
    fireEvent.click(within(popup).getByText(sub.delete).closest('button')!)

    expect(await screen.findByText(ar.courses.errors.subject_in_use)).toBeInTheDocument()
    await waitFor(() => expect(calls.filter((call) => call.method === 'GET')).toHaveLength(2))
    await waitFor(() => expect(screen.getByLabelText(`${sub.delete}: الرياضيات`)).toBeDisabled())
  })
})
