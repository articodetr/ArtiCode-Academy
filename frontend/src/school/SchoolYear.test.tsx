// TEST-401 — TSK-097's screens (roadmap §4w): the rules of a year's name; «إغلاق العام» — the preview's passed
// students chosen, the name sent as the server spells it, a blocker that stops the close; the waiting list — activation
// only once the server says so; the transcript page — the frozen years for its readers and «not found» for anyone
// else; and «مدرستي» of a waiting student — what is due, no subjects. Every request is mocked by method and path.
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { Transcript, WaitingMember, YearPreview } from '../api/school'
import { ar } from '../i18n/ar'
import { MySchoolPage } from '../pages/MySchoolPage'
import { TranscriptPage } from '../pages/TranscriptPage'
import { jsonResponse, mockFetch } from '../test/http'
import { makeAuth, makeUser, renderWithProviders } from '../test/render'
import { GRADE_ID, SCHOOL_ADMIN_PERMISSIONS, SECTION_ID, makeMySchool, makeSchoolStudent, makeSectionDetail } from '../test/school'
import { CloseYearModal, WaitingList } from './SchoolYear'
import { mayCloseYear, normalizeYearName, percentText } from './schoolYear.view'

const y = ar.school.year
const tr = ar.school.transcript

interface Call {
  method: string
  path: string
  body: unknown
}

function mockApi(answer: (method: string, path: string, body: unknown) => Response | unknown) {
  const calls: Call[] = []
  mockFetch((url, init) => {
    const path = new URL(url, 'http://localhost').pathname
    const method = init?.method ?? 'GET'
    const body = init?.body ? JSON.parse(String(init.body)) : undefined
    calls.push({ method, path, body })
    const value = answer(method, path, body)
    if (value === undefined) return jsonResponse(404, { statusCode: 404, code: 'not_found', message: `no answer for ${method} ${path}` })
    return value instanceof Response ? value : jsonResponse(200, value)
  })
  return calls
}

const gradeRef = { id: GRADE_ID, name: { ar: 'الصف الأول' }, isActive: true }
const nextGrade = { id: 'grade-2', name: { ar: 'الصف الثاني' }, isActive: true }
const sectionRef = { id: SECTION_ID, name: { ar: 'الشعبة أ' }, isActive: true, grade: gradeRef }
const nextSection = { id: 'section-2', name: { ar: 'الشعبة أ' }, isActive: true, grade: nextGrade }
const line = (id: string, name: string, percent: number | null, isPass: boolean | null) => ({
  sectionSubjectId: id,
  subject: { code: id.toUpperCase(), name: { ar: name } },
  percent,
  label: percent === null ? null : { ar: isPass ? 'ناجح' : 'راسب' },
  letter: percent === null ? null : isPass ? 'B' : 'F',
  isPass,
})

function preview(overrides: Partial<YearPreview> = {}): YearPreview {
  return {
    section: sectionRef,
    nextGrade,
    nextSection,
    feePlan: { id: 'plan-1', name: { ar: 'رسوم الصف الثاني' }, total: '300.00', currency: 'USD', isActive: true },
    blocker: null,
    suggestedName: '2026/2027',
    closedYears: ['2025/2026'],
    subjects: [],
    students: [
      { student: makeSchoolStudent('s-1', 'سارة'), passed: true, average: 88.5, subjects: [line('m', 'الرياضيات', 85, true)], failing: [] },
      { student: makeSchoolStudent('s-2', 'خالد'), passed: false, average: 40, subjects: [line('m', 'الرياضيات', 40, false)], failing: [line('m', 'الرياضيات', 40, false)] },
    ],
    ...overrides,
  }
}

const admin = () => makeAuth({ user: makeUser({ permissions: [...SCHOOL_ADMIN_PERMISSIONS, 'payments.record'] }) })

describe('the rules of the school year (TEST-401)', () => {
  it('spells a year as the server does, prints a percent and knows who may close', () => {
    expect(normalizeYearName('  2026 /  2027 ')).toBe('2026/2027')
    expect(normalizeYearName(' العام   الأول ')).toBe('العام الأول')
    expect(percentText(null)).toBe('—')
    expect(percentText(85)).toBe('85%')
    expect(percentText(88.5)).toBe('88.50%')
    const holds = (keys: string[]) => (key: string) => keys.includes(key)
    expect(mayCloseYear(holds(['classes.manage', 'enrollments.manage', 'grades.read_all']))).toBe(true)
    expect(mayCloseYear(holds(['classes.manage', 'enrollments.manage']))).toBe(false)
  })
})

