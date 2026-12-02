import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { Academy } from '../api/academy'
import type { MyClassList } from '../api/enrollments'
import type { MyLessonList } from '../api/myLessons'
import { ATTENDANCE_STATUS_COLORS } from '../attendance/attendance.format'
import { RequireAccess } from '../auth/RequireAuth'
import { ar } from '../i18n/ar'
import { dayStartInstant, formatLessonDateTime, formatLessonDay, formatLessonTimes } from '../lessons/lessons.format'
import { todayStartInstant } from '../lessons/myLessons.view'
import { makeAcademy } from '../test/academy'
import { ENROLLMENT_IDS, makeMyClassItem, makeMyClassList } from '../test/enrollments'
import { jsonResponse, mockFetch } from '../test/http'
import { FAR_TIME_ZONE, LESSON_ID_2, LESSON_LEARNER_PERMISSIONS, LESSON_TEACHER_PERMISSIONS, LESSON_TIME_ZONE } from '../test/lessons'
import { CHILD_ONE, CHILD_TWO, SELF_STUDENT, makeMyLesson, makeMyLessonList } from '../test/myLessons'
import { makeAuth, makeUser, renderWithProviders } from '../test/render'
import { deviceTimeZone } from '../timetable/timetable.settings'
import { MyLessonsPage } from './MyLessonsPage'
import { Card } from 'antd'
import { useMyClasses } from '../enrollments/useMyClasses'
import { MyLessonsList } from '../lessons/MyLessonsList'
import { useAcademyZone } from '../lessons/useAcademyZone'

// /my-lessons is a guardian's page since CH-0402: their children's lessons, newest first (MyLessonsFeed); a student's
// lessons are in «مدرستي», «دوراتي» and «الجدول الزمني», and the router sends a student who opens /my-lessons to a
// resolver. The page itself and its route gate are tested in the last block. The lessons table (MyLessonsList)
// stays on one class's page; the first block keeps testing the table in its every-class mode, mounted the way
// /my-lessons mounted it before J-F67: the academy's zone first, then the list over «my classes».
function LessonsTable() {
  const zone = useAcademyZone()
  const myClasses = useMyClasses()
  return zone.settled ? <MyLessonsList key={zone.timeZone} dayZone={zone.timeZone} myClasses={myClasses} /> : <Card loading />
}

const FUTURE = { startsAt: '2030-01-15T09:00:00.000Z', endsAt: '2030-01-15T10:00:00.000Z' }

const attended = makeMyLesson({
  deliveryMode: 'live_online',
  status: 'completed',
  meetingUrl: 'https://meet.example.com/a',
  description: { ar: 'مراجعة الواجب ثم تمارين' },
  attendance: { status: 'late', minutesLate: 10, recordedAt: '2026-11-10T10:12:00.000Z' },
})
const cancelled = makeMyLesson({ id: LESSON_ID_2, title: { ar: 'الحلقات' }, status: 'cancelled', meetingUrl: 'https://meet.example.com/b', room: null, teacher: null, syllabusItem: null })

const selfClass = makeMyClassItem({ student: SELF_STUDENT })
const childOneClass = makeMyClassItem({ relation: 'child', student: CHILD_ONE })
const childTwoClass = makeMyClassItem({ enrollmentId: ENROLLMENT_IDS[1], relation: 'child', student: CHILD_TWO })
const childTwoOther = makeMyClassItem({
  enrollmentId: ENROLLMENT_IDS[2],
  relation: 'child',
  student: CHILD_TWO,
  class: { ...selfClass.class, id: 'class-ar', code: 'AR-201', name: { ar: 'عربي متقدم' } },
})

type LessonsAnswer = MyLessonList | Response
type LessonsHandler = LessonsAnswer | ((query: URLSearchParams) => LessonsAnswer)

/**
 * Serves the academy (API-035 — its zone is the zone of «today» and the range days, makeAcademy()'s Asia/Riyadh by
 * default), API-101 (recording its queries) and API-060 (the filter options); `paths` records every request.
 */
