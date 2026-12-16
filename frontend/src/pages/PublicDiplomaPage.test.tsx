// CH-0458 (D-R240, TEST-409) — the public diplomas for visitors: /explore/diplomas (API-405) and
// /explore/diplomas/:id (API-406) — read without a token, the closed catalog, an empty academy, a missing diploma; the
// series of courses (a course links to its public page only while published), the open batches, «التحق بالدبلوم»
// → the sign-in (or the two ways on while an account can be created) with the signed-in diploma as `returnTo`, the
// reason when no batch takes students, and a signed-in user sent to the signed-in pages without a public read.
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { useLocation } from 'react-router'
import { describe, expect, it } from 'vitest'
import { ACADEMY_PUBLIC_PATH } from '../api/academy'
import type { PublicAcademy } from '../api/academy'
import { PUBLIC_DIPLOMAS_PATH } from '../api/publicDiplomas'
import { ar } from '../i18n/ar'
import { makePublicAcademy } from '../test/academy'
import { jsonResponse, mockFetch } from '../test/http'
import { CATALOG_NOT_PUBLIC } from '../test/publicCatalog'
import { PUBLIC_DIPLOMA_IDS, makePublicDiploma, makePublicDiplomaCourse, makePublicDiplomaDetail } from '../test/publicDiplomas'
import { makeAuth, makeUser, renderWithProviders } from '../test/render'
import { PublicDiplomaPage } from './PublicDiplomaPage'
import { PublicDiplomasPage } from './PublicDiplomasPage'

const dp = ar.diplomas.public
const ID = PUBLIC_DIPLOMA_IDS[0]
const DETAIL_PATH = `${PUBLIC_DIPLOMAS_PATH}/${ID}`
const JOIN = `/catalog/diplomas/${ID}`
const SIGN_IN = `/login?returnTo=${encodeURIComponent(JOIN)}`
const REGISTER = `/register?returnTo=${encodeURIComponent(JOIN)}`

function PathProbe() {
  const location = useLocation()
  return (
    <output data-testid="path" data-state={JSON.stringify(location.state ?? null)}>
      {`${location.pathname}${location.search}`}
    </output>
  )
}

const PROBES = ['/login', '/register', '/catalog/diplomas', '/catalog/diplomas/:diplomaId', '/explore/:courseId', '/home', '/']
const probes = () => Object.fromEntries(PROBES.map((path) => [path, <PathProbe key={path} />]))

/** Serves API-205 and the diplomas (`answer` for the list or the detail) and keeps the headers of each diploma read. */
function mockDiplomasApi(answer: (url: string) => Response, academy: Partial<PublicAcademy> = { catalogPublic: true }) {
  const headers: Headers[] = []
  const fetchMock = mockFetch((url, init) => {
    if (url === ACADEMY_PUBLIC_PATH) return jsonResponse(200, makePublicAcademy(academy))
    if (url.startsWith(PUBLIC_DIPLOMAS_PATH)) {
      headers.push(new Headers(init?.headers))
      return answer(url)
    }
    return jsonResponse(404, { statusCode: 404, message: `unexpected ${url}` })
  })
  return { headers, fetchMock }
}

const renderList = (auth = makeAuth()) =>
  renderWithProviders(<PublicDiplomasPage />, { auth, route: '/explore/diplomas', path: '/explore/diplomas', routes: { ...probes(), '/explore/diplomas/:diplomaId': <PathProbe /> } })

const renderDetail = (auth = makeAuth()) =>
  renderWithProviders(<PublicDiplomaPage />, { auth, route: `/explore/diplomas/${ID}`, path: '/explore/diplomas/:diplomaId', routes: { ...probes(), '/explore/diplomas': <PathProbe /> } })

const path = async () => (await screen.findByTestId('path')).textContent

