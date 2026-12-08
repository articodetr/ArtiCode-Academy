// UX-02/UX-03 (D-R214, D-R215, TEST-395): the role homes start with the school — the teacher's «موادي», the learner's
// «مدرستي» (a card per child for a guardian) — and the academy's offering leaves the other side out.
import { screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { AcademyOffering } from '../api/academy'
import { ar } from '../i18n/ar'
import { DashboardPage } from '../pages/DashboardPage'
import { makeAcademy } from '../test/academy'
import { makeClass, makeClassTeacher } from '../test/classes'
import { jsonResponse, mockFetch } from '../test/http'
import { LINK_ID, MY_SCHOOL_SELF, makeLink, makeMySchool } from '../test/school'
import { makeAuth, makeUser, renderWithProviders } from '../test/render'
import { mySchoolLink, schoolsToShow } from './homes.data'
import { LearnerSchool } from './LearnerSchool'

const academyOffering = (kind: AcademyOffering | null) =>
  makeAcademy({ timezone: 'UTC', settings: { ...makeAcademy().settings, offering: { kind } } })

function mockTeacherApi(kind: AcademyOffering | null, teaching = [makeLink()]) {
  const urls: string[] = []
  mockFetch((url) => {
    urls.push(url)
    const { pathname, searchParams } = new URL(url, 'http://localhost')
    if (pathname === '/api/academy') return jsonResponse(200, academyOffering(kind))
    if (pathname === '/api/me/school/teaching') return jsonResponse(200, { items: teaching })
    if (pathname === '/api/lessons') return jsonResponse(200, { items: [], nextCursor: null })
    if (pathname === '/api/classes') {
      const items = searchParams.get('status') === 'running' ? [makeClass({ status: 'running', name: { ar: 'فصل البرمجة' }, teachers: [makeClassTeacher()] })] : []
      return jsonResponse(200, { items, nextCursor: null })
    }
    if (pathname === '/api/me/notifications') return jsonResponse(200, { items: [], nextCursor: null })
    return jsonResponse(404, { statusCode: 404, message: `unexpected ${url}` })
  })
  return urls
}

const TEACHER = makeUser({ role: 'teacher', roles: ['teacher'], permissions: ['classes.read', 'lessons.read'] })

describe('UX-03 — the teacher starts with «موادي»', () => {
  it('shows a card per school subject with its grade, section, students and published lessons, opening the subject', async () => {
    mockTeacherApi(null, [makeLink({ stats: { students: 7, lessons: 4, lessonsPublished: 3, exams: 1 } })])
    renderWithProviders(<DashboardPage />, { auth: makeAuth({ user: TEACHER }) })

    const card = await screen.findByTestId(`home-subject-${LINK_ID}`)
    const panel = screen.getByTestId('home-teacher-subjects')
    expect(within(panel).getByText(ar.dashboard.homes.teacherSubjects)).toBeInTheDocument()
    expect(within(panel).getByText(ar.dashboard.homes.allSubjects).closest('a')).toHaveAttribute('href', '/my-subjects')
    expect(within(card).getByText(/7 طلاب/)).toBeInTheDocument()
    expect(within(card).getByText(/3 دروس/)).toBeInTheDocument()
    // The classes card of the training courses still shows when the academy offers both.
    expect(await screen.findByText('فصل البرمجة')).toBeInTheDocument()
  })

  it('shows nothing of the school to a teacher who teaches no subject of it', async () => {
    const urls = mockTeacherApi(null, [])
    renderWithProviders(<DashboardPage />, { auth: makeAuth({ user: TEACHER }) })
    expect(await screen.findByText('فصل البرمجة')).toBeInTheDocument()
    expect(urls).toContain('/api/me/school/teaching')
    expect(screen.queryByTestId('home-teacher-subjects')).toBeNull()
  })

  it('a school-only academy (UX-02) drops the training classes card; a courses-only one never reads the school', async () => {
    const urls = mockTeacherApi('school')
    const view = renderWithProviders(<DashboardPage />, { auth: makeAuth({ user: TEACHER }) })
    expect(await screen.findByTestId(`home-subject-${LINK_ID}`)).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByText(ar.dashboard.classes.title)).toBeNull())
    expect(urls.some((url) => url.startsWith('/api/classes'))).toBe(false)
    view.unmount()

    const coursesUrls = mockTeacherApi('courses')
    renderWithProviders(<DashboardPage />, { auth: makeAuth({ user: TEACHER }) })
    expect(await screen.findByText('فصل البرمجة')).toBeInTheDocument()
    expect(screen.queryByTestId('home-teacher-subjects')).toBeNull()
    expect(coursesUrls).not.toContain('/api/me/school/teaching')
  })
})

