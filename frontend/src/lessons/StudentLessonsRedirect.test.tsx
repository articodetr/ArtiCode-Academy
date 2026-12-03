import { screen, waitFor } from '@testing-library/react'
import { useLocation } from 'react-router'
import { describe, expect, it } from 'vitest'
import { ar } from '../i18n/ar'
import { CLASS_COURSE_ID, CLASS_ID } from '../test/classes'
import { makeMyClassItem } from '../test/enrollments'
import { jsonResponse, mockFetch } from '../test/http'
import { makeAuth, makeUser, renderWithProviders } from '../test/render'
import { LINK_ID, SCHOOL_CLASS_ID, SCHOOL_COURSE_ID, makeMySchool } from '../test/school'
import { classContentPath } from './classContent'
import { StudentLessonsRedirect } from './StudentLessonsRedirect'

/** Where the redirect went, with its query. */
function Arrived() {
  const location = useLocation()
  return <output data-testid="arrived">{`${location.pathname}${location.search}`}</output>
}

const student = () => makeAuth({ user: makeUser({ role: 'student', roles: ['student'], permissions: ['schedule.read', 'courses.read'] }) })

function render(route: string) {
  return renderWithProviders(<StudentLessonsRedirect />, {
    auth: student(),
    route,
    path: '/my-lessons',
    routes: { '/schedule': <Arrived />, '/my-school': <Arrived />, '/my-classes': <Arrived />, '/my-classes/:classId': <Arrived /> },
  })
}

/** Serves «مدرستي» and «دوراتي» (without the school) unless told otherwise; records every URL. */
function mockLearnerReads(answers: { school?: () => Response; classes?: () => Response; all?: () => Response } = {}) {
  const urls: string[] = []
  mockFetch((url) => {
    urls.push(url)
    if (url === '/api/me/school') return answers.school ? answers.school() : jsonResponse(200, makeMySchool())
    if (url === '/api/me/classes?school=exclude') return answers.classes ? answers.classes() : jsonResponse(200, { items: [makeMyClassItem()] })
    if (url === '/api/me/classes') return answers.all ? answers.all() : answers.classes ? answers.classes() : jsonResponse(200, { items: [makeMyClassItem()] })
    return jsonResponse(404, { statusCode: 404, message: `unexpected ${url}` })
  })
  return urls
}

describe('StudentLessonsRedirect (CH-0402)', () => {
  it('sends a student without a class straight to the timetable, without a request', async () => {
    const urls = mockLearnerReads()
    render('/my-lessons')
    expect(await screen.findByTestId('arrived')).toHaveTextContent('/schedule')
    expect(urls).toEqual([])
  })

  it('ignores a malformed class, as if none was named', async () => {
    const urls = mockLearnerReads()
    render('/my-lessons?class=not-a-class')
    expect(await screen.findByTestId('arrived')).toHaveTextContent('/schedule')
    expect(urls).toEqual([])
  })

  it('opens the subject in «مدرستي» for a school class, after a short wait with a named spinner', async () => {
    let answer: (response: Response) => void = () => {}
    const urls: string[] = []
    mockFetch((url) => {
      urls.push(url)
      if (url === '/api/me/school') {
        return new Promise<Response>((resolve) => {
          answer = resolve
        })
      }
      return jsonResponse(200, { items: [makeMyClassItem()] })
    })
    render(classContentPath(SCHOOL_CLASS_ID))
    expect(screen.getByRole('status', { name: ar.lessons.openingClassContent })).toBeInTheDocument()
    // Both reads leave together.
    await waitFor(() => expect([...urls].sort()).toEqual(['/api/me/classes', '/api/me/classes?school=exclude', '/api/me/school']))
    answer(jsonResponse(200, makeMySchool()))
    expect(await screen.findByTestId('arrived')).toHaveTextContent(`/my-school?subject=${LINK_ID}`)
  })

  it('opens the course’s panel in «دوراتي» for a course class', async () => {
    mockLearnerReads()
    render(classContentPath(CLASS_ID))
    expect(await screen.findByTestId('arrived')).toHaveTextContent(`/my-classes?course=${CLASS_COURSE_ID}`)
  })

  it('goes to the timetable for a class neither answer holds', async () => {
    mockLearnerReads()
    render(classContentPath('0193b000-0000-7000-8000-00000000e999'))
    expect(await screen.findByTestId('arrived')).toHaveTextContent('/schedule')
  })

  it('goes to the timetable when the reads fail (403, 500)', async () => {
    mockLearnerReads({
      school: () => jsonResponse(403, { statusCode: 403, code: 'permission_denied', message: 'no' }),
      classes: () => jsonResponse(500, { statusCode: 500, message: 'boom' }),
    })
    render(classContentPath(CLASS_ID))
    expect(await screen.findByTestId('arrived')).toHaveTextContent('/schedule')
  })

  it('still finds a course class when only «مدرستي» fails (404)', async () => {
    mockLearnerReads({ school: () => jsonResponse(404, { statusCode: 404, message: 'none' }) })
    render(classContentPath(CLASS_ID))
    expect(await screen.findByTestId('arrived')).toHaveTextContent(`/my-classes?course=${CLASS_COURSE_ID}`)
  })

  it('opens a lesson of the former «دروسي» popup (an old bookmark) in its subject’s page', async () => {
    mockLearnerReads()
    const lessonId = '0193b000-0000-7000-8000-00000000e501'
    render(`/my-lessons?course=${SCHOOL_COURSE_ID}&lesson=${lessonId}`)
    expect(await screen.findByTestId('arrived')).toHaveTextContent(`/my-school?subject=${LINK_ID}&course=${SCHOOL_COURSE_ID}&lesson=${lessonId}`)
  })

  it('opens the class’s own lessons page for a school subject «مدرستي» no longer lists', async () => {
    const schoolItem = makeMyClassItem({ class: { ...makeMyClassItem().class, id: SCHOOL_CLASS_ID } })
    mockLearnerReads({
      school: () => jsonResponse(200, makeMySchool({ subjects: [] })),
      all: () => jsonResponse(200, { items: [makeMyClassItem(), schoolItem] }),
    })
    render(classContentPath(SCHOOL_CLASS_ID))
    expect(await screen.findByTestId('arrived')).toHaveTextContent(`/my-classes/${SCHOOL_CLASS_ID}`)
  })

  it('sends the learner home’s old «?view=sessions» link straight to the timetable', async () => {
    const urls = mockLearnerReads()
    render('/my-lessons?view=sessions')
    expect(await screen.findByTestId('arrived')).toHaveTextContent('/schedule')
    expect(urls).toEqual([])
  })
})