function mockMyLessonsApi(lessons: LessonsHandler, classes: MyClassList | Response = makeMyClassList([selfClass]), academy: Academy = makeAcademy()) {
  const queries: URLSearchParams[] = []
  const paths: string[] = []
  mockFetch((url) => {
    const parsed = new URL(url, 'http://localhost')
    paths.push(parsed.pathname)
    if (parsed.pathname === '/api/academy') return jsonResponse(200, academy)
    if (parsed.pathname === '/api/me/lessons') {
      queries.push(parsed.searchParams)
      const answer = typeof lessons === 'function' ? lessons(parsed.searchParams) : lessons
      return answer instanceof Response ? answer : jsonResponse(200, answer)
    }
    if (parsed.pathname === '/api/me/classes') return classes instanceof Response ? classes : jsonResponse(200, classes)
    return jsonResponse(404, { statusCode: 404, message: 'nope' })
  })
  return { queries, paths }
}

function renderPage(roles: string[], permissions: string[] = LESSON_LEARNER_PERMISSIONS) {
  const role = roles.includes('guardian') ? 'guardian' : 'student'
  return renderWithProviders(<LessonsTable />, {
    auth: makeAuth({ user: makeUser({ id: SELF_STUDENT.id, role, roles, permissions }) }),
    route: '/my-lessons',
  })
}

/** The page behind the router's own gate (`guarded('myLessons')` in app/router.tsx). */
function renderGuarded(user: ReturnType<typeof makeUser>) {
  return renderWithProviders(
    <RequireAccess navKey="myLessons">
      <MyLessonsPage />
    </RequireAccess>,
    { auth: makeAuth({ user }), route: '/my-lessons' },
  )
}

/** The page itself, as a guardian opens it. */
function renderGuardianPage() {
  return renderWithProviders(<MyLessonsPage />, {
    auth: makeAuth({ user: makeUser({ id: 'guardian-1', role: 'guardian', roles: ['guardian'], permissions: ['attendance.read', 'schedule.read'] }) }),
    route: '/my-lessons',
  })
}

function bodyRows() {
  return Array.from(screen.getByRole('table').querySelectorAll<HTMLElement>('tbody tr.ant-table-row'))
}

async function pick(label: string, option: string) {
  fireEvent.mouseDown(screen.getByLabelText(label))
  fireEvent.click(await screen.findByText(option, { selector: '.ant-select-item-option-content' }))
}