describe('PublicDiplomasPage', () => {
  it('lists every published diploma as a card that opens its public page, read without a token', async () => {
    const { headers } = mockDiplomasApi(() =>
      jsonResponse(200, { items: [makePublicDiploma(), makePublicDiploma({ id: PUBLIC_DIPLOMA_IDS[1], code: 'DIP-00002', name: { ar: 'دبلوم التصميم' }, openBatches: 0, hasFreeSeat: false })] }),
    )
    renderList()

    const page = within(await screen.findByTestId('public-diplomas-page'))
    expect(page.getByRole('heading', { level: 1, name: dp.list.title })).toBeInTheDocument()
    const first = within(await screen.findByTestId(`public-diploma-${ID}`))
    expect(first.getByRole('link', { name: 'دبلوم البرمجة' })).toHaveAttribute('href', `/explore/diplomas/${ID}`)
    expect(first.getByTestId('public-diploma-price')).toHaveTextContent(dp.card.free)
    expect(first.getByText(dp.card.available)).toBeInTheDocument()
    // The series in order.
    expect(first.getByTestId('public-diploma-series')).toHaveTextContent('أساسيات بايثون')
    expect(first.getByTestId('public-diploma-series')).toHaveTextContent('تطوير الويب')
    // A diploma with no batch open reads «قريبًا» on its card.
    expect(within(screen.getByTestId(`public-diploma-${PUBLIC_DIPLOMA_IDS[1]}`)).getByText(dp.card.comingSoon)).toBeInTheDocument()
    expect(headers[0]!.get('Authorization')).toBeNull()
  })

  it('shows the calm «closed» panel while the academy keeps its catalog closed, and says when there is no diploma', async () => {
    mockDiplomasApi(() => jsonResponse(404, CATALOG_NOT_PUBLIC), { catalogPublic: false })
    const first = renderList()
    expect(await screen.findByTestId('catalog-closed')).toBeInTheDocument()
    first.unmount()

    mockDiplomasApi(() => jsonResponse(200, { items: [] }))
    renderList()
    expect(await screen.findByText(dp.list.emptyTitle)).toBeInTheDocument()
  })

  it('sends a signed-in learner (replace) to the signed-in diplomas without a public read', async () => {
    const { fetchMock } = mockDiplomasApi(() => jsonResponse(200, { items: [] }))
    renderList(makeAuth({ user: makeUser({ role: 'student', roles: ['student'] }) }))
    expect(await path()).toBe('/catalog/diplomas')
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('PublicDiplomaPage', () => {
  it('shows the diploma, its courses in order and its open batches — never a teacher, a batch code or a count', async () => {
    const detail = makePublicDiplomaDetail({
      courses: [makePublicDiplomaCourse(), makePublicDiplomaCourse({ id: '0199a000-0000-7000-8000-00000000c009', name: { ar: 'دورة مسحوبة' }, position: 2, published: false })],
      batches: [
        { name: 'دفعة الربيع', startsOn: '2099-01-10', status: 'open', hasFreeSeat: true },
        { name: 'دفعة الخريف', startsOn: '2026-09-01', status: 'running', hasFreeSeat: false },
      ],
    })
    const { headers } = mockDiplomasApi((url) => (url === DETAIL_PATH ? jsonResponse(200, detail) : jsonResponse(404, { statusCode: 404 })))
    renderDetail()

    expect(await screen.findByRole('heading', { level: 1, name: 'دبلوم البرمجة' })).toBeInTheDocument()
    const series = within(screen.getByTestId('public-diploma-series'))
    expect(series.getByRole('link', { name: ar.diplomas.catalog.page.openCourse })).toHaveAttribute('href', `/explore/${makePublicDiplomaCourse().id}`)
    // A course that left the catalog keeps its place without a link.
    expect(series.getByText('دورة مسحوبة')).toBeInTheDocument()
    expect(series.getByText(dp.page.noCoursePage)).toBeInTheDocument()
    expect(series.getAllByRole('link')).toHaveLength(1)
    const batches = within(screen.getByTestId('public-diploma-batches'))
    expect(batches.getByText('دفعة الربيع')).toBeInTheDocument()
    expect(batches.getByText(dp.page.running)).toBeInTheDocument()
    expect(batches.getByText(dp.page.batchFull)).toBeInTheDocument()
    expect(screen.getByText(ar.diplomas.catalog.page.howSequential)).toBeInTheDocument()
    expect(headers[0]!.get('Authorization')).toBeNull()
  })

  it('leads «التحق بالدبلوم» straight to the sign-in while no account can be created', async () => {
    mockDiplomasApi(() => jsonResponse(200, makePublicDiplomaDetail()))
    renderDetail()

    expect(await screen.findByTestId('public-diploma-enroll-note')).toHaveTextContent(dp.page.signInNote)
    fireEvent.click(within(screen.getByTestId('public-diploma-enroll')).getByText(dp.page.enroll).closest('button')!)
    expect(await path()).toBe(SIGN_IN)
    expect(JSON.parse(screen.getByTestId('path').dataset.state!)).toEqual({ from: JOIN })
  })

  it('offers the sign-in and a new account, each with the diploma as returnTo, while registration is open', async () => {
    mockDiplomasApi(() => jsonResponse(200, makePublicDiplomaDetail()), { catalogPublic: true, selfRegistration: true })
    renderDetail()

    await waitFor(() => expect(screen.getByTestId('public-diploma-enroll-note')).toHaveTextContent(dp.page.signInOrRegisterNote))
    fireEvent.click(within(screen.getByTestId('public-diploma-enroll')).getByText(dp.page.enroll).closest('button')!)
    const choice = within(await screen.findByTestId('public-diploma-enroll-choice'))
    expect(choice.getByText(ar.publicCatalog.course.enrollChoice.signIn).closest('a')).toHaveAttribute('href', SIGN_IN)
    expect(choice.getByText(ar.publicCatalog.course.enrollChoice.register).closest('a')).toHaveAttribute('href', REGISTER)
    fireEvent.click(choice.getByText(ar.publicCatalog.course.enrollChoice.register).closest('a')!)
    expect(await path()).toBe(REGISTER)
  })

  it('says why nobody can join now, keeps the details, and notes the invoice of a paid diploma', async () => {
    mockDiplomasApi(() => jsonResponse(200, makePublicDiplomaDetail({ openBatches: 0, hasFreeSeat: false, batches: [] })))
    const first = renderDetail()
    const notice = await screen.findByTestId('public-diploma-not-enrollable')
    expect(notice).toHaveTextContent(dp.page.notEnrollable.not_open)
    expect(screen.queryByTestId('public-diploma-enroll')).not.toBeInTheDocument()
    expect(screen.getByTestId('public-diploma-series')).toBeInTheDocument()
    first.unmount()

    mockDiplomasApi(() => jsonResponse(200, makePublicDiplomaDetail({ pricing: 'paid', price: { amount: 500, currency: 'USD' } })))
    renderDetail()
    expect(await screen.findByText(dp.page.paidNote)).toBeInTheDocument()
    expect(screen.getByTestId('public-diploma-price')).toHaveTextContent('500')
  })

  it('says that a missing diploma does not exist, and shows the closed catalog calmly', async () => {
    mockDiplomasApi(() => jsonResponse(404, { statusCode: 404, code: 'diploma_not_found', message: 'gone' }))
    const first = renderDetail()
    expect(await screen.findByText(dp.page.notFound)).toBeInTheDocument()
    first.unmount()

    mockDiplomasApi(() => jsonResponse(404, CATALOG_NOT_PUBLIC), { catalogPublic: false })
    renderDetail()
    expect(await screen.findByTestId('catalog-closed')).toBeInTheDocument()
  })

  it('sends a signed-in user (replace) to the signed-in diploma page without a public read', async () => {
    const { fetchMock } = mockDiplomasApi(() => jsonResponse(200, makePublicDiplomaDetail()))
    renderDetail(makeAuth({ user: makeUser({ role: 'student', roles: ['student'] }) }))
    expect(await path()).toBe(JOIN)
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
