// TEST-363 — the school screens (MOD-21): the office's grades → sections → subjects, students, teachers and grades, a
// teacher's «موادي الدراسية» and a student's «مدرستي». Every request is mocked by method and path; the assertions are on
// what is sent and on what the server's answers show.
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { ar } from '../i18n/ar'
import { TITLES, makeCounts, makeItem, makeProgress, makeWorkspace } from '../learn/learn.fixtures'
import { makeLearningCourse } from '../mySchool/mySchool.fixtures'
import { makeAcademy } from '../test/academy'
import { jsonResponse, mockFetch } from '../test/http'
import { CHILD_ONE, SELF_STUDENT, makeMyLesson, makeMyLessonList } from '../test/myLessons'
import { makeAuth, makeUser, renderWithProviders } from '../test/render'
import {
  GRADE_ID,
  LINK_ID,
  OTHER_SECTION_ID,
  SCHOOL_ADMIN_PERMISSIONS,
  SCHOOL_CLASS_ID,
  SCHOOL_COURSE_ID,
  SCHOOL_SUBJECT_ID,
  SECTION_ID,
  makeGrade,
  makeGradeDetail,
  makeLink,
  makeMySchool,
  makeSchoolStudent,
  makeSection,
  makeSectionDetail,
} from '../test/school'
import { makeSubject } from '../test/subjects'
import { MySchoolPage } from './MySchoolPage'
import { MySchoolSubjectPage } from './MySchoolSubjectPage'
import { MySubjectsPage } from './MySubjectsPage'
import { SchoolGradePage } from './SchoolGradePage'
import { SchoolPage } from './SchoolPage'
import { SchoolSectionPage } from './SchoolSectionPage'
import { SectionSubjectPage } from './SectionSubjectPage'

const s = ar.school

interface Call {
  method: string
  path: string
  body: unknown
}

type Answers = Record<string, unknown | ((body: unknown, path: string) => Response | unknown)>

/** Answers `METHOD /path` (without the query) from `answers`; a Response is sent as it is, anything else as 200. */
function mockApi(answers: Answers) {
  const calls: Call[] = []
  mockFetch((url, init) => {
    const parsed = new URL(url, 'http://localhost')
    const method = init?.method ?? 'GET'
    const body = init?.body ? JSON.parse(String(init.body)) : undefined
    calls.push({ method, path: `${parsed.pathname}${parsed.search}`, body })
    const answer = answers[`${method} ${parsed.pathname}`]
    if (answer === undefined) return jsonResponse(404, { statusCode: 404, message: `no answer for ${method} ${parsed.pathname}` })
    const value = typeof answer === 'function' ? (answer as (body: unknown, path: string) => unknown)(body, `${parsed.pathname}${parsed.search}`) : answer
    return value instanceof Response ? value : jsonResponse(200, value)
  })
  return { calls, writes: () => calls.filter((call) => call.method !== 'GET') }
}

const refusal = (status: number, code: string) => jsonResponse(status, { statusCode: status, code, message: code })
const admin = (permissions = SCHOOL_ADMIN_PERMISSIONS) => makeAuth({ user: makeUser({ permissions }) })
const OVERVIEW = { grades: 1, activeGrades: 1, sections: 2, activeSections: 2, students: 3, teachers: 4, subjects: 5 }
const dialogOf = async (title: string) => (await screen.findByText(title)).closest('[role="dialog"]') as HTMLElement
const button = (within_: HTMLElement, text: string) => within(within_).getByText(text).closest('button')!