describe('MyLessonsList — the lessons table in its every-class mode', () => {
  it('shows a student all their lessons, newest first (J-F67): day, times, lesson, class, teacher by name, place, status and their own attendance', async () => {
    const api = mockMyLessonsApi(makeMyLessonList([attended, cancelled]))
    renderPage(['student'])

    expect(await screen.findByText('المتغيرات وأنواع البيانات')).toBeInTheDocument()
    // Since J-F67 the list opens on every lesson, newest first.
    expect(Object.fromEntries(api.queries[0]!)).toEqual({ order: 'desc', limit: '20' })
    const rows = bodyRows()
    expect(rows).toHaveLength(2)
    const [first, second] = rows as [HTMLElement, HTMLElement]
    expect(within(first).getByText(formatLessonDay(attended.startsAt, 'ar', LESSON_TIME_ZONE))).toBeInTheDocument()
    expect(within(first).getByText(formatLessonTimes(attended.startsAt, attended.endsAt, 'ar', LESSON_TIME_ZONE))).toBeInTheDocument()
    expect(within(first).getByText('1. المتغيرات')).toBeInTheDocument()
    expect(within(first).getByText(ar.labels.live_online)).toBeInTheDocument()
    expect(within(first).getByText('PY-101-A')).toBeInTheDocument()
    expect(within(first).getByText('بايثون — الفصل أ · أساسيات بايثون')).toBeInTheDocument()
    expect(within(first).getByText('خالد المعلم')).toBeInTheDocument()
    expect(within(first).getByText('LAB-1 — مختبر 1')).toBeInTheDocument()
    expect(within(first).getByText(ar.labels.completed)).toBeInTheDocument()
    // The attendance tag takes the colour of the lesson drawer and the attendance sheet (one map — J-F25).
    expect(within(first).getByText(`${ar.lessons.attendance.late} · 10 د`)).toHaveClass(`ant-tag-${ATTENDANCE_STATUS_COLORS.late}`)
    const link = within(first).getByText(ar.lessons.drawer.openMeeting).closest('a')!
    expect(link).toHaveAttribute('href', 'https://meet.example.com/a')
    expect(link).toHaveAttribute('target', '_blank')
    expect(link).toHaveAttribute('rel', 'noopener noreferrer')
    // A cancelled lesson keeps its row and status, loses its meeting link and has no attendance.
    expect(within(second).getByText(ar.labels.cancelled)).toBeInTheDocument()
    expect(within(second).getByText('—')).toHaveAttribute('title', ar.myLessons.attendance.cancelled)
    expect(within(second).getByText(ar.lessons.drawer.noTeacher)).toBeInTheDocument()
    expect(within(second).getByText(ar.lessons.drawer.noRoom)).toBeInTheDocument()
    expect(within(second).queryByText(ar.lessons.drawer.openMeeting)).not.toBeInTheDocument()
    // A student alone needs neither the student column nor the student filter.
    expect(screen.queryByRole('columnheader', { name: ar.myLessons.columns.student })).not.toBeInTheDocument()
    expect(screen.queryByLabelText(ar.myLessons.filters.student)).not.toBeInTheDocument()
  })

  it('shows the description of a lesson in its expanded row', async () => {
    mockMyLessonsApi(makeMyLessonList([attended]))
    renderPage(['student'])
    const [row] = await waitFor(() => {
      const rows = bodyRows()
      expect(rows).toHaveLength(1)
      return rows
    })
    expect(screen.queryByText('مراجعة الواجب ثم تمارين')).not.toBeInTheDocument()
    fireEvent.click(row!.querySelector('button.ant-table-row-expand-icon')!)
    expect(await screen.findByText('مراجعة الواجب ثم تمارين')).toBeInTheDocument()
  })

  it('never lets an opened description widen the table: it sits in a box of no width of its own that grows to the cell (QA 2026-11-17)', async () => {
    mockMyLessonsApi(makeMyLessonList([attended]))
    renderPage(['student'])
    const [row] = await waitFor(() => {
      const rows = bodyRows()
      expect(rows).toHaveLength(1)
      return rows
    })
    fireEvent.click(row!.querySelector('button.ant-table-row-expand-icon')!)
    await screen.findByText('مراجعة الواجب ثم تمارين')

    // jsdom has no layout: assert the configuration. In a max-content table a long description would count by its
    // one-line length; a 0-width box that is at least as wide as the cell gives the table nothing to size by.
    const box = screen.getByTestId('my-lesson-description')
    expect(box.closest('tr')).toHaveClass('ant-table-expanded-row')
    expect(box.style.width).toBe('0px')
    expect(box.style.minWidth).toBe('100%')
    expect(box).toHaveTextContent('مراجعة الواجب ثم تمارين')
  })

  it('keeps the table at its card’s width, so the attendance column is in view at 1366 px, and scrolls in its own box only when it cannot fit (KI-120)', async () => {
    mockMyLessonsApi(makeMyLessonList([attended]))
    renderPage(['student'])
    await waitFor(() => expect(bodyRows()).toHaveLength(1))

    // jsdom has no layout: assert the configuration (the users and roster tables — KI-094/KI-116). 'max-content' sized
    // the table to its one-line content and started the attendance column off-screen at 1366 px; `x: true` keeps the
    // table at its box's width wherever the cells can wrap, and still scrolls it in that box on a phone.
    const table = screen.getByRole('table')
    expect(table.closest('.ant-table')).toHaveClass('ant-table-scroll-horizontal')
    expect(table.style.width).toBe('auto')
    expect(table.style.minWidth).toBe('100%')
  })

  it('shows the class code and the room each in a plain LTR isolate, never through a dir on the Typography (KI-120)', async () => {
    mockMyLessonsApi(makeMyLessonList([attended]))
    renderPage(['student'])
    const [row] = await waitFor(() => {
      const rows = bodyRows()
      expect(rows).toHaveLength(1)
      return rows
    })
    for (const value of ['PY-101-A', 'LAB-1 — مختبر 1']) {
      const element = within(row!).getByText(value)
      // An antd Typography would beat `dir` with its `-rtl` class: the attribute sits on a plain <bdi> inside it.
      expect(element.tagName).toBe('BDI')
      expect(element).toHaveAttribute('dir', 'ltr')
    }
    expect(row!.querySelectorAll('.ant-typography[dir]')).toHaveLength(0)
  })

  it('gives a guardian with two children in one class one row per child, and the student filter narrows to one of them', async () => {
    const one = makeMyLesson({ ...FUTURE, relation: 'child', student: CHILD_ONE, attendance: { status: 'present', minutesLate: null, recordedAt: '2030-01-15T09:05:00.000Z' } })
    const two = makeMyLesson({ ...FUTURE, relation: 'child', student: CHILD_TWO })
    const api = mockMyLessonsApi(makeMyLessonList([one, two]), makeMyClassList([childOneClass, childTwoClass, childTwoOther]))
    renderPage(['guardian'], ['attendance.read', 'schedule.read'])

    await waitFor(() => expect(bodyRows()).toHaveLength(2))
    const [first, second] = bodyRows() as [HTMLElement, HTMLElement]
    expect(screen.getByRole('columnheader', { name: ar.myLessons.columns.student })).toBeInTheDocument()
    expect(within(first).getByText('عمر')).toBeInTheDocument()
    expect(within(first).getByText(ar.myClasses.relation.child)).toBeInTheDocument()
    expect(within(first).getByText(ar.lessons.attendance.present)).toBeInTheDocument()
    expect(within(second).getByText('ليلى الأحمد')).toBeInTheDocument()
    expect(within(second).getByText(ar.myLessons.attendance.notStarted)).toBeInTheDocument()
    expect(screen.getByText(ar.myLessons.limitNote)).toBeInTheDocument()

    await pick(ar.myLessons.filters.class, 'AR-201 — عربي متقدم')
    await waitFor(() => expect(api.queries.at(-1)?.get('classId')).toBe('class-ar'))
    await pick(ar.myLessons.filters.student, 'ليلى الأحمد')
    await waitFor(() => expect(api.queries.at(-1)?.get('studentId')).toBe(CHILD_TWO.id))
    expect(api.queries.at(-1)?.get('classId')).toBe('class-ar') // Layla is enrolled there: kept
    await pick(ar.myLessons.filters.student, 'عمر')
    await waitFor(() => expect(api.queries.at(-1)?.get('studentId')).toBe(CHILD_ONE.id))
    expect(api.queries.at(-1)?.get('classId')).toBeNull() // Omar is not: dropped
  })

  it('tells a student without any enrollment that there is nothing yet — no error and no options warning', async () => {
    const api = mockMyLessonsApi(makeMyLessonList([]), makeMyClassList([]))
    renderPage(['student'])
    expect(await screen.findByText(ar.myLessons.empty.noEnrollment)).toBeInTheDocument()
    expect(api.queries).toHaveLength(1)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.queryByText(ar.myLessons.optionsFailed)).not.toBeInTheDocument()
  })

  it('switches views and filters: past, a custom range and a status re-query from the first page', async () => {
    const api = mockMyLessonsApi(makeMyLessonList([]))
    renderPage(['student'])
    expect(await screen.findByText(ar.myLessons.empty.all)).toBeInTheDocument()

    fireEvent.click(screen.getByText(ar.myLessons.views.past))
    // `all` is newest first too, so wait for the past view's own bound, not for its order.
    await waitFor(() => expect(Object.fromEntries(api.queries.at(-1)!)).toEqual({ to: new Date(new Date(todayStartInstant(LESSON_TIME_ZONE)).getTime() - 1).toISOString(), order: 'desc', limit: '20' }))
    expect(await screen.findByText(ar.myLessons.empty.past)).toBeInTheDocument()
    expect(screen.queryByLabelText(ar.lessons.filters.from)).not.toBeInTheDocument()

    fireEvent.click(screen.getByText(ar.myLessons.views.range))
    await waitFor(() => expect(Object.fromEntries(api.queries.at(-1)!)).toEqual({ order: 'desc', limit: '20' }))
    expect(await screen.findByText(ar.myLessons.empty.all)).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText(ar.lessons.filters.from), { target: { value: '2026-11-01' } })
    // Midnight of the 1st in the academy's zone (Asia/Riyadh, UTC+3).
    await waitFor(() => expect(api.queries.at(-1)?.get('from')).toBe('2026-10-31T21:00:00.000Z'))

    await pick(ar.myLessons.filters.status, ar.labels.cancelled)
    await waitFor(() => expect(api.queries.at(-1)?.get('status')).toBe('cancelled'))
    await pick(ar.myLessons.filters.class, 'PY-101-A — بايثون — الفصل أ')
    await waitFor(() => expect(api.queries.at(-1)?.get('classId')).toBe(selfClass.class.id))
    const last = api.queries.at(-1)!
    expect(last.get('from')).toBe(dayStartInstant('2026-11-01', LESSON_TIME_ZONE)!)
    expect(last.get('cursor')).toBeNull()
    expect(await screen.findByText(ar.myLessons.empty.filtered)).toBeInTheDocument()
  })

  it('treats a malformed day as no day: the list stays unfiltered and nothing is sent (J-F25)', async () => {
    const api = mockMyLessonsApi(makeMyLessonList([]))
    renderPage(['student'])
    expect(await screen.findByText(ar.myLessons.empty.all)).toBeInTheDocument()
    fireEvent.click(screen.getByText(ar.myLessons.views.range))
    await waitFor(() => expect(Object.fromEntries(api.queries.at(-1)!)).toEqual({ order: 'desc', limit: '20' }))
    expect(await screen.findByText(ar.myLessons.empty.all)).toBeInTheDocument()

    // A browser without a native date field hands the typed text over as it is.
    const from = screen.getByLabelText(ar.lessons.filters.from) as HTMLInputElement
    from.type = 'text'
    fireEvent.change(from, { target: { value: '2026-02-30' } })
    expect(from).toHaveValue('')
    expect(screen.getByText(ar.myLessons.empty.all)).toBeInTheDocument()
    expect(screen.queryByText(ar.myLessons.empty.filtered)).not.toBeInTheDocument()
    expect(Object.fromEntries(api.queries.at(-1)!)).toEqual({ order: 'desc', limit: '20' })
  })

  it('pages with the server cursor (limit counts lessons) and back to the first page', async () => {
    const api = mockMyLessonsApi((query) =>
      query.get('cursor') === 'cursor-2' ? makeMyLessonList([makeMyLesson({ id: LESSON_ID_2, title: { ar: 'الحلقات' } })]) : makeMyLessonList([attended], 'cursor-2'),
    )
    renderPage(['student'])
    await screen.findByText('المتغيرات وأنواع البيانات')
    expect(screen.getByText('الصفحة 1')).toBeInTheDocument()

    await pick(ar.lessons.pagination.pageSizeLabel, '50 في الصفحة')
    await waitFor(() => expect(api.queries.at(-1)?.get('limit')).toBe('50'))
    fireEvent.click(screen.getByText(ar.lessons.pagination.next).closest('button')!)
    await waitFor(() => expect(api.queries.at(-1)?.get('cursor')).toBe('cursor-2'))
    expect(api.queries.at(-1)?.get('limit')).toBe('50')
    expect(await screen.findByText('الحلقات')).toBeInTheDocument()
    expect(screen.getByText('الصفحة 2')).toBeInTheDocument()
    expect(screen.getByText(ar.lessons.pagination.next).closest('button')).toBeDisabled()

    fireEvent.click(screen.getByText(ar.lessons.pagination.previous).closest('button')!)
    await waitFor(() => expect(api.queries.at(-1)?.get('cursor')).toBeNull())
    expect(await screen.findByText('المتغيرات وأنواع البيانات')).toBeInTheDocument()
    expect(screen.getByText('الصفحة 1')).toBeInTheDocument()
  })

  it('restarts from the first page after cursor_invalid, and retries a failed list', async () => {
    let failOnce = true
    const api = mockMyLessonsApi((query) => {
      if (query.get('cursor')) return jsonResponse(400, { statusCode: 400, code: 'cursor_invalid', message: 'cursor is invalid' })
      if (query.get('status') === 'completed' && failOnce) {
        failOnce = false
        return jsonResponse(500, { statusCode: 500, message: 'boom' })
      }
      return makeMyLessonList([attended], 'stale')
    })
    renderPage(['student'])
    await screen.findByText('المتغيرات وأنواع البيانات')

    fireEvent.click(screen.getByText(ar.lessons.pagination.next).closest('button')!)
    const alert = await screen.findByRole('alert')
    expect(within(alert).getByText(ar.lessons.errors.cursor_invalid)).toBeInTheDocument()
    fireEvent.click(within(alert).getByText(ar.myLessons.refresh).closest('button')!)
    await waitFor(() => expect(api.queries.at(-1)?.get('cursor')).toBeNull())
    expect(await screen.findByText('الصفحة 1')).toBeInTheDocument()

    await pick(ar.myLessons.filters.status, ar.labels.completed)
    expect(await screen.findByText(ar.login.errors.server)).toBeInTheDocument()
    const before = api.queries.length
    fireEvent.click(within(screen.getByRole('alert')).getByText(ar.myLessons.refresh).closest('button')!)
    await waitFor(() => expect(api.queries.length).toBe(before + 1))
    await waitFor(() => expect(screen.queryByText(ar.login.errors.server)).not.toBeInTheDocument())
  })

  it('warns when «my classes» fails: the lessons still load, the filters have no options', async () => {
    mockMyLessonsApi(makeMyLessonList([attended]), jsonResponse(500, { statusCode: 500, message: 'boom' }))
    renderPage(['guardian', 'student'])
    expect(await screen.findByText(ar.myLessons.optionsFailed)).toBeInTheDocument()
    expect(screen.getByText('المتغيرات وأنواع البيانات')).toBeInTheDocument()
  })

  it('shows each lesson in its own zone with that zone under its time when it is not the device’s, and «today» is the academy’s (D-R41 — J-F28)', async () => {
    const device = deviceTimeZone()
    expect(device).not.toBe(FAR_TIME_ZONE)
    // 10:00–11:30 UTC is 00:00–01:30 on the 11th in UTC+14; the record was written at 10:12 UTC.
    const far = makeMyLesson({ ...attended, timeZone: FAR_TIME_ZONE })
    const local = makeMyLesson({ id: LESSON_ID_2, title: { ar: 'الحلقات' }, timeZone: device })
    const api = mockMyLessonsApi(makeMyLessonList([far, local]), undefined, makeAcademy({ timezone: FAR_TIME_ZONE }))
    renderPage(['student'])

    expect(await screen.findByText('المتغيرات وأنواع البيانات')).toBeInTheDocument()
    expect(Object.fromEntries(api.queries[0]!)).toEqual({ order: 'desc', limit: '20' })
    const [farRow, localRow] = bodyRows() as [HTMLElement, HTMLElement]
    expect(within(farRow).getByText('00:00 – 01:30')).toBeInTheDocument()
    expect(within(farRow).getByText(formatLessonDay(far.startsAt, 'ar', FAR_TIME_ZONE))).toBeInTheDocument()
    expect(within(farRow).getByTestId('lesson-row-zone')).toHaveTextContent(FAR_TIME_ZONE)
    // The student's own record says when it was written — in the lesson's zone too.
    expect(within(farRow).getByText(`${ar.lessons.attendance.late} · 10 د`)).toHaveAttribute(
      'title',
      ar.myLessons.attendance.recordedAt.replace('{{date}}', formatLessonDateTime('2026-11-10T10:12:00.000Z', 'ar', FAR_TIME_ZONE)),
    )
    expect(within(localRow).getByText(formatLessonTimes(local.startsAt, local.endsAt, 'ar', device))).toBeInTheDocument()
    expect(within(localRow).queryByTestId('lesson-row-zone')).not.toBeInTheDocument()
    const note = screen.getByTestId('lesson-zone-note')
    expect(note).toHaveTextContent(ar.lessons.zone.rows.replace('{{zone}}', device))
    expect(note).toHaveTextContent(ar.lessons.zone.days.replace('{{zone}}', FAR_TIME_ZONE))

    // The past view ends one millisecond before the academy's midnight: «today» is the academy's day.
    fireEvent.click(screen.getByText(ar.myLessons.views.past))
    await waitFor(() => expect(api.queries.at(-1)?.get('to')).toBe(new Date(new Date(todayStartInstant(FAR_TIME_ZONE)).getTime() - 1).toISOString()))
  })

  it('says nothing about zones when the academy and every lesson are in the device’s zone', async () => {
    const device = deviceTimeZone()
    mockMyLessonsApi(makeMyLessonList([makeMyLesson({ timeZone: device })]), undefined, makeAcademy({ timezone: device }))
    renderPage(['student'])
    expect(await screen.findByText('المتغيرات وأنواع البيانات')).toBeInTheDocument()
    expect(screen.queryByTestId('lesson-zone-note')).not.toBeInTheDocument()
    expect(screen.queryByTestId('lesson-row-zone')).not.toBeInTheDocument()
  })
})

