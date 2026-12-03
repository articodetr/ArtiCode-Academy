// TEST-367 — «مدرستي» works as «دوراتي» (CH-0403): choosing a subject card shows its lessons, exams and grades below the
// cards on the same page — the card framed in blue, one subject at a time, the choice in the address (`?subject=`) so a
// reload, the browser's back and forward and a shared link keep it — and the former page of a subject redirects there.
// Moved here from School.test.tsx: the completion of a subject's PDF (TEST-365) and «a subject of another section».
// Every request is mocked by method and path; the assertions are on the server's answers as the page shows them.
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { useLocation } from 'react-router'
import { beforeEach, describe, expect, it } from 'vitest'
import type { MyLearningCourse } from '../api/learning'
import type { MySchoolSubject } from '../api/school'
import { ar } from '../i18n/ar'
import { TITLES, makeCounts, makeItem, makeProgress, makeWorkspace } from '../learn/learn.fixtures'
import { resetWatchedMemory } from '../learn/watched.store'
import { makeLearningCourse } from '../mySchool/mySchool.fixtures'
import { makeAcademy } from '../test/academy'
import { jsonResponse, mockFetch } from '../test/http'
import { makeFinalGrade, makeMyGradeItem, makeMyGradeList } from '../test/myGrades'
import { makeMyLessonList } from '../test/myLessons'
import { renderInDataRouter, goBack } from '../test/navigation'
import { makeAuth, makeUser, renderWithProviders } from '../test/render'
import { LINK_ID, SCHOOL_CLASS_ID, SCHOOL_COURSE_ID, makeMySchool } from '../test/school'
import { MySchoolPage, MySchoolSubjectRedirect } from './MySchoolPage'

const s = ar.school.mySchool
const hub = ar.myLessons.hub

const MATH_LINK_ID = '0193b000-0000-7000-8000-00000000b202'
const MATH_CLASS_ID = '0193b000-0000-7000-8000-00000000b402'
const MATH_COURSE_ID = '0193b000-0000-7000-8000-00000000b502'

const student = makeAuth({ user: makeUser({ role: 'student', roles: ['student'], permissions: ['courses.read', 'exams.take', 'grades.read_own'] }) })

/** The Quran subject of makeMySchool() (2 curriculum lessons) and a maths subject with no lesson published yet. */
function twoSubjects() {
  const quran = makeMySchool().subjects[0]!
  const maths: MySchoolSubject = {
    ...quran,
    id: MATH_LINK_ID,
    subject: { ...quran.subject, id: '0193a000-0000-7000-8000-00000000a002', code: 'SUB-00002', name: { ar: 'الرياضيات' }, description: null },
    courseId: MATH_COURSE_ID,
    classId: MATH_CLASS_ID,
    lessonsPublished: 0,
    exams: 0,
    progress: { percent: null, completed: 0, required: 0 },
  }
  return makeMySchool({ subjects: [quran, maths] })
}

/** The student's own enrollments in the two subjects' hidden courses (API-229 `school=only`). */
function enrollments(): MyLearningCourse[] {
  const base = makeLearningCourse()
  return [
    { ...base, class: { ...base.class, id: SCHOOL_CLASS_ID }, course: { ...base.course, id: SCHOOL_COURSE_ID, name: { ar: 'القرآن الكريم — الصف الأول — الشعبة أ' } } },
    { ...base, enrollmentId: '0195a000-0000-7000-8000-00000000c009', class: { ...base.class, id: MATH_CLASS_ID }, course: { ...base.course, id: MATH_COURSE_ID, name: { ar: 'الرياضيات — الصف الأول' } }, lastLesson: null },
  ]
}

const quranWorkspace = () => makeWorkspace({ isSchoolSubject: true, course: { ...makeWorkspace().course, id: SCHOOL_COURSE_ID } })
const mathsWorkspace = () => makeWorkspace({ isSchoolSubject: true, course: { ...makeWorkspace().course, id: MATH_COURSE_ID }, sections: [], progress: makeCounts(), resume: null })

type Answers = Record<string, unknown | ((path: string) => unknown)>