describe('«الفصول الدراسية» — the grades (TEST-363)', () => {
  it('filters grades and switches to list view without writing data', async () => {
    const { writes } = mockApi({
      'GET /api/school/overview': OVERVIEW,
      'GET /api/school/grades': { items: [makeGrade(), makeGrade({ id: 'g2', name: { ar: 'الصف الثاني' }, isActive: false })] },
    })
    renderWithProviders(<SchoolPage />, { auth: admin(), route: '/school' })
    await screen.findByTestId(`grade-${GRADE_ID}`)
    await userEvent.type(screen.getByRole('textbox', { name: s.ui.searchGrades }), 'الثاني')
    expect(screen.queryByTestId(`grade-${GRADE_ID}`)).not.toBeInTheDocument()
    expect(screen.getByTestId('grade-g2')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: s.ui.list }))
    expect(within(screen.getByRole('table')).getByText('الصف الثاني')).toBeInTheDocument()
    expect(screen.getByLabelText(s.grades.moveUp.replace('{{name}}', 'الصف الثاني'))).toBeEnabled()
    expect(writes()).toEqual([])
  })

  it('shows the counts and a card per grade with its sections and students, and creates a grade from a name', async () => {
    const answers: Answers = {
      'GET /api/school/overview': OVERVIEW,
      'GET /api/school/grades': { items: [makeGrade(), makeGrade({ id: 'g2', name: { ar: 'الصف الثاني' }, isActive: false, counts: { sections: 0, students: 0, subjects: 0 } })] },
      'POST /api/school/grades': jsonResponse(201, makeGrade({ id: 'g3', name: { ar: 'الصف الثالث' } })),
    }
    const { writes } = mockApi(answers)
    renderWithProviders(<SchoolPage />, { auth: admin(), route: '/school' })

    const card = await screen.findByTestId(`grade-${GRADE_ID}`)
    expect(within(card).getByText('الصف الأول')).toBeInTheDocument()
    expect(within(card).getByText('شعبتان')).toBeInTheDocument()
    expect(within(card).getByText('3 طلاب')).toBeInTheDocument()
    expect(within(card).getByText(ar.labels.active)).toBeInTheDocument()
    expect(within(card).getByText(s.grades.manage)).toBeInTheDocument()
    expect(within(card).getByText(ar.common.edit)).toBeInTheDocument()
    // A grade with sections is never offered for deletion; an empty one is.
    expect(within(card).queryByLabelText(`${s.grades.delete}: الصف الأول`)).not.toBeInTheDocument()
    expect(screen.getByLabelText(`${s.grades.delete}: الصف الثاني`)).toBeInTheDocument()
    expect(within(screen.getByTestId('grade-g2')).getByText(ar.labels.inactive)).toBeInTheDocument()
    expect(within(screen.getByTestId('school-stat-teachers')).getByText('4')).toBeInTheDocument()
    expect(screen.getByLabelText('تقديم «الصف الأول»')).toBeDisabled()

    fireEvent.click(screen.getByText(s.grades.add).closest('button')!)
    const dialog = await dialogOf(s.grades.createTitle)
    fireEvent.click(button(dialog, s.grades.create))
    expect(await within(dialog).findByText(s.form.nameRequired)).toBeInTheDocument()
    await userEvent.type(within(dialog).getByLabelText(s.form.name), 'الصف الثالث')
    fireEvent.click(button(dialog, s.grades.create))
    expect(await screen.findByText('تم إنشاء «الصف الثالث»')).toBeInTheDocument()
    expect(writes()).toEqual([{ method: 'POST', path: '/api/school/grades', body: { name: { ar: 'الصف الثالث' } } }])
  })

  it('puts a taken name on its field, and asks before a grade is deactivated', async () => {
    const { writes } = mockApi({
      'GET /api/school/overview': OVERVIEW,
      'GET /api/school/grades': { items: [makeGrade()] },
      [`PATCH /api/school/grades/${GRADE_ID}`]: (body: unknown) => ((body as { name?: unknown }).name ? refusal(409, 'grade_name_taken') : makeGrade({ isActive: false })),
    })
    renderWithProviders(<SchoolPage />, { auth: admin(), route: '/school' })

    fireEvent.click(await screen.findByLabelText(`${ar.common.edit}: الصف الأول`))
    const dialog = await dialogOf('تعديل «الصف الأول»')
    const name = within(dialog).getByLabelText(s.form.name)
    await userEvent.clear(name)
    await userEvent.type(name, 'الصف الثاني')
    fireEvent.click(button(dialog, ar.common.save))
    expect(await within(dialog).findByText(s.errors.grade_name_taken)).toBeInTheDocument()

    await userEvent.clear(name)
    await userEvent.type(name, 'الصف الأول')
    fireEvent.click(within(dialog).getByRole('switch'))
    fireEvent.click(button(dialog, ar.common.save))
    const confirm = (await screen.findAllByText('إيقاف «الصف الأول»؟')).map((node) => node.closest('[role="dialog"]')).find(Boolean) as HTMLElement
    // Nothing is sent before the answer.
    expect(writes()).toHaveLength(1)
    fireEvent.click(button(confirm, s.grades.deactivate))
    await waitFor(() => expect(writes()[1]).toEqual({ method: 'PATCH', path: `/api/school/grades/${GRADE_ID}`, body: { isActive: false } }))
  })

  it('keeps the subjects list for who manages it, and words a failed read with «try again»', async () => {
    let failed = true
    mockApi({
      'GET /api/school/overview': OVERVIEW,
      'GET /api/school/grades': () => (failed ? jsonResponse(500, { statusCode: 500, message: 'x' }) : { items: [makeGrade()] }),
    })
    renderWithProviders(<SchoolPage />, { auth: admin(['classes.manage']), route: '/school?tab=subjects' })
    // Without `courses.manage` there is no subjects tab, whatever the address says.
    expect(await screen.findByText(s.loadError)).toBeInTheDocument()
    expect(screen.queryByText(s.tabs.subjects)).not.toBeInTheDocument()
    failed = false
    fireEvent.click(screen.getByText(s.retry).closest('button')!)
    expect(await screen.findByTestId(`grade-${GRADE_ID}`)).toBeInTheDocument()
  })
})