describe('MyLessonsPage — a guardian’s «دروسي» (CH-0402: no longer a student’s page)', () => {
  it('gives a guardian their children’s lessons newest first, each naming its child — and reads no learning workspace (API-229)', async () => {
    const one = makeMyLesson({ relation: 'child', student: CHILD_ONE })
    const two = makeMyLesson({ id: LESSON_ID_2, title: { ar: 'الحلقات' }, relation: 'child', student: CHILD_TWO })
    const api = mockMyLessonsApi(makeMyLessonList([one, two]), makeMyClassList([childOneClass, childTwoClass]))
    renderGuardianPage()

    expect(screen.getByRole('heading', { name: ar.myLessons.title })).toBeInTheDocument()
    const feed = await screen.findByRole('region', { name: ar.myLessons.feed.title })
    expect(within(feed).getByText(ar.myLessons.feed.hint)).toBeInTheDocument()
    await within(feed).findByText('الحلقات')
    // Every lesson, newest first, as the server sends it.
    expect(Object.fromEntries(api.queries[0]!)).toEqual({ order: 'desc', limit: '20' })
    const rows = Array.from(feed.querySelectorAll<HTMLElement>('li.hub-row'))
    expect(rows).toHaveLength(2)
    expect(within(rows[0]!).getByText('المتغيرات وأنواع البيانات')).toBeInTheDocument()
    expect(rows[0]).toHaveTextContent(`عمر (${ar.myClasses.relation.child})`)
    expect(rows[1]).toHaveTextContent(`ليلى الأحمد (${ar.myClasses.relation.child})`)
    // A guardian follows and never studies: no course workspace and no course list is read.
    expect(api.paths.filter((path) => path.startsWith('/api/me/learning'))).toEqual([])
  })

  it('offers on a child’s lesson the join link, the video and the attachments — none for a cancelled lesson (J-F77/J-F80)', async () => {
    const live = makeMyLesson({ id: 'live-1', title: { ar: 'درس الحلقات المباشر' }, relation: 'child', student: CHILD_ONE, deliveryMode: 'live_online', status: 'scheduled', ...FUTURE, meetingUrl: 'https://meet.example.com/loops', attachments: [{ kind: 'book', title: { ar: 'كتاب الحلقات' }, url: 'https://cdn.example.org/loops.pdf' }] })
    const recorded = makeMyLesson({ id: 'rec-1', title: { ar: 'مراجعة مسجّلة' }, relation: 'child', student: CHILD_ONE, deliveryMode: 'recorded', status: 'completed', recordingUrl: 'https://videos.example.com/review' })
    const cancelledLesson = makeMyLesson({ id: 'off-1', title: { ar: 'درس ملغى' }, relation: 'child', student: CHILD_ONE, status: 'cancelled', recordingUrl: 'https://videos.example.com/off', attachments: [{ kind: 'link', title: { ar: 'رابط الدرس الملغى' }, url: 'https://example.org/off' }] })
    mockMyLessonsApi(makeMyLessonList([live, recorded, cancelledLesson]), makeMyClassList([childOneClass]))
    renderGuardianPage()

    const feed = await screen.findByRole('region', { name: ar.myLessons.feed.title })
    const liveRow = (await within(feed).findByText('درس الحلقات المباشر')).closest('li')!
    expect(within(liveRow).getByText(ar.myLessons.feed.join).closest('a')).toHaveAttribute('href', 'https://meet.example.com/loops')
    expect(within(liveRow).getByText(ar.myLessons.hub.row.file).closest('a')).toHaveAttribute('href', 'https://cdn.example.org/loops.pdf')
    const recordedRow = within(feed).getByText('مراجعة مسجّلة').closest('li')!
    expect(within(recordedRow).getByText(ar.lessons.attachments.watchVideo).closest('a')).toHaveAttribute('href', 'https://videos.example.com/review')
    const cancelledRow = within(feed).getByText('درس ملغى').closest('li')!
    expect(within(cancelledRow).queryByText(ar.lessons.attachments.watchVideo)).not.toBeInTheDocument()
    expect(within(cancelledRow).queryByText(ar.myLessons.hub.row.file)).not.toBeInTheDocument()
  })

  it('switches to today and upcoming with its pill: the nearest first, from the academy’s midnight, with its own hint', async () => {
    const api = mockMyLessonsApi(makeMyLessonList([]), makeMyClassList([childOneClass]))
    renderGuardianPage()
    const feed = await screen.findByRole('region', { name: ar.myLessons.feed.title })
    expect(await within(feed).findByText(ar.myLessons.empty.all)).toBeInTheDocument()

    fireEvent.click(within(feed).getByRole('button', { name: ar.myLessons.views.upcoming }))
    await waitFor(() => expect(Object.fromEntries(api.queries.at(-1)!)).toEqual({ from: todayStartInstant(LESSON_TIME_ZONE), order: 'asc', limit: '20' }))
    expect(within(feed).getByText(ar.myLessons.feed.hintUpcoming)).toBeInTheDocument()
    expect(await within(feed).findByText(ar.myLessons.empty.upcoming)).toBeInTheDocument()
    expect(within(feed).getByRole('button', { name: ar.myLessons.views.upcoming })).toHaveAttribute('aria-pressed', 'true')
  })

  it('tells a guardian whose children have no enrollment that there is nothing yet', async () => {
    mockMyLessonsApi(makeMyLessonList([]), makeMyClassList([]))
    renderGuardianPage()
    expect(await screen.findByText(ar.myLessons.empty.noEnrollment)).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('keeps /my-lessons closed to a user without the student or guardian role — the 403 page and no request; a teacher who is also a guardian gets in (J-F11)', async () => {
    const api = mockMyLessonsApi(makeMyLessonList([attended]))
    // A teacher holding lessons.read (the lessons they teach are on /lessons), an admin, and a custom role holding the read keys.
    const teacher = makeUser({ role: 'teacher', roles: ['teacher'], permissions: LESSON_TEACHER_PERMISSIONS })
    const custom = makeUser({ role: null, roles: ['auditor'], permissions: ['lessons.read', 'attendance.read'] })
    for (const user of [teacher, makeUser(), custom]) {
      const { unmount } = renderGuarded(user)
      expect(screen.getByText(ar.errors.forbidden)).toBeInTheDocument()
      expect(screen.queryByText(ar.myLessons.title)).not.toBeInTheDocument()
      unmount()
    }
    expect(api.paths).toEqual([])

    // The gate reads the server role keys, not the single UI role (the API-060 rule).
    renderGuarded(makeUser({ role: 'teacher', roles: ['teacher', 'guardian'], permissions: LESSON_TEACHER_PERMISSIONS }))
    expect(await screen.findByText('المتغيرات وأنواع البيانات')).toBeInTheDocument()
    expect(screen.queryByText(ar.errors.forbidden)).not.toBeInTheDocument()
    expect(api.paths).toContain('/api/me/lessons')
  })
})