describe('UX-03 — the learner starts with «مدرستي»', () => {
  it('shows a student their section and subjects with their progress, each opening the subject in «مدرستي»', async () => {
    mockFetch((url) => (new URL(url, 'http://localhost').pathname === '/api/me/school' ? jsonResponse(200, makeMySchool()) : jsonResponse(404, {})))
    renderWithProviders(<LearnerSchool studentId={undefined} />)

    const block = await screen.findByTestId(`home-school-${MY_SCHOOL_SELF.id}`)
    expect(within(block).getByText('الصف الأول — الشعبة أ')).toBeInTheDocument()
    expect(within(block).getByText('القرآن الكريم').closest('a')).toHaveAttribute('href', `/my-school?subject=${LINK_ID}`)
    expect(within(block).getByText('أُنجز 50٪')).toBeInTheDocument()
    expect(screen.getByText(ar.dashboard.homes.openSchool).closest('a')).toHaveAttribute('href', '/my-school')
  })

  it('shows a guardian one block per child in a section, each opening that child’s «مدرستي»', async () => {
    const ONE = { id: 'child-1', fullName: 'ليلى أحمد', displayName: null, relation: 'child' as const }
    const TWO = { id: 'child-2', fullName: 'عمر أحمد', displayName: null, relation: 'child' as const }
    const urls: string[] = []
    mockFetch((url) => {
      urls.push(url)
      const { pathname, searchParams } = new URL(url, 'http://localhost')
      if (pathname !== '/api/me/school') return jsonResponse(404, {})
      const asked = searchParams.get('studentId')
      if (asked === TWO.id) return jsonResponse(200, makeMySchool({ students: [ONE, TWO], student: TWO, section: null, subjects: [] }))
      return jsonResponse(200, makeMySchool({ students: [ONE, TWO], student: ONE }))
    })
    renderWithProviders(<LearnerSchool studentId={undefined} />)

    const block = await screen.findByTestId(`home-school-${ONE.id}`)
    expect(within(block).getByText(ONE.fullName).closest('a')).toHaveAttribute('href', `/my-school?student=${ONE.id}`)
    expect(within(block).getByText('القرآن الكريم').closest('a')).toHaveAttribute('href', `/my-school?student=${ONE.id}&subject=${LINK_ID}`)
    // The second child is in no section: nothing of the school to show for them.
    expect(screen.queryByTestId(`home-school-${TWO.id}`)).toBeNull()
    expect(urls).toContain(`/api/me/school?studentId=${TWO.id}`)
  })

  it('shows nothing when nobody is in a section, and narrows to the student the home’s switch names', async () => {
    mockFetch(() => jsonResponse(200, makeMySchool({ section: null, subjects: [] })))
    const view = renderWithProviders(<LearnerSchool studentId={undefined} />)
    await waitFor(() => expect(document.querySelector('.lh-school')).toBeNull())
    view.unmount()

    const urls: string[] = []
    mockFetch((url) => {
      urls.push(url)
      return jsonResponse(200, makeMySchool({ students: [MY_SCHOOL_SELF, { id: 'child-1', fullName: 'ليلى', displayName: null, relation: 'child' }] }))
    })
    renderWithProviders(<LearnerSchool studentId={MY_SCHOOL_SELF.id} />)
    expect(await screen.findByTestId(`home-school-${MY_SCHOOL_SELF.id}`)).toBeInTheDocument()
    expect(screen.queryByTestId('home-school-child-1')).toBeNull()
    expect(urls).toEqual([`/api/me/school?studentId=${MY_SCHOOL_SELF.id}`])
  })

  it('builds the «مدرستي» links and keeps only students in a section', () => {
    expect(mySchoolLink({ id: 's', relation: 'self' })).toBe('/my-school')
    expect(mySchoolLink({ id: 'c', relation: 'child' }, 'x')).toBe('/my-school?student=c&subject=x')
    expect(schoolsToShow([{ student: MY_SCHOOL_SELF, school: makeMySchool({ section: null }) }])).toEqual([])
  })
})