describe('«إغلاق العام» (TEST-401)', () => {
  it('chooses those who passed, refuses a name already used, and sends the chosen students with the tidied name', async () => {
    const calls = mockApi((method, path) => {
      if (method === 'GET' && path === `/api/school/sections/${SECTION_ID}/year`) return preview()
      if (method === 'POST' && path === `/api/school/sections/${SECTION_ID}/year/close`) return { closingId: 'c-1', promoted: 1, repeated: 1, completed: 0, invoices: 1, classes: 2 }
      return undefined
    })
    let closed = 0
    renderWithProviders(<CloseYearModal section={makeSectionDetail()} onClose={() => {}} onClosed={() => (closed += 1)} />, { auth: admin() })
    const dialog = await screen.findByRole('dialog')
    await within(dialog).findByText('سارة')
    expect(within(dialog).getByTestId('year-summary')).toHaveTextContent(y.summary.replace('{{promoted}}', '1').replace('{{staying}}', '1'))
    expect(within(dialog).getByText('رسوم الصف الثاني')).toBeInTheDocument()

    const name = within(dialog).getByRole('textbox')
    fireEvent.change(name, { target: { value: '2025 / 2026' } })
    fireEvent.click(within(dialog).getByRole('button', { name: new RegExp(y.close) }))
    expect(await within(dialog).findByText(ar.school.errors.year_name_taken)).toBeInTheDocument()

    fireEvent.change(name, { target: { value: ' 2026 / 2027 ' } })
    fireEvent.click(within(dialog).getByRole('button', { name: new RegExp(y.close) }))
    // antd shows a confirmation's title twice (header and body).
    const [confirm] = await screen.findAllByText(y.confirmTitle.replace('{{name}}', '2026/2027'))
    fireEvent.click(within(confirm!.closest('.ant-modal-confirm') as HTMLElement).getByRole('button', { name: y.close }))
    await waitFor(() => expect(closed).toBe(1))
    expect(calls.find((call) => call.method === 'POST')?.body).toEqual({ name: '2026/2027', promote: ['s-1'] })
  })

  it('names what blocks the close and offers no close', async () => {
    mockApi((method, path) => (method === 'GET' && path.endsWith('/year') ? preview({ blocker: 'next_section_missing', nextSection: null }) : undefined))
    renderWithProviders(<CloseYearModal section={makeSectionDetail()} onClose={() => {}} onClosed={() => {}} />, { auth: admin() })
    const dialog = await screen.findByRole('dialog')
    expect(await within(dialog).findByText(y.blocker.next_section_missing)).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: new RegExp(y.close) })).toBeDisabled()
  })

  it('marks the chosen students «completed» in the last grade', async () => {
    mockApi((method, path) => (method === 'GET' && path.endsWith('/year') ? preview({ nextGrade: null, nextSection: null, feePlan: null }) : undefined))
    renderWithProviders(<CloseYearModal section={makeSectionDetail()} onClose={() => {}} onClosed={() => {}} />, { auth: admin() })
    const dialog = await screen.findByRole('dialog')
    expect(await within(dialog).findByText(y.lastGrade)).toBeInTheDocument()
    expect(within(dialog).getByTestId('year-summary')).toHaveTextContent(y.summaryLast.replace('{{completed}}', '1').replace('{{staying}}', '1'))
  })
})

describe('the students waiting for activation (TEST-401)', () => {
  const member = (overrides: Partial<WaitingMember>): WaitingMember => ({
    membershipId: 'm-1',
    student: makeSchoolStudent('s-1', 'سارة'),
    section: nextSection,
    since: '2026-12-08T10:00:00.000Z',
    invoice: { id: 'inv-1', number: 'INV-2026-00001', status: 'issued', paymentState: 'unpaid', total: '300.00', paid: '0.00', balance: '300.00', currency: 'USD' },
    activatable: false,
    ...overrides,
  })

  it('activates only the students the server says are ready', async () => {
    const calls = mockApi((method, path) => {
      if (method === 'GET' && path === '/api/school/waiting')
        return { items: [member({}), member({ membershipId: 'm-2', student: makeSchoolStudent('s-2', 'خالد'), invoice: null, activatable: true })] }
      if (method === 'POST' && path === '/api/school/memberships/m-2/activate') return member({ membershipId: 'm-2', activatable: false })
      return undefined
    })
    renderWithProviders(<WaitingList />, { auth: admin() })
    const unpaid = (await screen.findByText('سارة')).closest('tr') as HTMLElement
    expect(within(unpaid).getByRole('button', { name: new RegExp(y.waiting.activate) })).toBeDisabled()
    expect(within(unpaid).getByText(y.payment.unpaid)).toBeInTheDocument()
    expect(within(unpaid).getByRole('button', { name: new RegExp(y.waiting.pay) })).toBeInTheDocument()
    const free = screen.getByText('خالد').closest('tr') as HTMLElement
    expect(within(free).getByText(y.payment.free)).toBeInTheDocument()
    fireEvent.click(within(free).getByRole('button', { name: new RegExp(y.waiting.activate) }))
    await waitFor(() => expect(calls.some((call) => call.method === 'POST' && call.path === '/api/school/memberships/m-2/activate')).toBe(true))
  })
})