describe('one grade (TEST-363)', () => {
  const route = { route: `/school/grades/${GRADE_ID}`, path: '/school/grades/:gradeId' }
  const subjects = { items: [makeSubject({ id: SCHOOL_SUBJECT_ID, name: { ar: 'القرآن الكريم' } }), makeSubject({ id: 'sub-2', name: { ar: 'التربية الوطنية' } }), makeSubject({ id: 'sub-3', name: { ar: 'موقوفة' }, isActive: false })] }

  it('lists its sections and creates one that starts with the grade’s subjects', async () => {
    const { writes } = mockApi({
      [`GET /api/school/grades/${GRADE_ID}`]: makeGradeDetail(),
      'GET /api/subjects': subjects,
      'POST /api/school/sections': jsonResponse(201, makeSectionDetail({ id: 'new', name: { ar: 'الشعبة ج' } })),
    })
    renderWithProviders(<SchoolGradePage />, { auth: admin(), ...route })

    const card = await screen.findByTestId(`section-${SECTION_ID}`)
    expect(within(card).getByText('طالب واحد')).toBeInTheDocument()
    expect(within(card).getByText('مادة واحدة')).toBeInTheDocument()
    expect(within(card).queryByLabelText(`${s.sections.delete}: الشعبة أ`)).not.toBeInTheDocument()
    expect(screen.getByLabelText(`${s.sections.delete}: الشعبة ب`)).toBeInTheDocument()

    fireEvent.click(screen.getByText(s.grade.addSection).closest('button')!)
    const dialog = await dialogOf('شعبة جديدة في «الصف الأول»')
    expect(within(dialog).getByText('القرآن الكريم')).toBeInTheDocument()
    await userEvent.type(within(dialog).getByLabelText(s.form.name), 'الشعبة ج')
    fireEvent.click(button(dialog, s.sections.create))
    expect(await screen.findByText('تم إنشاء «الشعبة ج»')).toBeInTheDocument()
    expect(writes()).toEqual([{ method: 'POST', path: '/api/school/sections', body: { gradeId: GRADE_ID, name: { ar: 'الشعبة ج' }, subjectIds: [SCHOOL_SUBJECT_ID] } }])
  })

  it('starts a new section with the active subjects only: one deactivated in the list would be refused', async () => {
    const grade = makeGradeDetail()
    const { writes } = mockApi({
      [`GET /api/school/grades/${GRADE_ID}`]: { ...grade, subjects: [...grade.subjects, { ...grade.subjects[0], id: 'sub-3', name: { ar: 'موقوفة' } }] },
      'GET /api/subjects': subjects,
      'POST /api/school/sections': jsonResponse(201, makeSectionDetail({ id: 'new', name: { ar: 'الشعبة ج' } })),
    })
    renderWithProviders(<SchoolGradePage />, { auth: admin(), ...route })
    fireEvent.click((await screen.findByText(s.grade.addSection)).closest('button')!)
    const dialog = await dialogOf('شعبة جديدة في «الصف الأول»')
    await userEvent.type(await within(dialog).findByLabelText(s.form.name), 'الشعبة ج')
    expect(within(dialog).queryByText('موقوفة')).not.toBeInTheDocument()
    fireEvent.click(button(dialog, s.sections.create))
    await waitFor(() => expect(writes()).toEqual([{ method: 'POST', path: '/api/school/sections', body: { gradeId: GRADE_ID, name: { ar: 'الشعبة ج' }, subjectIds: [SCHOOL_SUBJECT_ID] } }]))
  })

  it('says that the subjects list could not be read, with «try again», not that every subject is added', async () => {
    let fails = true
    mockApi({
      [`GET /api/school/grades/${GRADE_ID}`]: makeGradeDetail(),
      'GET /api/subjects': () => (fails ? jsonResponse(500, { statusCode: 500, message: 'boom' }) : subjects),
    })
    renderWithProviders(<SchoolGradePage />, { auth: admin(['classes.manage', 'courses.read']), ...route })
    fireEvent.click((await screen.findByText(s.grade.addSubject)).closest('button')!)
    const dialog = await dialogOf('إضافة مادة إلى كل شعب «الصف الأول»')
    expect(await within(dialog).findByText(s.errors.unknown)).toBeInTheDocument()
    expect(within(dialog).queryByText(s.subjects.noneLeft)).not.toBeInTheDocument()
    fails = false
    fireEvent.click(button(dialog, s.retry))
    expect(await within(dialog).findByLabelText(s.subjects.subject)).toBeInTheDocument()
  })

  it('adds a subject to every section, and takes nothing new while the grade is inactive', async () => {
    let grade = makeGradeDetail()
    const { writes } = mockApi({
      [`GET /api/school/grades/${GRADE_ID}`]: () => grade,
      'GET /api/subjects': subjects,
      [`POST /api/school/grades/${GRADE_ID}/subjects`]: () => {
        grade = makeGradeDetail({ isActive: false })
        return { grade, added: 2, skipped: 0 }
      },
    })
    renderWithProviders(<SchoolGradePage />, { auth: admin(['classes.manage', 'courses.read']), ...route })

    fireEvent.click((await screen.findByText(s.grade.addSubject)).closest('button')!)
    const dialog = await dialogOf('إضافة مادة إلى كل شعب «الصف الأول»')
    const select = await within(dialog).findByLabelText(s.subjects.subject)
    // Without `classes.teachers.assign` no teacher can be named.
    expect(within(dialog).queryByLabelText(s.subjects.teacher)).not.toBeInTheDocument()
    fireEvent.mouseDown(select)
    await waitFor(() => expect(document.querySelectorAll('.ant-select-item-option-content')).toHaveLength(2))
    fireEvent.click([...document.querySelectorAll('.ant-select-item-option-content')].find((node) => node.textContent === 'التربية الوطنية')!)
    fireEvent.click(button(dialog, s.subjects.submit))
    expect(await screen.findByText('أُضيفت المادة إلى شعبتين')).toBeInTheDocument()
    expect(writes()).toEqual([{ method: 'POST', path: `/api/school/grades/${GRADE_ID}/subjects`, body: { subjectId: 'sub-2' } }])

    // The grade read again is inactive.
    expect(await screen.findByText(s.grade.inactive)).toBeInTheDocument()
    expect(screen.getByText(s.grade.addSection).closest('button')).toBeDisabled()
    expect(screen.getByText(s.grade.addSubject).closest('button')).toBeDisabled()
  })

  it('says a grade that does not exist does not exist', async () => {
    mockApi({ [`GET /api/school/grades/${GRADE_ID}`]: refusal(404, 'grade_not_found') })
    renderWithProviders(<SchoolGradePage />, { auth: admin(), ...route })
    expect(await screen.findByText(s.grade.notFound)).toBeInTheDocument()
  })
})