/** Answers `METHOD /path` (the query aside); records every request with its query. */
function serve(extra: Answers = {}) {
  const answers: Answers = {
    'GET /api/academy': makeAcademy(),
    'GET /api/me/school': twoSubjects(),
    'GET /api/me/learning': { items: enrollments() },
    'GET /api/me/lessons': makeMyLessonList([]),
    'GET /api/me/exams': { items: [], nextCursor: null },
    [`GET /api/me/learning/courses/${SCHOOL_COURSE_ID}`]: quranWorkspace(),
    [`GET /api/me/learning/courses/${MATH_COURSE_ID}`]: mathsWorkspace(),
    'GET /api/me/learning/items/i3': makeItem('i3', { courseId: SCHOOL_COURSE_ID }),
    'POST /api/me/learning/items/i3/visit': { progress: makeProgress({ state: 'in_progress' }) },
    ...extra,
  }
  const calls: string[] = []
  mockFetch((url, init) => {
    const parsed = new URL(url, 'http://localhost')
    const method = init?.method ?? 'GET'
    calls.push(`${method} ${parsed.pathname}${parsed.search}`)
    const answer = answers[`${method} ${parsed.pathname}`]
    if (answer === undefined) return jsonResponse(404, { statusCode: 404, message: `no answer for ${method} ${parsed.pathname}` })
    const value = typeof answer === 'function' ? (answer as (path: string) => unknown)(`${parsed.pathname}${parsed.search}`) : answer
    return value instanceof Response ? value : jsonResponse(200, value)
  })
  return { calls }
}

/** The address with its query: the chosen subject and the opened lesson live there. */
function AddressProbe() {
  const { pathname, search } = useLocation()
  return <output data-testid="location">{`${pathname}${search}`}</output>
}

function renderSchool(route = '/my-school') {
  return renderWithProviders(
    <>
      <MySchoolPage />
      <AddressProbe />
    </>,
    { auth: student, route, path: '/my-school' },
  )
}

const card = (id: string) => screen.getByTestId(`my-school-subject-${id}`)
const panelOf = (name: string) => screen.queryByRole('region', { name: hub.panel.label.replace('{{course}}', name) })
const learningReads = (calls: string[]) => calls.filter((call) => call.startsWith('GET /api/me/learning?'))

beforeEach(() => {
  window.localStorage.clear()
  resetWatchedMemory()
})