describe('the transcript page (TEST-401)', () => {
  const transcript: Transcript = {
    student: { id: 's-1', fullName: 'سارة', displayName: null },
    current: { section: nextSection, status: 'waiting', average: null, subjects: [] },
    years: [
      {
        id: 'year-1',
        name: '2026/2027',
        closedAt: '2026-12-08T10:00:00.000Z',
        gradeName: { ar: 'الصف الأول' },
        sectionName: { ar: 'الشعبة أ' },
        result: 'promoted',
        average: 88.5,
        subjects: [line('m', 'الرياضيات', 85, true), line('a', 'العربية', null, null)],
      },
    ],
  }

  it('shows the closed years with their grades, result and average, and the waiting year', async () => {
    mockApi((_method, path) => (path === '/api/school/students/s-1/transcript' ? transcript : undefined))
    renderWithProviders(<TranscriptPage />, { route: '/transcript/s-1', path: '/transcript/:studentId' })
    const sheet = await screen.findByTestId('transcript-sheet')
    const year = within(sheet).getByTestId('transcript-year-year-1')
    expect(within(year).getByText(tr.result.promoted)).toBeInTheDocument()
    expect(within(year).getByText('85%')).toBeInTheDocument()
    expect(within(year).getByText(tr.notFixed)).toBeInTheDocument()
    expect(year).toHaveTextContent('88.50%')
    expect(within(sheet).getByTestId('transcript-current')).toHaveTextContent(tr.status.waiting)
    expect(screen.getByRole('button', { name: new RegExp(tr.print) })).toBeEnabled()
  })

  it('says «not found» to a reader the server refuses', async () => {
    mockApi(() => jsonResponse(404, { statusCode: 404, code: 'student_not_found', message: 'student_not_found' }))
    renderWithProviders(<TranscriptPage />, { route: '/transcript/s-9', path: '/transcript/:studentId' })
    expect(await screen.findByText(tr.notFound)).toBeInTheDocument()
    expect(screen.queryByTestId('transcript-sheet')).toBeNull()
  })
})

describe('«مدرستي» of a waiting student (TEST-401)', () => {
  it('shows where they were promoted and what is due, and no subjects', async () => {
    const school = makeMySchool({
      subjects: [],
      section: {
        id: 'section-2',
        name: { ar: 'الشعبة أ' },
        gradeName: { ar: 'الصف الثاني' },
        isActive: true,
        joinedAt: '2026-12-08T10:00:00.000Z',
        status: 'waiting',
        payment: { number: 'INV-2026-00001', paymentState: 'partial', total: '300.00', paid: '100.00', balance: '200.00', currency: 'USD' },
      },
    })
    mockApi((_method, path) => (path === '/api/me/school' ? school : path === '/api/me/lessons' ? { items: [], nextCursor: null } : undefined))
    renderWithProviders(<MySchoolPage />, { route: '/my-school', path: '/my-school', auth: makeAuth({ user: makeUser({ roles: ['student'], permissions: [] }) }) })
    const notice = await screen.findByTestId('my-school-waiting')
    expect(notice).toHaveTextContent(ar.school.mySchool.waiting.payFirst)
    expect(within(notice).getByText(y.payment.partial)).toBeInTheDocument()
    expect(within(notice).getByTestId('my-school-waiting-payment')).toHaveTextContent('INV-2026-00001')
    expect(within(notice).getByRole('button', { name: new RegExp(tr.open) })).toBeInTheDocument()
    expect(screen.queryByText(ar.school.mySchool.heading)).toBeNull()
  })
})