describe('one section (TEST-363)', () => {
  const at = (tab = '') => ({ route: `/school/sections/${SECTION_ID}${tab ? `?tab=${tab}` : ''}`, path: '/school/sections/:sectionId' })
  const SECTION = `/api/school/sections/${SECTION_ID}`

  it('opens on the overview in five tabs, and names the subjects without a teacher', async () => {
    mockApi({ [`GET ${SECTION}`]: makeSectionDetail({ subjects: [makeLink(), makeLink({ id: 'l2', subject: { ...makeLink().subject, id: 's2', name: { ar: 'التربية الوطنية' } }, teacher: null })] }) })
    renderWithProviders(<SchoolSectionPage />, { auth: admin(), ...at() })
    expect(await screen.findByText('مواد بلا معلم: التربية الوطنية')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'الصف الأول — الشعبة أ' })).toBeInTheDocument()
    expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual([s.sections.tabs.overview, 'الطلاب (1)', 'المواد الدراسية (1)', 'المعلمون (1)', s.sections.tabs.results])
    expect(screen.getByText('أحمد المعلم')).toBeInTheDocument()
  })

  it('adds several students at once: unplaced ones by default, never one of another section', async () => {
    const free = makeSchoolStudent('student-2', 'علي الطالب')
    const other = makeSchoolStudent('student-3', 'منى الطالبة')
    const { calls, writes } = mockApi({
      [`GET ${SECTION}`]: makeSectionDetail(),
      'GET /api/school/students': (_body: unknown, path: string) =>
        path.includes('placement=unplaced')
          ? { items: [{ student: free, section: null, joinedAt: null }], nextCursor: null }
          : {
              items: [
                { student: free, section: null, joinedAt: null },
                { student: other, section: makeSection({ id: OTHER_SECTION_ID, name: { ar: 'الشعبة ب' } }), joinedAt: '2026-11-30T08:00:00.000Z' },
              ],
              nextCursor: null,
            },
      [`POST ${SECTION}/students`]: makeSectionDetail({ counts: { students: 2, subjects: 1, teachers: 1 }, students: [...makeSectionDetail().students, { joinedAt: '2026-11-30T08:00:00.000Z', student: free }] }),
    })
    renderWithProviders(<SchoolSectionPage />, { auth: admin(), ...at('students') })

    fireEvent.click((await screen.findByText(s.students.add)).closest('button')!)
    const dialog = await dialogOf('إضافة طلاب إلى «الشعبة أ»')
    expect(await within(dialog).findByText('علي الطالب')).toBeInTheDocument()
    expect(within(dialog).queryByText('منى الطالبة')).not.toBeInTheDocument()
    expect(calls.some((call) => call.path === '/api/school/students?placement=unplaced&limit=50')).toBe(true)
    expect(button(dialog, 'إضافة (0)')).toBeDisabled()

    fireEvent.click(within(dialog).getByLabelText(s.students.unplacedOnly))
    expect(await within(dialog).findByText('في الصف الأول — الشعبة ب')).toBeInTheDocument()
    expect(within(dialog).getByLabelText('منى الطالبة')).toBeDisabled()
    fireEvent.click(within(dialog).getByLabelText('علي الطالب'))
    fireEvent.click(button(dialog, 'إضافة (1)'))
    expect(await screen.findByText(s.students.added)).toBeInTheDocument()
    expect(writes()).toEqual([{ method: 'POST', path: `${SECTION}/students`, body: { studentIds: ['student-2'] } }])
    // The page shows the server's answer without another read.
    expect(await screen.findByText('الطلاب (2)')).toBeInTheDocument()
    expect(calls.filter((call) => call.path === SECTION)).toHaveLength(1)
  })

  it('moves a student to another active section and takes one out after a confirmation', async () => {
    const { writes } = mockApi({
      [`GET ${SECTION}`]: makeSectionDetail({ students: [...makeSectionDetail().students, { joinedAt: '2026-11-30T08:00:00.000Z', student: makeSchoolStudent('student-2', 'علي الطالب') }] }),
      'GET /api/school/grades': { items: [makeGrade(), makeGrade({ id: 'empty', counts: { sections: 0, students: 0, subjects: 0 } })] },
      [`GET /api/school/grades/${GRADE_ID}`]: makeGradeDetail(),
      [`POST ${SECTION}/students/transfer`]: { from: makeSectionDetail(), to: makeSectionDetail({ id: OTHER_SECTION_ID, name: { ar: 'الشعبة ب' } }) },
      [`DELETE ${SECTION}/students/student-1`]: makeSectionDetail({ students: [], counts: { students: 0, subjects: 1, teachers: 1 } }),
    })
    renderWithProviders(<SchoolSectionPage />, { auth: admin(), ...at('students') })

    fireEvent.click(await screen.findByLabelText(`${s.students.transferOne}: علي الطالب`))
    const dialog = await dialogOf('نقل الطلاب من «الشعبة أ»')
    fireEvent.mouseDown(await within(dialog).findByLabelText(s.students.transferTo))
    // The section itself is not a target.
    await waitFor(() => expect([...document.querySelectorAll('.ant-select-item-option-content')].map((node) => node.textContent)).toEqual(['الصف الأول — الشعبة ب']))
    fireEvent.click(document.querySelector('.ant-select-item-option-content')!)
    fireEvent.click(button(dialog, s.students.transferSubmit))
    expect(await screen.findByText('تم النقل إلى «الشعبة ب»')).toBeInTheDocument()
    expect(writes()[0]).toEqual({ method: 'POST', path: `${SECTION}/students/transfer`, body: { studentIds: ['student-2'], toSectionId: OTHER_SECTION_ID } })
    await waitFor(() => expect(screen.queryByLabelText(`${s.students.transferOne}: علي الطالب`)).not.toBeInTheDocument())

    fireEvent.click(screen.getByLabelText(`${s.students.remove}: سارة الطالبة`))
    const popup = (await screen.findByText(/إخراج «سارة الطالبة» من الشعبة/)).closest('.ant-popover') as HTMLElement
    fireEvent.click(button(popup, s.students.remove))
    expect(await screen.findByText(s.students.removed)).toBeInTheDocument()
    expect(writes()[1]).toEqual({ method: 'DELETE', path: `${SECTION}/students/student-1`, body: undefined })
    expect(await screen.findByText(s.students.empty)).toBeInTheDocument()
  })

  it('deactivates a subject after a confirmation, activates it again, and offers to remove only an empty one', async () => {
    let link = makeLink()
    const empty = makeLink({ id: 'l2', subject: { ...link.subject, id: 's2', name: { ar: 'التربية الوطنية' } }, stats: { students: 1, lessons: 0, lessonsPublished: 0, exams: 0 } })
    const { writes } = mockApi({
      [`GET ${SECTION}`]: () => makeSectionDetail({ subjects: [link, empty] }),
      'GET /api/subjects': { items: [] },
      [`PATCH /api/school/section-subjects/${LINK_ID}`]: (body: unknown) => {
        link = makeLink({ isActive: (body as { isActive: boolean }).isActive })
        return link
      },
      'DELETE /api/school/section-subjects/l2': refusal(409, 'section_subject_in_use'),
    })
    renderWithProviders(<SchoolSectionPage />, { auth: admin(), ...at('subjects') })

    const card = await screen.findByTestId(`section-subject-${LINK_ID}`)
    expect(within(card).getByText('درسان')).toBeInTheDocument()
    expect(within(card).queryByLabelText(`${s.subjects.remove}: القرآن الكريم`)).not.toBeInTheDocument()
    fireEvent.click(within(card).getByLabelText(`${s.subjects.deactivate}: القرآن الكريم`))
    const confirm = (await screen.findAllByText('إيقاف «القرآن الكريم» في هذه الشعبة؟')).map((node) => node.closest('[role="dialog"]')).find(Boolean) as HTMLElement
    fireEvent.click(button(confirm, s.subjects.deactivate))
    expect(await screen.findByText(s.subjects.deactivated)).toBeInTheDocument()
    fireEvent.click((await screen.findByText(s.subjects.activate)).closest('button')!)
    expect(await screen.findByText(s.subjects.activated)).toBeInTheDocument()
    expect(writes().map((call) => call.body)).toEqual([{ isActive: false }, { isActive: true }])

    fireEvent.click(screen.getByLabelText(`${s.subjects.remove}: التربية الوطنية`))
    const popup = (await screen.findByText(/إزالة «التربية الوطنية» من الشعبة/)).closest('.ant-popover') as HTMLElement
    fireEvent.click(button(popup, s.subjects.remove))
    expect(await screen.findByText(s.errors.section_subject_in_use)).toBeInTheDocument()
  })

  it('changes the teacher of a subject, and only reads the teachers without the key', async () => {
    const { writes } = mockApi({
      [`GET ${SECTION}`]: makeSectionDetail(),
      'GET /api/users': { items: [{ id: 'teacher-2', fullName: 'خالد المعلم', displayName: null, status: 'active', roles: ['teacher'] }], nextCursor: null },
      [`PUT /api/school/section-subjects/${LINK_ID}/teacher`]: makeLink({ teacher: { userId: 'teacher-2', fullName: 'خالد المعلم', displayName: null } }),
    })
    const view = renderWithProviders(<SchoolSectionPage />, { auth: admin(), ...at('teachers') })
    fireEvent.click(await screen.findByLabelText(`${s.teachers.change}: القرآن الكريم`))
    const dialog = await dialogOf('معلم «القرآن الكريم»')
    expect(within(dialog).getByText('المعلم الحالي: أحمد المعلم')).toBeInTheDocument()
    fireEvent.mouseDown(within(dialog).getByLabelText(s.teachers.field))
    await waitFor(() => expect(document.querySelector('.ant-select-item-option-content')?.textContent).toBe('خالد المعلم'))
    fireEvent.click(document.querySelector('.ant-select-item-option-content')!)
    fireEvent.click(button(dialog, ar.common.save))
    expect(await screen.findByText(s.teachers.saved)).toBeInTheDocument()
    expect(writes()).toEqual([{ method: 'PUT', path: `/api/school/section-subjects/${LINK_ID}/teacher`, body: { teacherUserId: 'teacher-2' } }])
    view.unmount()

    renderWithProviders(<SchoolSectionPage />, { auth: admin(['classes.manage']), ...at('teachers') })
    expect(await screen.findByText(s.teachers.noPermission)).toBeInTheDocument()
    expect(screen.queryByLabelText(`${s.teachers.change}: القرآن الكريم`)).not.toBeInTheDocument()
  })

  it('shows each student’s marks per subject with the final grade, and who left; without the key it asks nothing', async () => {
    const cell = { sectionSubjectId: LINK_ID, exams: 2, score: 23, maxScore: 30, percent: 76.67, final: { percent: 80, label: { ar: 'جيد جداً' }, letter: 'B', isPass: true } }
    const { calls } = mockApi({
      [`GET ${SECTION}`]: makeSectionDetail(),
      [`GET ${SECTION}/results`]: {
        subjects: [{ id: LINK_ID, subject: makeLink().subject, isActive: true }],
        students: [
          { student: makeSchoolStudent('student-1', 'سارة الطالبة'), isMember: true, results: [cell] },
          { student: makeSchoolStudent('student-9', 'هدى الطالبة'), isMember: false, results: [{ ...cell, exams: 0, score: 0, maxScore: 0, percent: null, final: null }] },
        ],
      },
    })
    const view = renderWithProviders(<SchoolSectionPage />, { auth: admin(), ...at('results') })
    expect(await screen.findByText('23 / 30')).toBeInTheDocument()
    expect(screen.getByText('(76.67%)')).toBeInTheDocument()
    expect(screen.getByText('النهائية: 80%')).toBeInTheDocument()
    expect(screen.getByText(s.results.left)).toBeInTheDocument()
    expect(screen.getByText(s.results.none)).toBeInTheDocument()
    view.unmount()

    calls.length = 0
    renderWithProviders(<SchoolSectionPage />, { auth: admin(['classes.manage']), ...at('results') })
    expect(await screen.findByText(s.results.noPermission)).toBeInTheDocument()
    expect(calls.map((call) => call.path)).toEqual([SECTION])
  })
})