describe('«مدرستي» — a subject’s lessons below the cards (TEST-367, CH-0403)', () => {
  it('shows no subject until a card is chosen, then that subject’s lessons below the cards, framed and scrolled to', async () => {
    const scrolled: Element[] = []
    const original = Element.prototype.scrollIntoView
    Element.prototype.scrollIntoView = function scrollIntoView(this: Element) {
      scrolled.push(this)
    }
    try {
      const { calls } = serve()
      renderSchool()
      const quran = await screen.findByTestId(`my-school-subject-${LINK_ID}`)
      // Nothing is chosen yet: no panel, and API-229 is not read before a choice.
      expect(screen.queryByTestId(`my-school-panel-${LINK_ID}`)).not.toBeInTheDocument()
      expect(learningReads(calls)).toHaveLength(0)

      fireEvent.click(within(quran).getByRole('button', { name: 'فتح مادة القرآن الكريم' }))

      expect(screen.getByTestId('location')).toHaveTextContent(`/my-school?subject=${LINK_ID}`)
      const panel = await screen.findByTestId(`my-school-panel-${LINK_ID}`)
      // The cards stay above; the chosen one has the frame of a chosen course of «دوراتي».
      expect(card(LINK_ID)).toHaveClass('is-active')
      expect(within(card(LINK_ID)).getByRole('button', { name: s.select.replace('{{name}}', 'القرآن الكريم') })).toHaveAttribute('aria-pressed', 'true')
      expect(card(MATH_LINK_ID)).not.toHaveClass('is-active')
      // The panel is titled with the subject («دروس: القرآن الكريم»), lists its levels and lessons, and has both tabs.
      const lessons = await within(panel).findByRole('region', { name: hub.panel.label.replace('{{course}}', 'القرآن الكريم') })
      expect(within(lessons).getByRole('heading', { level: 2 })).toHaveTextContent(`${hub.panel.title} القرآن الكريم`)
      expect(await within(lessons).findByText(TITLES.i1)).toBeInTheDocument()
      expect(within(lessons).getByText(TITLES.i3)).toBeInTheDocument()
      expect(within(panel).getAllByRole('tab').map((tab) => tab.textContent)).toEqual([s.tabs.lessons, s.tabs.grades])
      // «تابع من حيث توقفت» and the filters of «دوراتي».
      expect(within(lessons).getByText(hub.panel.resume)).toBeInTheDocument()
      expect(within(lessons).getByRole('group', { name: hub.filters.label })).toBeInTheDocument()
      // No «رجوع إلى مدرستي» and no second big header of the subject.
      expect(screen.queryByText(s.back)).not.toBeInTheDocument()
      expect(document.querySelectorAll('.hub-header')).toHaveLength(1)
      // Brought into view, as «دوراتي» does.
      expect(scrolled.some((element) => element.classList.contains('hub-panel-anchor'))).toBe(true)
    } finally {
      Element.prototype.scrollIntoView = original
    }
  })

  it('replaces the panel with another subject’s, one at a time, and leaves the previous subject’s lesson behind', async () => {
    const { calls } = serve()
    renderSchool(`/my-school?subject=${LINK_ID}&course=${SCHOOL_COURSE_ID}&lesson=i3`)
    // The address opened a lesson of the Quran subject in its popup.
    expect(await screen.findByRole('region', { name: hub.player.label })).toBeInTheDocument()
    expect(await screen.findByTestId(`my-school-panel-${LINK_ID}`)).toBeInTheDocument()

    // The whole card chooses (its own button covers it).
    fireEvent.click(within(card(MATH_LINK_ID)).getByRole('button', { name: s.select.replace('{{name}}', 'الرياضيات') }))

    expect(screen.getByTestId('location')).toHaveTextContent(new RegExp(`^/my-school\\?subject=${MATH_LINK_ID}$`))
    expect(await screen.findByTestId(`my-school-panel-${MATH_LINK_ID}`)).toBeInTheDocument()
    expect(screen.queryByTestId(`my-school-panel-${LINK_ID}`)).not.toBeInTheDocument()
    await waitFor(() => expect(screen.queryByRole('region', { name: hub.player.label })).not.toBeInTheDocument())
    expect(card(MATH_LINK_ID)).toHaveClass('is-active')
    expect(card(LINK_ID)).not.toHaveClass('is-active')
    // A subject without a published lesson says so in its panel.
    expect(await screen.findByText(hub.emptyCourse_subject)).toBeInTheDocument()
    // The cards are still there, and API-229 was read once for both subjects.
    expect(card(LINK_ID)).toBeInTheDocument()
    expect(learningReads(calls)).toEqual(['GET /api/me/learning?school=only'])
    expect(panelOf('القرآن الكريم')).not.toBeInTheDocument()
  })

  it('keeps the chosen subject on the browser’s back and forward', async () => {
    serve()
    const { router } = renderInDataRouter(<MySchoolPage />, { auth: student, path: '/my-school', previous: '/start' })
    fireEvent.click(within(await screen.findByTestId(`my-school-subject-${LINK_ID}`)).getByRole('button', { name: 'فتح مادة القرآن الكريم' }))
    expect(await screen.findByTestId(`my-school-panel-${LINK_ID}`)).toBeInTheDocument()
    fireEvent.click(within(card(MATH_LINK_ID)).getByRole('button', { name: 'فتح مادة الرياضيات' }))
    expect(await screen.findByTestId(`my-school-panel-${MATH_LINK_ID}`)).toBeInTheDocument()

    await goBack(router)
    expect(router.state.location.search).toBe(`?subject=${LINK_ID}`)
    expect(await screen.findByTestId(`my-school-panel-${LINK_ID}`)).toBeInTheDocument()
    expect(card(LINK_ID)).toHaveClass('is-active')

    await goBack(router)
    expect(router.state.location.search).toBe('')
    await waitFor(() => expect(screen.queryByTestId(`my-school-panel-${LINK_ID}`)).not.toBeInTheDocument())

    await act(async () => {
      await router.navigate(1)
    })
    expect(await screen.findByTestId(`my-school-panel-${LINK_ID}`)).toBeInTheDocument()
  })

  it('completes a PDF of a subject with «إكمال الدرس»: its row is ticked, the card’s progress moves, and no course is declared complete (TEST-365)', async () => {
    const DONE_AT = '2026-11-30T09:00:00.000Z'
    const base = quranWorkspace()
    // The PDF is the last required lesson left, so the answer says every one is completed.
    const done = makeCounts({ total: 4, required: 3, completed: 3, completedRequired: 3, percent: 100, isComplete: true, completedAt: DONE_AT })
    const second = { ...base.sections[1]!, items: base.sections[1]!.items.map((item, index) => (index === 0 ? { ...item, state: 'completed' as const, completedAt: DONE_AT } : item)) }
    const after = { ...base, sections: [base.sections[0]!, second], progress: done }
    let completed = false
    const { calls } = serve({
      [`GET /api/me/learning/courses/${SCHOOL_COURSE_ID}`]: () => (completed ? after : base),
      'POST /api/me/learning/items/i3/complete': () => {
        completed = true
        return { progress: makeProgress({ state: 'completed', completedAt: DONE_AT, completionSource: 'manual' }), section: second.progress, course: done, completedNow: true, certificate: null }
      },
    })
    renderSchool(`/my-school?subject=${LINK_ID}&lesson=i3`)

    const player = await screen.findByRole('region', { name: hub.player.label })
    const complete = (await within(player).findByText('إكمال الدرس')).closest('button')!
    // The card follows the workspace's counts (1 of 3 required — 33 %), not API-341's older 50 %.
    const bar = () => card(LINK_ID).querySelector('[role="progressbar"]')!
    await waitFor(() => expect(bar()).toHaveAttribute('aria-valuenow', '33'))
    expect(screen.getByTestId(`my-school-progress-${LINK_ID}`)).toHaveTextContent('1 / 3')
    const row = screen.getByText(TITLES.i3, { selector: '.hub-row__title, .hub-row__title *' }).closest('li')!
    expect(row.querySelector('.hub-row__number .anticon-check-circle')).toBeNull()

    fireEvent.click(complete)
    expect(await within(player).findByText('مكتمل', { selector: 'strong' })).toBeInTheDocument()
    await waitFor(() => expect(bar()).toHaveAttribute('aria-valuenow', '100'))
    expect(screen.getByTestId(`my-school-progress-${LINK_ID}`)).toHaveTextContent('3 / 3')
    expect(row.querySelector('.hub-row__number .anticon-check-circle')).not.toBeNull()
    expect(within(row).getByText(hub.row.completed)).toBeInTheDocument()
    expect(within(player).queryByText('إكمال الدرس')).not.toBeInTheDocument()
    expect(calls.filter((call) => call.endsWith('/complete'))).toHaveLength(1)
    // MOD-21: the lessons of a subject go on all year.
    expect(screen.queryByText('أتممت جميع دروس الدورة المطلوبة')).not.toBeInTheDocument()

    // Closing the lesson keeps the subject and its lessons on the page.
    fireEvent.click(within(player).getByRole('button', { name: hub.player.close }))
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent(new RegExp(`^/my-school\\?subject=${LINK_ID}$`)))
    expect(screen.getByTestId(`my-school-panel-${LINK_ID}`)).toBeInTheDocument()
    expect(screen.getByText(TITLES.i1, { selector: '.hub-row__title, .hub-row__title *' })).toBeInTheDocument()
  })

  it('shows «درجاتي» of the chosen subject: the student’s own final grade and scores in its class', async () => {
    const grades = makeMyGradeItem({ class: { ...makeMyGradeItem().class, id: SCHOOL_CLASS_ID }, student: { ...makeMyGradeItem().student, id: makeLearningCourse().student.id }, final: makeFinalGrade() })
    const { calls } = serve({ 'GET /api/me/grades': makeMyGradeList([grades]) })
    renderSchool(`/my-school?subject=${LINK_ID}`)
    const panel = await screen.findByTestId(`my-school-panel-${LINK_ID}`)
    fireEvent.click(within(panel).getByRole('tab', { name: s.tabs.grades }))

    const section = await within(panel).findByRole('region', { name: `${s.tabs.grades}: القرآن الكريم` })
    expect(await within(section).findByTestId('my-school-grades')).toBeInTheDocument()
    expect(within(section).getByTestId('my-final-grade')).toHaveTextContent('86.4')
    expect(calls).toContain(`GET /api/me/grades?classId=${SCHOOL_CLASS_ID}&studentId=${makeLearningCourse().student.id}`)
  })

  it('does not open a subject of another section, and keeps the cards', async () => {
    const { calls } = serve()
    renderSchool('/my-school?subject=other')
    expect(await screen.findByTestId('my-school-subject-gone')).toHaveTextContent(s.notFound)
    expect(card(LINK_ID)).not.toHaveClass('is-active')
    expect(learningReads(calls)).toHaveLength(0)
  })

  it('redirects the former page of a subject to «مدرستي» with that subject chosen, its lesson kept', async () => {
    renderWithProviders(<MySchoolSubjectRedirect />, {
      auth: student,
      route: `/my-school/${LINK_ID}?course=${SCHOOL_COURSE_ID}&lesson=i3`,
      path: '/my-school/:subjectId',
      routes: { '/my-school': <AddressProbe /> },
    })
    expect(await screen.findByTestId('location')).toHaveTextContent(`/my-school?subject=${LINK_ID}&course=${SCHOOL_COURSE_ID}&lesson=i3`)
  })
})
