import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { ar } from '../i18n/ar'
import { BATCH_ID, DIPLOMA_ID, makeCatalogDiploma, makeTranscript } from '../test/diplomas'
import { jsonResponse, mockFetch } from '../test/http'
import { makeAuth, makeUser, renderWithProviders } from '../test/render'
import { CatalogDiplomaPage } from './CatalogDiplomaPage'

const student = makeAuth({ user: makeUser({ id: 'st-1', role: 'student', roles: ['student'], permissions: ['courses.read'] }) })
const guardian = makeAuth({ user: makeUser({ id: 'gu-1', role: 'guardian', roles: ['guardian'], permissions: ['courses.read'] }) })
const route = `/catalog/diplomas/${DIPLOMA_ID}`
const render = (auth = student) =>
  renderWithProviders(<CatalogDiplomaPage />, { auth, route, path: '/catalog/diplomas/:diplomaId', routes: { '/my-diplomas': <p>my diplomas</p> } })

describe('CatalogDiplomaPage (TSK-098 — a diploma as a course series)', () => {
  it('lays out the courses in order with their own descriptions, and how the diploma works', async () => {
    const calls = mockFetch(() => jsonResponse(200, makeCatalogDiploma()))
    render()
    const series = await screen.findByTestId('diploma-course-series')
    expect(String(calls.mock.calls[0]![0])).toBe(`/api/catalog/diplomas/${DIPLOMA_ID}`)
    const items = within(series).getAllByRole('listitem')
    expect(items.map((item) => item.textContent)).toEqual([expect.stringContaining('أساسيات البرمجة'), expect.stringContaining('تصميم الواجهات')])
    expect(within(items[0]!).getByText('المتغيرات والشروط والحلقات.')).toBeInTheDocument()
    expect(screen.getAllByText('سلسلة من دورتين').length).toBeGreaterThan(0)
    expect(screen.getByText(ar.diplomas.catalog.page.howSequential)).toBeInTheDocument()
    expect(screen.getByText(ar.diplomas.catalog.page.howCertificate)).toBeInTheDocument()
  })

  it('puts the diploma’s photo behind its band, or a course’s photo when it has none', async () => {
    const course = makeCatalogDiploma().courses[0]!
    mockFetch(() => jsonResponse(200, makeCatalogDiploma({ coverImageUrl: null, courses: [{ ...course, coverImageUrl: 'https://img.example/course.jpg' }] })))
    render()
    const band = await screen.findByTestId('course-band-photo')
    expect(band.getAttribute('style')).toContain('https://img.example/course.jpg')
  })

  it('joins an open batch after a confirmation and leads to «دبلوماتي»', async () => {
    const posts: string[] = []
    mockFetch((url, init) => {
      if (init?.method === 'POST') {
        posts.push(url)
        return jsonResponse(201, {})
      }
      return jsonResponse(200, makeCatalogDiploma())
    })
    render()
    const batch = await screen.findByTestId(`diploma-batch-${BATCH_ID}`)
    fireEvent.click(within(batch).getByText(ar.diplomas.catalog.join).closest('button')!)
    const dialog = (await screen.findByText(ar.diplomas.catalog.joinFree)).closest('.ant-modal') as HTMLElement
    fireEvent.click(within(dialog).getByText(ar.diplomas.catalog.join).closest('button')!)
    await waitFor(() => expect(posts).toEqual([`/api/catalog/diploma-batches/${BATCH_ID}/enroll`]))
    expect(await screen.findByText('my diplomas')).toBeInTheDocument()
  })

  it('offers a guardian no join, and an enrolled student «دبلوماتي» instead of the batches', async () => {
    mockFetch(() => jsonResponse(200, makeCatalogDiploma()))
    const { unmount } = render(guardian)
    expect(await screen.findByText(ar.diplomas.catalog.page.guardianNote)).toBeInTheDocument()
    expect(screen.queryByText(ar.diplomas.catalog.join)).toBeNull()
    unmount()
    const calls = mockFetch((url) =>
      url.endsWith('/transcript') ? jsonResponse(200, makeTranscript({ id: 'e1' })) : jsonResponse(200, makeCatalogDiploma({ myEnrollmentId: 'e1' })),
    )
    render()
    expect(await screen.findByText(ar.diplomas.catalog.page.openMine)).toBeInTheDocument()
    expect(screen.queryByTestId(`diploma-batch-${BATCH_ID}`)).toBeNull()
    // The student's own transcript of this diploma, on its page (API-404).
    expect(await screen.findByTestId('diploma-transcript-inline')).toBeInTheDocument()
    expect(screen.getAllByText(ar.diplomas.transcriptMine).length).toBeGreaterThan(0)
    expect(calls.mock.calls.map(([url]) => String(url))).toContain('/api/diploma-enrollments/e1/transcript')
  })

  it('says «not found» for a diploma that is not published', async () => {
    mockFetch(() => jsonResponse(404, { code: 'diploma_not_found' }))
    render()
    expect(await screen.findByText(ar.diplomas.catalog.page.notFound)).toBeInTheDocument()
  })
})