describe('«موادي الدراسية» of a teacher (TEST-363)', () => {
  const teacher = makeAuth({ user: makeUser({ role: 'teacher', roles: ['teacher'], permissions: ['courses.read', 'classes.read', 'exams.read', 'exams.manage', 'lessons.read', 'enrollments.read', 'grades.read_all'] }) })

  it('lists the subjects assigned to them by grade and section', async () => {
    mockApi({ 'GET /api/me/school/teaching': { items: [makeLink()] } })
    renderWithProviders(<MySubjectsPage />, { auth: teacher, route: '/my-subjects' })
    const group = await screen.findByTestId(`teaching-section-${SECTION_ID}`)
    expect(within(group).getByText('الصف الأول — الشعبة أ')).toBeInTheDocument()
    expect(within(group).getByText('القرآن الكريم')).toBeInTheDocument()
    expect(within(group).getByText('طالب واحد')).toBeInTheDocument()
    expect(within(group).getByLabelText(`${s.teaching.open}: القرآن الكريم`)).toBeInTheDocument()
  })

  it('says when nothing is assigned, and that another teacher’s subject is not theirs', async () => {
    mockApi({ 'GET /api/me/school/teaching': { items: [] }, [`GET /api/school/section-subjects/${LINK_ID}`]: refusal(404, 'section_subject_not_found') })
    const view = renderWithProviders(<MySubjectsPage />, { auth: teacher, route: '/my-subjects' })
    expect(await screen.findByText(s.teaching.empty)).toBeInTheDocument()
    view.unmount()
    renderWithProviders(<SectionSubjectPage source="teacher" />, { auth: teacher, route: `/my-subjects/${LINK_ID}`, path: '/my-subjects/:sectionSubjectId' })
    expect(await screen.findByText(s.workspace.notFound)).toBeInTheDocument()
  })

  it('opens a subject on its lessons with the exams, students, progress, grades and sessions beside them — and no homework', async () => {
    const link = makeLink()
    mockApi({
      [`GET /api/school/section-subjects/${LINK_ID}`]: link,
      [`GET /api/classes/${link.classId}`]: {
        id: link.classId,
        code: 'SCH-AAAAAAAAAA',
        name: { ar: 'القرآن الكريم — الصف الأول — الشعبة أ' },
        capacity: 32767,
        status: 'running',
        startsOn: null,
        endsOn: null,
        notes: null,
        course: { id: link.courseId, code: 'SCH-AAAAAAAAAA', name: { ar: 'القرآن الكريم' }, status: 'published' },
        teachers: [],
        enrolledCount: 1,
        selfEnrollment: false,
        createdAt: '2026-11-30T08:00:00.000Z',
        updatedAt: '2026-11-30T08:00:00.000Z',
      },
      [`GET /api/courses/${link.courseId}/curriculum`]: { courseId: link.courseId, courseCode: 'SCH', canManage: true, sections: [], looseItems: [] },
    })
    renderWithProviders(<SectionSubjectPage source="teacher" />, { auth: teacher, route: `/my-subjects/${LINK_ID}`, path: '/my-subjects/:sectionSubjectId' })
    expect(await screen.findByRole('heading', { name: 'القرآن الكريم' })).toBeInTheDocument()
    const tabs = s.workspace.tabs
    expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual([tabs.lessons, tabs.exams, 'الطلاب (1)', tabs.progress, tabs.grades, tabs.sessions])
    // The teacher writes the lessons of their own subject.
    expect(await screen.findByText(ar.curriculum.level.add)).toBeInTheDocument()
  })
})

describe('the workspace of a subject for the office (TEST-363)', () => {
  it('leaves the lessons to who may read them: the server answers them to their teacher and to `courses.manage` only', async () => {
    const link = makeLink()
    const { calls } = mockApi({
      [`GET /api/school/section-subjects/${LINK_ID}`]: link,
      [`GET /api/classes/${link.classId}`]: {
        id: link.classId,
        code: 'SCH-AAAAAAAAAA',
        name: { ar: 'القرآن الكريم — الصف الأول — الشعبة أ' },
        capacity: 32767,
        status: 'running',
        startsOn: null,
        endsOn: null,
        notes: null,
        course: { id: link.courseId, code: 'SCH-AAAAAAAAAA', name: { ar: 'القرآن الكريم' }, status: 'published' },
        teachers: [],
        enrolledCount: 1,
        selfEnrollment: false,
        createdAt: '2026-11-30T08:00:00.000Z',
        updatedAt: '2026-11-30T08:00:00.000Z',
      },
      [`GET /api/classes/${link.classId}/enrollments`]: { items: [], nextCursor: null },
    })
    // The seeded staff: the structure and the students, neither the courses nor the grades.
    const staff = admin(['classes.manage', 'classes.read', 'courses.read', 'enrollments.read', 'enrollments.manage'])
    renderWithProviders(<SectionSubjectPage source="office" />, { auth: staff, route: `/school/subjects/${LINK_ID}`, path: '/school/subjects/:sectionSubjectId' })
    expect(await screen.findByRole('heading', { name: 'القرآن الكريم' })).toBeInTheDocument()
    expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual(['الطلاب (1)', s.workspace.tabs.progress])
    expect(calls.some((call) => call.path.includes('/curriculum'))).toBe(false)
  })
})

describe('«مدرستي» of a student (TEST-363)', () => {
  const student = makeAuth({ user: makeUser({ role: 'student', roles: ['student'], permissions: ['courses.read', 'exams.take', 'grades.read_own'] }) })

  it('shows the grade and section and a card per subject with its teacher, lessons, exams and progress', async () => {
    mockApi({ 'GET /api/me/school': makeMySchool() })
    renderWithProviders(<MySchoolPage />, { auth: student, route: '/my-school' })
    expect(await screen.findByTestId('my-school-section')).toHaveTextContent('الصف الأول — الشعبة أ')
    const card = screen.getByTestId(`my-school-subject-${LINK_ID}`)
    expect(within(card).getByText('القرآن الكريم')).toBeInTheDocument()
    expect(within(card).getByText('أحمد المعلم')).toBeInTheDocument()
    expect(within(card).getByText('درسان')).toBeInTheDocument()
    expect(within(card).getByRole('progressbar')).toHaveAttribute('aria-valuenow', '50')
    expect(within(card).getByRole('link', { name: 'فتح مادة القرآن الكريم' })).toHaveAttribute('href', `/my-school/${LINK_ID}`)
  })

  // CH-0402: «مدرستي» is the one place of a school student's lessons — a card counts its curriculum lessons (API-341)
  // and the lessons the teacher adds to the subject's class (API-101, not cancelled), as «دوراتي» does.
  const MATH_LINK_ID = '0193b000-0000-7000-8000-00000000b202'
  const MATH_CLASS_ID = '0193b000-0000-7000-8000-00000000b402'
  /** The Quran subject of makeMySchool() (2 curriculum lessons) and a maths subject whose teacher only adds class lessons. */
  const twoSubjects = () => {
    const quran = makeMySchool().subjects[0]!
    const maths = {
      ...quran,
      id: MATH_LINK_ID,
      subject: { ...quran.subject, id: '0193a000-0000-7000-8000-00000000a002', code: 'SUB-00002', name: { ar: 'الرياضيات' }, description: null },
      classId: MATH_CLASS_ID,
      lessonsPublished: 0,
      exams: 0,
      progress: { percent: null, completed: 0, required: 0 },
    }
    return makeMySchool({ subjects: [quran, maths] })
  }
  const classLesson = (id: string, classId: string, overrides: Partial<ReturnType<typeof makeMyLesson>> = {}) =>
    makeMyLesson({ id, class: { ...makeMyLesson().class, id: classId }, student: { ...SELF_STUDENT, id: student.user!.id }, ...overrides })

  it('counts the lessons the teacher adds to a subject’s class beside its curriculum lessons (CH-0402)', async () => {
    const { calls } = mockApi({
      'GET /api/me/school': twoSubjects(),
      'GET /api/me/lessons': makeMyLessonList([
        classLesson('l1', SCHOOL_CLASS_ID),
        classLesson('l2', MATH_CLASS_ID),
        classLesson('l3', MATH_CLASS_ID),
        classLesson('l4', MATH_CLASS_ID, { status: 'cancelled' }),
        // A child's lesson (API-101 lists a guardian's children too) and a lesson of another class count nowhere.
        classLesson('l5', MATH_CLASS_ID, { relation: 'child', student: CHILD_ONE }),
        classLesson('l6', '0193b000-0000-7000-8000-00000000b403'),
      ]),
    })
    renderWithProviders(<MySchoolPage />, { auth: student, route: '/my-school' })

    const maths = await screen.findByTestId(`my-school-subject-${MATH_LINK_ID}`)
    await waitFor(() => expect(within(maths).getByTestId(`my-school-lessons-${MATH_LINK_ID}`)).toHaveTextContent('درسان'))
    expect(within(maths).getByText('الحصص المباشرة: 2')).toBeInTheDocument()
    expect(within(maths).queryByText(s.mySchool.noLessons)).not.toBeInTheDocument()
    expect(within(maths).queryByRole('progressbar')).not.toBeInTheDocument()

    const quran = screen.getByTestId(`my-school-subject-${LINK_ID}`)
    expect(within(quran).getByTestId(`my-school-lessons-${LINK_ID}`)).toHaveTextContent('3 دروس')
    // The progress bar stays the curriculum's (the server's numbers).
    expect(within(quran).getByRole('progressbar')).toHaveAttribute('aria-valuenow', '50')
    expect(within(quran).queryByText(/الحصص المباشرة/)).not.toBeInTheDocument()

    // «الدروس» = (2 + 1) + (0 + 2); one read of API-101 for the whole page.
    expect(screen.getByTestId('my-school-stat-lessons')).toHaveTextContent(/^5$/)
    expect(calls.filter((call) => call.path.startsWith('/api/me/lessons'))).toHaveLength(1)
  })

  it('keeps the cards and their curriculum counts when the class lessons cannot be read (CH-0402)', async () => {
    const { calls } = mockApi({ 'GET /api/me/school': twoSubjects(), 'GET /api/me/lessons': refusal(500, 'internal_error') })
    renderWithProviders(<MySchoolPage />, { auth: student, route: '/my-school' })

    const maths = await screen.findByTestId(`my-school-subject-${MATH_LINK_ID}`)
    await waitFor(() => expect(calls.some((call) => call.path.startsWith('/api/me/lessons'))).toBe(true))
    // Let the refused read settle.
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(within(maths).getByTestId(`my-school-lessons-${MATH_LINK_ID}`)).toHaveTextContent('لا دروس')
    expect(within(maths).getByText(s.mySchool.noLessons)).toBeInTheDocument()
    const quran = screen.getByTestId(`my-school-subject-${LINK_ID}`)
    expect(within(quran).getByTestId(`my-school-lessons-${LINK_ID}`)).toHaveTextContent('درسان')
    expect(within(quran).getByRole('progressbar')).toHaveAttribute('aria-valuenow', '50')
    expect(screen.getByTestId('my-school-stat-lessons')).toHaveTextContent(/^2$/)
    // No error banner on the card page.
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('sends a student outside any section to «دوراتي», and words an inactive section', async () => {
    mockApi({ 'GET /api/me/school': { section: null, subjects: [] } })
    const view = renderWithProviders(<MySchoolPage />, { auth: student, route: '/my-school' })
    expect(await screen.findByText(s.mySchool.empty)).toBeInTheDocument()
    expect(screen.getByText(s.mySchool.toCourses).closest('button')).toBeInTheDocument()
    view.unmount()
    mockApi({ 'GET /api/me/school': makeMySchool({ section: { ...makeMySchool().section!, isActive: false }, subjects: [] }) })
    renderWithProviders(<MySchoolPage />, { auth: student, route: '/my-school' })
    expect(await screen.findByText(s.mySchool.inactive)).toBeInTheDocument()
  })

  it('completes a PDF of a subject with «إكمال الدرس»: its row is ticked, the subject’s percent moves, and no course is declared complete (TEST-365)', async () => {
    const DONE_AT = '2026-11-30T09:00:00.000Z'
    const enrolled = makeLearningCourse()
    const base = makeWorkspace({ isSchoolSubject: true, course: { ...makeWorkspace().course, id: SCHOOL_COURSE_ID } })
    // The PDF is the last required lesson left, so the answer says every one is completed.
    const done = makeCounts({ total: 4, required: 3, completed: 3, completedRequired: 3, percent: 100, isComplete: true, completedAt: DONE_AT })
    const second = { ...base.sections[1]!, items: base.sections[1]!.items.map((item, index) => (index === 0 ? { ...item, state: 'completed' as const, completedAt: DONE_AT } : item)) }
    const after = { ...base, sections: [base.sections[0]!, second], progress: done }
    let completed = false
    const { writes } = mockApi({
      'GET /api/academy': makeAcademy(),
      'GET /api/me/school': makeMySchool(),
      'GET /api/me/learning': { items: [{ ...enrolled, class: { ...enrolled.class, id: SCHOOL_CLASS_ID }, course: { ...enrolled.course, id: SCHOOL_COURSE_ID } }] },
      'GET /api/me/lessons': makeMyLessonList([]),
      'GET /api/me/exams': { items: [], nextCursor: null },
      [`GET /api/me/learning/courses/${SCHOOL_COURSE_ID}`]: () => (completed ? after : base),
      'GET /api/me/learning/items/i3': makeItem('i3', { courseId: SCHOOL_COURSE_ID }),
      'POST /api/me/learning/items/i3/visit': { progress: makeProgress({ state: 'in_progress' }) },
      'POST /api/me/learning/items/i3/complete': () => {
        completed = true
        return { progress: makeProgress({ state: 'completed', completedAt: DONE_AT, completionSource: 'manual' }), section: second.progress, course: done, completedNow: true, certificate: null }
      },
    })
    renderWithProviders(<MySchoolSubjectPage />, { auth: student, route: `/my-school/${LINK_ID}?lesson=i3`, path: '/my-school/:subjectId' })

    const percent = await screen.findByTestId('my-school-subject-progress')
    const player = await screen.findByRole('region', { name: ar.myLessons.hub.player.label })
    const complete = (await within(player).findByText('إكمال الدرس')).closest('button')!
    await waitFor(() => expect(percent).toHaveTextContent('33٪'))
    const row = screen.getByText(TITLES.i3, { selector: '.hub-row__title, .hub-row__title *' }).closest('li')!
    expect(row.querySelector('.hub-row__number .anticon-check-circle')).toBeNull()

    fireEvent.click(complete)
    expect(await within(player).findByText('مكتمل', { selector: 'strong' })).toBeInTheDocument()
    await waitFor(() => expect(percent).toHaveTextContent('100٪'))
    expect(row.querySelector('.hub-row__number .anticon-check-circle')).not.toBeNull()
    expect(within(row).getByText(ar.myLessons.hub.row.completed)).toBeInTheDocument()
    expect(within(player).queryByText('إكمال الدرس')).not.toBeInTheDocument()
    expect(writes().filter((call) => call.path.endsWith('/complete'))).toHaveLength(1)
    // MOD-21: the lessons of a subject go on all year.
    expect(screen.queryByText('أتممت جميع دروس الدورة المطلوبة')).not.toBeInTheDocument()
  })

  it('does not open a subject of another section', async () => {
    mockApi({ 'GET /api/me/school': makeMySchool(), 'GET /api/me/learning': { items: [] } })
    renderWithProviders(<MySchoolSubjectPage />, { auth: student, route: '/my-school/other', path: '/my-school/:subjectId' })
    expect(await screen.findByText(s.mySchool.notFound)).toBeInTheDocument()
  })
})
