// PORTAL-04 (#208) — the academy's public home page (/home): what a visitor, a learner and staff see of API-205 and
// API-236, where each action leads, and that every failing section fails alone (closed catalog, error, empty).
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { useLocation } from 'react-router'
import { afterEach, describe, expect, it } from 'vitest'
import { ACADEMY_PUBLIC_PATH } from '../api/academy'
import type { PublicAcademy } from '../api/academy'
import { PUBLIC_CATALOG_PATH } from '../api/publicCatalog'
import { PUBLIC_DIPLOMAS_PATH } from '../api/publicDiplomas'
import i18n from '../i18n'
import { ar } from '../i18n/ar'
import { en } from '../i18n/en'
import { HOME_IMAGES } from '../publicHome/homeImages'
import { HOME_IMAGE_PLACEHOLDER } from '../publicHome/homeImages.view'
import { HOME_IMAGE_KEYS } from '../publicHome/homeImageSlots'
import type { HomeImageKey } from '../publicHome/homeImageSlots'
import { makePublicAcademy } from '../test/academy'
import { jsonResponse, mockFetch } from '../test/http'
import { CATALOG_NOT_PUBLIC, PUBLIC_COURSE_IDS, makePublicCard, makePublicList } from '../test/publicCatalog'
import { makePublicDiploma } from '../test/publicDiplomas'
import { makeAuth, makeUser, renderWithProviders } from '../test/render'
import { PublicHomePage } from './PublicHomePage'

const ph = ar.publicHome
const pc = ar.publicCatalog
const NAME = { ar: 'أكاديمية النور', en: 'Al-Nour Academy' }
// The academy's own pictures of two places (Settings → Homepage Images); the other two stay the defaults.
const HERO_URL = '/api/academy/media/0123456789abcdef0123456789abcdef.webp'
const WHY_URL = '/api/academy/media/fedcba9876543210fedcba9876543210.jpg'
const OWN_PICTURES = { heroStudent: HERO_URL, aboutLearners: null, promoTraining: null, whyClassroom: WHY_URL }

function PathProbe() {
  const location = useLocation()
  return <output data-testid="path">{`${location.pathname}${location.search}`}</output>
}

/** Serves API-205 (`academy`) and API-236 (`list`, with the query of each request) and records the list requests. */
/** API-405 with no published diploma: the home section stays away (CH-0458). */
const noDiplomas = () => jsonResponse(200, { items: [] })

function mockHomeApi(list: (query: URLSearchParams, read: number) => Response, academy: Partial<PublicAcademy> = { catalogPublic: true }) {
  const requests: { query: URLSearchParams; headers: Headers }[] = []
  const fetchMock = mockFetch((url, init) => {
    if (url === ACADEMY_PUBLIC_PATH) return jsonResponse(200, makePublicAcademy({ name: NAME, ...academy }))
    if (url === PUBLIC_CATALOG_PATH || url.startsWith(`${PUBLIC_CATALOG_PATH}?`)) {
      const query = new URL(url, 'http://localhost').searchParams
      requests.push({ query, headers: new Headers(init?.headers) })
      return list(query, requests.length)
    }
    return jsonResponse(404, { statusCode: 404, message: `unexpected ${url}` })
  })
  return { requests, fetchMock }
}

const PROBES = ['/explore', '/explore/:courseId', '/login', '/catalog', '/catalog/:courseId', '/my-classes', '/', '/courses', '/settings', '/verify']

function renderPage(auth = makeAuth()) {
  return renderWithProviders(<PublicHomePage />, {
    auth,
    route: '/home',
    routes: Object.fromEntries(PROBES.map((path) => [path, <PathProbe key={path} />])),
  })
}

const hero = () => within(document.querySelector<HTMLElement>('.public-home__hero')!)
const programs = () => within(screen.getByTestId('home-programs'))
const header = () => within(document.querySelector<HTMLElement>('.public-catalog__header')!)
const footer = () => within(screen.getByTestId('public-footer'))
/** One figure of the opening («7 برامج»); null when it is not stated. */
const figure = (key: 'programs' | 'lessons' | 'hours' | 'openClasses') => document.querySelector<HTMLElement>(`[data-testid="home-stats"] [data-figure="${key}"]`)
const button = (scope: ReturnType<typeof within>, text: string) => scope.getByText(text).closest('button')!
const path = async () => (await screen.findByTestId('path')).textContent
/** The source of each of the four pictures of /home right now (null: the place is missing). */
const pictures = () =>
  Object.fromEntries(HOME_IMAGE_KEYS.map((key: HomeImageKey) => [key, document.querySelector(`img[data-home-image="${key}"]`)?.getAttribute('src') ?? null]))
const DEFAULT_PICTURES = { ...HOME_IMAGES }

describe('PublicHomePage', () => {
  afterEach(async () => {
    await i18n.changeLanguage('ar')
  })

  it('welcomes a visitor in the academy’s name with its first programs, read without a token', async () => {
    const paid = makePublicCard({ id: PUBLIC_COURSE_IDS[1], code: 'WEB-201', name: { ar: 'تطوير الويب' }, pricing: 'paid', price: { amount: 1200, currency: 'SAR' } })
    const api = mockHomeApi(() => jsonResponse(200, makePublicList([makePublicCard(), paid], 'next-page')))
    renderPage()

    expect(await screen.findByText('مرحبًا بك في أكاديمية النور')).toBeInTheDocument()
    expect(await programs().findByText('أساسيات بايثون')).toBeInTheDocument()
    expect(programs().getByText('تطوير الويب')).toBeInTheDocument()
    // The same card as the public catalog: level, price and open classes from the server only.
    expect(within(screen.getByTestId(`public-card-${PUBLIC_COURSE_IDS[0]}`)).getByText(pc.card.free)).toBeInTheDocument()

    // One h1: the heading of the welcome slide; the academy’s name is in the welcome line above it.
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(ph.hero.title)

    // The header: the name, the main links, the parts of the page, the certificate check and the sign-in; never a
    // «register» link while the academy keeps registration closed.
    expect(header().getByText('أكاديمية النور')).toBeInTheDocument()
    expect(header().getByText(pc.header.homeLink).closest('a')).toHaveAttribute('href', '/home')
    expect(header().getByText(pc.header.programsLink).closest('a')).toHaveAttribute('href', '/explore')
    expect(header().getByText(pc.header.diplomasLink).closest('a')).toHaveAttribute('href', '/home#diplomas')
    expect(header().getByText(pc.header.newsLink).closest('a')).toHaveAttribute('href', '/home#news')
    expect(header().getByText(pc.header.certificatesLink).closest('a')).toHaveAttribute('href', '/home#certificate')
    expect(header().getByText(pc.header.aboutLink).closest('a')).toHaveAttribute('href', '/home#about')
    expect(header().getByText(pc.header.verifyLink).closest('a')).toHaveAttribute('href', '/verify')
    expect(header().getByRole('link', { name: pc.header.searchLink })).toHaveAttribute('href', '/explore')
    expect(header().getByText(pc.header.signIn).closest('button')).toBeInTheDocument()
    expect(screen.getAllByText(ph.steps.signIn.text)).toHaveLength(1)
    expect(document.body.textContent).not.toMatch(/إنشاء حساب|أنشئ حساب/)

    // The footer: the same links, the certificate check and the academy’s own name.
    expect(footer().getByText(pc.footer.verifyCertificate).closest('a')).toHaveAttribute('href', '/verify')
    expect(footer().getByText(`© ${new Date().getFullYear()} أكاديمية النور`)).toBeInTheDocument()

    // The tab carries the academy’s name, and so does the page’s description — never the product’s line.
    await waitFor(() => expect(document.title).toBe('أكاديمية النور'))
    expect(document.head.querySelector('meta[name="description"]')).toHaveAttribute('content', `أكاديمية النور — ${ph.meta.description}`)

    expect(api.requests).toHaveLength(1)
    expect(api.requests[0]!.query.get('limit')).toBe('48')
    expect(api.requests[0]!.headers.get('Authorization')).toBeNull()
  })

  it('shows six cards and states only figures summed from the server’s answer, a lower bound with «+» when more exist', async () => {
    const cards = Array.from({ length: 8 }, (_, index) =>
      makePublicCard({ id: `00000000-0000-7000-8000-00000000000${index}`, code: `C-${index}`, name: { ar: `برنامج ${index}` }, lessonCount: 5, durationHours: 2.5, openClasses: 1 }),
    )
    mockHomeApi(() => jsonResponse(200, makePublicList(cards, 'next-page')))
    renderPage()

    await programs().findByText('برنامج 0')
    expect(programs().getByText('برنامج 5')).toBeInTheDocument()
    expect(programs().queryByText('برنامج 6')).not.toBeInTheDocument()
    // The figure, then its word in the form the number asks for.
    expect(figure('programs')).toHaveTextContent(`${ph.stats.programs_few}8+`)
    expect(figure('lessons')).toHaveTextContent(`${ph.stats.lessons_many}40+`)
    expect(figure('hours')).toHaveTextContent(`${ph.stats.hours_many}20+`)
    expect(figure('openClasses')).toHaveTextContent(`${ph.stats.openClasses_few}8+`)
  })

  it('keeps a course nobody can join off the page, while the figures still count every course read', async () => {
    const soon = makePublicCard({ id: PUBLIC_COURSE_IDS[0], code: 'SOON-1', name: { ar: 'برنامج قادم' }, openClasses: 0, hasFreeSeat: false, lessonCount: 3 })
    const full = makePublicCard({ id: PUBLIC_COURSE_IDS[1], code: 'FULL-1', name: { ar: 'برنامج ممتلئ' }, openClasses: 2, hasFreeSeat: false, lessonCount: 3 })
    const open = makePublicCard({ id: PUBLIC_COURSE_IDS[2], code: 'OPEN-1', name: { ar: 'برنامج متاح' }, openClasses: 1, hasFreeSeat: true, lessonCount: 3 })
    mockHomeApi(() => jsonResponse(200, makePublicList([soon, full, open])))
    renderPage()

    await programs().findByText('برنامج متاح')
    expect(programs().queryByText('برنامج قادم')).not.toBeInTheDocument()
    expect(programs().queryByText('برنامج ممتلئ')).not.toBeInTheDocument()
    expect(programs().getByText(ph.programs.subtitle)).toBeInTheDocument()
    expect(programs().getByText(ph.programs.all)).toBeInTheDocument()
    expect(figure('programs')).toHaveTextContent('3')
    expect(figure('lessons')).toHaveTextContent('9')
    expect(figure('openClasses')).toHaveTextContent('3')
  })

  it('shows the first published courses, marked «قريبًا» and without an invitation to join, when none can be joined', async () => {
    const cards = Array.from({ length: 7 }, (_, index) =>
      makePublicCard({ id: `00000000-0000-7000-8000-00000000001${index}`, code: `S-${index}`, name: { ar: `قادم ${index}` }, openClasses: 0, hasFreeSeat: false }),
    )
    mockHomeApi(() => jsonResponse(200, makePublicList(cards)))
    renderPage()

    await programs().findByText('قادم 0')
    expect(programs().getByText('قادم 5')).toBeInTheDocument()
    expect(programs().queryByText('قادم 6')).not.toBeInTheDocument()
    expect(programs().getAllByText(pc.card.comingSoon)).toHaveLength(6)
    expect(programs().queryByText(pc.card.closed)).not.toBeInTheDocument()
    expect(programs().queryByText(pc.card.subscribeFree)).not.toBeInTheDocument()
    expect(programs().queryByText(pc.card.subscribePaid)).not.toBeInTheDocument()
    // The section says they cannot be joined now, and the way to the full catalog stays.
    expect(programs().getByText(ph.programs.noneJoinable)).toBeInTheDocument()
    expect(programs().queryByText(ph.programs.subtitle)).not.toBeInTheDocument()
    expect(programs().getByText(ph.programs.all)).toBeInTheDocument()
    // The closing strip invites to enroll: with nothing to join it does not show.
    expect(screen.queryByTestId('home-cta')).not.toBeInTheDocument()
  })

  it('words a home card with no class open "Coming soon" in English', async () => {
    await i18n.changeLanguage('en')
    mockHomeApi(() => jsonResponse(200, makePublicList([makePublicCard({ openClasses: 0, hasFreeSeat: false })])))
    renderPage()

    expect(await programs().findByText(en.publicCatalog.card.comingSoon)).toBeInTheDocument()
    expect(programs().getByText(en.publicHome.programs.noneJoinable)).toBeInTheDocument()
  })

  it('states no figure without programs and no testimonial, and labels the two sample sections as samples', async () => {
    mockHomeApi(() => jsonResponse(404, CATALOG_NOT_PUBLIC), { catalogPublic: false })
    renderPage()

    await screen.findByTestId('home-programs-closed')
    expect(screen.queryByTestId('home-stats')).not.toBeInTheDocument()
    expect(screen.queryByTestId('home-testimonials')).not.toBeInTheDocument()
    // The samples asked for by the project's manager (TSK-100); everything else on the page is the server's or a fact.
    // Since TSK-112 the sample diplomas stand where the sample school classes stood (the diplomas read answers nothing here).
    await screen.findByTestId('home-sample-diplomas')
    for (const id of ['home-sample-diplomas', 'home-news']) expect(within(screen.getByTestId(id)).getByText(ar.publicHomeSamples.badge), id).toBeInTheDocument()
    expect(screen.getAllByText(ar.publicHomeSamples.badge)).toHaveLength(2)
  })

  it('puts the academy’s figures in the opening, and leaves a zero figure out', async () => {
    mockHomeApi(() => jsonResponse(200, makePublicList([makePublicCard({ openClasses: 0, hasFreeSeat: false })])))
    renderPage()
    expect(await hero().findByTestId('home-stats')).toBeInTheDocument()
    expect(figure('programs')).toHaveTextContent(`${ph.stats.programs_one}1`)
    expect(figure('openClasses')).toBeNull()
  })

  it('answers «لماذا الأكاديمية؟» in four numbered cards, with the way to the programs only while they can be browsed', async () => {
    mockHomeApi(() => jsonResponse(200, makePublicList([makePublicCard()])))
    const open = renderPage()
    await programs().findByText('أساسيات بايثون')
    const about = () => within(document.querySelector<HTMLElement>('#about')!)
    expect(about().getByRole('heading', { level: 2 })).toHaveTextContent('لماذا أكاديمية النور؟')
    expect(about().getAllByRole('heading', { level: 3 }).map((title) => title.textContent)).toEqual(Object.values(ph.about.points).map((point) => point.title))
    fireEvent.click(button(about(), ph.about.action))
    expect(await path()).toBe('/explore')
    open.unmount()

    mockHomeApi(() => jsonResponse(404, CATALOG_NOT_PUBLIC), { catalogPublic: false })
    renderPage()
    await screen.findByTestId('home-programs-closed')
    expect(about().queryByText(ph.about.action)).not.toBeInTheDocument()
  })

  // TSK-107: the row of round signs under the opening («إلى أين تريد؟») is gone; the header leads to the parts.
  it('goes from the opening straight to «لماذا …؟», and every part the header names stands on the page', async () => {
    mockHomeApi(() => jsonResponse(200, makePublicList([makePublicCard()])))
    renderPage()
    await programs().findByText('أساسيات بايثون')
    expect(screen.queryByTestId('home-shortcuts')).not.toBeInTheDocument()
    expect(document.querySelector('.public-home__hero')!.nextElementSibling).toBe(document.getElementById('about'))
    const parts = header()
      .getAllByRole('link')
      .map((link) => link.getAttribute('href') ?? '')
      .filter((href) => href.startsWith('/home#'))
    expect(parts).toEqual(['/home#diplomas', '/home#news', '/home#certificate', '/home#about'])
    // TSK-112: the header names the courses and the diplomas — «البرامج» and «الفصول» are gone from it.
    expect(header().getByText('الدورات')).toBeInTheDocument()
    expect(header().getByText('الدبلومات')).toBeInTheDocument()
    expect(header().queryByText('البرامج')).not.toBeInTheDocument()
    expect(header().queryByText('الفصول')).not.toBeInTheDocument()
    for (const href of parts) expect(document.getElementById(href.slice('/home#'.length)), href).not.toBeNull()
  })

  it('goes to the part of the page the address names', async () => {
    const seen: string[] = []
    const original = Element.prototype.scrollIntoView
    Element.prototype.scrollIntoView = function (this: Element) {
      seen.push(this.id)
    }
    try {
      mockHomeApi(() => jsonResponse(200, makePublicList([makePublicCard()])))
      renderPage()
      await programs().findByText('أساسيات بايثون')
      expect(seen).toEqual([])
      fireEvent.click(header().getByText(pc.header.certificatesLink))
      await waitFor(() => expect(seen).toEqual(['certificate']))
      // The same link again: the viewer has scrolled away since.
      fireEvent.click(header().getByText(pc.header.certificatesLink))
      await waitFor(() => expect(seen).toEqual(['certificate', 'certificate']))
    } finally {
      Element.prototype.scrollIntoView = original
    }
  })

  // TEST-422 (TSK-112): «الدبلومات» replaced «الفصول» in the header; its part of the page holds the academy's own
  // diplomas once it has published any, and then no sample diploma is left.
  it('leads «الدبلومات» to the academy’s own diplomas, which take the place of the sample ones', async () => {
    const seen: string[] = []
    const original = Element.prototype.scrollIntoView
    Element.prototype.scrollIntoView = function (this: Element) {
      seen.push(this.id)
    }
    try {
      mockFetch((url) => {
        if (url === ACADEMY_PUBLIC_PATH) return jsonResponse(200, makePublicAcademy({ name: NAME, catalogPublic: true }))
        if (url === PUBLIC_DIPLOMAS_PATH) return jsonResponse(200, { items: [makePublicDiploma()] })
        return jsonResponse(200, makePublicList([makePublicCard()]))
      })
      renderPage()
      const own = await screen.findByTestId('home-diplomas')
      expect(within(own).getByText('دبلوم البرمجة')).toBeInTheDocument()
      expect(document.getElementById('diplomas')).toContainElement(own)
      expect(screen.queryByTestId('home-sample-diplomas')).not.toBeInTheDocument()
      // The news is the one sample left.
      expect(screen.getAllByText(ar.publicHomeSamples.badge)).toHaveLength(1)

      fireEvent.click(header().getByText(pc.header.diplomasLink))
      await waitFor(() => expect(seen).toEqual(['diplomas']))
    } finally {
      Element.prototype.scrollIntoView = original
    }
  })

  it('opens the phone menu with the main links', async () => {
    mockHomeApi(() => jsonResponse(200, makePublicList([makePublicCard()])))
    renderPage()
    await programs().findByText('أساسيات بايثون')

    fireEvent.click(header().getByRole('button', { name: new RegExp(pc.header.openMenu) }))
    const menu = await screen.findByRole('dialog')
    expect(within(menu).getByText(pc.header.programsLink).closest('a')).toHaveAttribute('href', '/explore')
    expect(within(menu).getByText(pc.header.diplomasLink).closest('a')).toHaveAttribute('href', '/home#diplomas')
    expect(within(menu).getByText(pc.header.newsLink).closest('a')).toHaveAttribute('href', '/home#news')
    expect(within(menu).getByText(pc.header.certificatesLink).closest('a')).toHaveAttribute('href', '/home#certificate')
    expect(within(menu).getByText(pc.header.verifyLink).closest('a')).toHaveAttribute('href', '/verify')
    expect(within(menu).getByText(pc.header.aboutLink).closest('a')).toHaveAttribute('href', '/home#about')
  })

  it('leads a visitor to the public catalog, a course page and the sign-in page — signing in from the header only', async () => {
    mockHomeApi(() => jsonResponse(200, makePublicList([makePublicCard()])))
    const first = renderPage()
    await programs().findByText('أساسيات بايثون')
    fireEvent.click(button(hero(), ph.hero.browse))
    expect(await path()).toBe('/explore')
    first.unmount()

    const second = renderPage()
    await programs().findByText('أساسيات بايثون')
    fireEvent.click(button(programs(), ph.programs.all))
    expect(await path()).toBe('/explore')
    second.unmount()

    const third = renderPage()
    await programs().findByText('أساسيات بايثون')
    fireEvent.click(within(screen.getByTestId(`public-card-${PUBLIC_COURSE_IDS[0]}`)).getByText(pc.card.viewCourse).closest('a')!)
    expect(await path()).toBe(`/explore/${PUBLIC_COURSE_IDS[0]}`)
    third.unmount()

    const fourth = renderPage()
    await programs().findByText('أساسيات بايثون')
    // The closing band invites to the programs.
    fireEvent.click(button(within(screen.getByTestId('home-cta')), ph.hero.browse))
    expect(await path()).toBe('/explore')
    fourth.unmount()

    renderPage()
    await programs().findByText('أساسيات بايثون')
    // While the programs are open to visitors, the sign-in is the header’s alone — not repeated in the page.
    expect(screen.getAllByText(pc.header.signIn)).toHaveLength(1)
    expect(hero().queryByText(ph.hero.signIn)).not.toBeInTheDocument()
    fireEvent.click(button(header(), pc.header.signIn))
    expect(await path()).toBe('/login')
  })

  it('keeps the page when the academy keeps its catalog closed: no programs, no browse links, the way to sign in', async () => {
    mockHomeApi(() => jsonResponse(404, CATALOG_NOT_PUBLIC), { catalogPublic: false })
    renderPage()

    const closed = await screen.findByTestId('home-programs-closed')
    expect(within(closed).getByText(ph.programs.closedVisitor.title)).toBeInTheDocument()
    expect(screen.getByText('مرحبًا بك في أكاديمية النور')).toBeInTheDocument()
    expect(screen.getByText(ph.steps.title)).toBeInTheDocument()
    expect(hero().queryByText(ph.hero.browse)).not.toBeInTheDocument()
    expect(header().queryByText(pc.header.programsLink)).not.toBeInTheDocument()
    expect(footer().queryByText(pc.header.programsLink)).not.toBeInTheDocument()
    expect(programs().queryByText(ph.programs.all)).not.toBeInTheDocument()
    expect(programs().queryByText(ph.programs.subtitle)).not.toBeInTheDocument()
    // Sign-in twice only — the header and the opening; the closed panel and the closing band add none.
    expect(within(closed).queryByRole('button')).not.toBeInTheDocument()
    expect(screen.queryByTestId('home-cta')).not.toBeInTheDocument()
    expect(screen.getAllByText(pc.header.signIn)).toHaveLength(2)

    fireEvent.click(button(hero(), ph.hero.signIn))
    expect(await path()).toBe('/login')
  })

  it('reports a failed read of the programs in its section with a retry, and an empty catalog calmly', async () => {
    const api = mockHomeApi((_query, read) => (read === 1 ? jsonResponse(500, { statusCode: 500, message: 'boom' }) : jsonResponse(200, makePublicList([]))))
    renderPage()

    expect(await programs().findByText(ph.programs.loadError)).toBeInTheDocument()
    expect(programs().getByText(pc.errors.server)).toBeInTheDocument()
    // No closing band inviting to programs that could not be shown.
    expect(screen.queryByTestId('home-cta')).not.toBeInTheDocument()
    // The rest of the page stays.
    expect(screen.getByText('مرحبًا بك في أكاديمية النور')).toBeInTheDocument()

    fireEvent.click(button(programs(), ph.programs.retry))
    expect(await programs().findByText(ph.programs.empty)).toBeInTheDocument()
    expect(programs().queryByText(ph.programs.all)).not.toBeInTheDocument()
    expect(screen.queryByTestId('home-cta')).not.toBeInTheDocument()
    expect(api.requests).toHaveLength(2)
  })

  it('shows a generic welcome without the product name when the academy cannot be read', async () => {
    mockFetch((url) => {
      if (url === ACADEMY_PUBLIC_PATH) return jsonResponse(503, { statusCode: 503, code: 'academy_not_configured', message: 'none' })
      if (url === PUBLIC_DIPLOMAS_PATH) return noDiplomas()
      return jsonResponse(200, makePublicList([makePublicCard()]))
    })
    renderPage()

    expect(await screen.findByText(ph.hero.welcome)).toBeInTheDocument()
    await programs().findByText('أساسيات بايثون')
    expect(footer().queryByText(/©/)).not.toBeInTheDocument()
    // The header and the tab show a neutral «الأكاديمية» — never the product's name (#208).
    expect(header().getByTestId('public-academy-name')).toHaveTextContent(pc.header.academyFallback)
    await waitFor(() => expect(document.title).toBe(pc.header.academyFallback))
    expect(document.body.textContent).not.toContain(ar.common.appName)
    // The description speaks for no academy in particular — and not for the product either.
    expect(document.head.querySelector('meta[name="description"]')).toHaveAttribute('content', ph.meta.description)
  })

  it('offers a signed-in learner «فصولي» and the signed-in catalog — never the sign-in page', async () => {
    mockHomeApi(() => jsonResponse(200, makePublicList([makePublicCard()])), { catalogPublic: false })
    const auth = makeAuth({ user: makeUser({ role: 'student', roles: ['student'], permissions: [] }) })
    const first = renderPage(auth)

    await programs().findByText('أساسيات بايثون')
    expect(screen.queryByText(pc.header.signIn)).not.toBeInTheDocument()
    expect(header().getByText(pc.header.programsLink).closest('a')).toHaveAttribute('href', '/catalog')
    fireEvent.click(button(header(), pc.header.mySchool))
    expect(await path()).toBe('/my-classes')
    first.unmount()

    const second = renderPage(auth)
    await programs().findByText('أساسيات بايثون')
    fireEvent.click(within(screen.getByTestId(`public-card-${PUBLIC_COURSE_IDS[0]}`)).getByText(pc.card.viewCourse).closest('a')!)
    expect(await path()).toBe(`/catalog/${PUBLIC_COURSE_IDS[0]}`)
    second.unmount()

    renderPage(auth)
    await programs().findByText('أساسيات بايثون')
    // «دوراتي» twice (header, opening) — no closing band repeating it.
    expect(screen.queryByTestId('home-cta')).not.toBeInTheDocument()
    fireEvent.click(button(hero(), ph.hero.browse))
    expect(await path()).toBe('/catalog')
  })

  it('tells a learner where the courses are while visitors cannot see them', async () => {
    mockHomeApi(() => jsonResponse(404, CATALOG_NOT_PUBLIC), { catalogPublic: false })
    renderPage(makeAuth({ user: makeUser({ role: 'student', roles: ['student'], permissions: [] }) }))

    const closed = await screen.findByTestId('home-programs-closed')
    fireEvent.click(within(closed).getByText(ph.programs.closedLearner.action).closest('button')!)
    expect(await path()).toBe('/catalog')
  })

  it('offers staff the dashboard, and the settings when public browsing is off and they may change it', async () => {
    mockHomeApi(() => jsonResponse(404, CATALOG_NOT_PUBLIC), { catalogPublic: false })
    const admin = makeAuth({ user: makeUser({ permissions: ['academy.settings.manage'] }) })
    const first = renderPage(admin)

    const closed = await screen.findByTestId('home-programs-closed')
    expect(within(closed).getByText(ph.programs.closedStaff.title)).toBeInTheDocument()
    expect(screen.queryByText(pc.header.signIn)).not.toBeInTheDocument()
    expect(header().queryByText(pc.header.programsLink)).not.toBeInTheDocument()
    // Staff get no closing call.
    expect(screen.queryByTestId('home-cta')).not.toBeInTheDocument()
    fireEvent.click(within(closed).getByText(ph.programs.closedStaff.action).closest('button')!)
    expect(await path()).toBe('/settings')
    first.unmount()

    renderPage(makeAuth({ user: makeUser({ role: 'teacher', roles: ['teacher'], permissions: [] }) }))
    const teacherView = await screen.findByTestId('home-programs-closed')
    expect(within(teacherView).queryByText(ph.programs.closedStaff.action)).not.toBeInTheDocument()
    fireEvent.click(button(header(), pc.header.dashboard))
    expect(await path()).toBe('/')
  })

  it('shows neither sign-in nor «فصولي» while the session is still being restored', async () => {
    mockHomeApi(() => jsonResponse(200, makePublicList([makePublicCard()])))
    renderPage(makeAuth({ status: 'loading' }))

    await programs().findByText('أساسيات بايثون')
    expect(screen.queryByText(pc.header.signIn)).not.toBeInTheDocument()
    expect(screen.queryByText(pc.header.mySchool)).not.toBeInTheDocument()
    expect(screen.queryByTestId('home-cta')).not.toBeInTheDocument()
    // Not even «استعرض البرامج» or the header’s «البرامج»: a staff session would withdraw them once restored.
    expect(hero().queryByText(ph.hero.browse)).not.toBeInTheDocument()
    expect(header().queryByText(pc.header.programsLink)).not.toBeInTheDocument()
    expect(footer().queryByText(pc.header.programsLink)).not.toBeInTheDocument()
  })

  it('leads staff to the courses page only with courses.read — otherwise the cards are a plain preview, never a 403', async () => {
    mockHomeApi(() => jsonResponse(200, makePublicList([makePublicCard()])))
    const reader = makeAuth({ user: makeUser({ role: 'teacher', roles: ['teacher'], permissions: ['courses.read'] }) })
    const first = renderPage(reader)
    await programs().findByText('أساسيات بايثون')
    expect(screen.getByText('أساسيات بايثون').closest('a')).toHaveAttribute('href', '/courses')
    fireEvent.click(button(programs(), ph.programs.all))
    expect(await path()).toBe('/courses')
    first.unmount()

    renderPage(makeAuth({ user: makeUser({ role: null, roles: ['accountant'], permissions: ['invoices.read_all'] }) }))
    await programs().findByText('أساسيات بايثون')
    expect(screen.getByText('أساسيات بايثون').closest('a')).toBeNull()
    expect(programs().queryByText(pc.card.viewCourse)).not.toBeInTheDocument()
    expect(programs().queryByText(ph.programs.all)).not.toBeInTheDocument()
  })

  it('speaks English with the academy’s English name', async () => {
    await i18n.changeLanguage('en')
    mockHomeApi(() => jsonResponse(200, makePublicList([makePublicCard()])))
    renderPage()

    expect(await screen.findByText('Welcome to Al-Nour Academy')).toBeInTheDocument()
    expect(await programs().findByText('Python Basics')).toBeInTheDocument()
    expect(screen.getByText(en.publicHome.steps.title)).toBeInTheDocument()
    expect(header().getByText(en.publicCatalog.header.programsLink)).toBeInTheDocument()
  })

  describe('creating an account (PORTAL-04, the contract of #207)', () => {
    const entry = ar.studentRegistration.entry
    const registerLinks = () => [...document.querySelectorAll('a[href="/register"]')]
    const academyReads = (fetchMock: ReturnType<typeof mockFetch>) => fetchMock.mock.calls.filter(([url]) => url === ACADEMY_PUBLIC_PATH).length
    const list = () => jsonResponse(200, makePublicList([makePublicCard()]))
    const learner = () => makeAuth({ user: makeUser({ role: 'student', roles: ['student'], permissions: [] }) })
    const staff = () => makeAuth({ user: makeUser({ permissions: ['academy.settings.manage'] }) })

    it.each([
      ['the field absent', { catalogPublic: true }],
      ['false', { catalogPublic: true, selfRegistration: false }],
    ])('keeps the original words and offers no link with %s', async (_case, academy) => {
      const { fetchMock } = mockHomeApi(list, academy)
      renderPage()
      await programs().findByText('أساسيات بايثون')
      expect(screen.getByText(ph.steps.signIn.text)).toBeInTheDocument()
      expect(registerLinks()).toHaveLength(0)
      expect(document.body.textContent).not.toContain(entry.accountsNote)
      expect(academyReads(fetchMock)).toBe(1)
    })

    it('offers nothing when API-205 fails', async () => {
      mockFetch((url) =>
        url === ACADEMY_PUBLIC_PATH ? jsonResponse(503, { statusCode: 503, code: 'academy_not_configured', message: 'none' }) : url === PUBLIC_DIPLOMAS_PATH ? noDiplomas() : list(),
      )
      renderPage()
      await programs().findByText('أساسيات بايثون')
      expect(await screen.findByText(ph.hero.welcome)).toBeInTheDocument()
      expect(screen.getByText(ph.steps.signIn.text)).toBeInTheDocument()
      expect(registerLinks()).toHaveLength(0)
    })

    it('tells a visitor the truth wherever accounts are mentioned, with one quiet link in the hero and one in the header', async () => {
      const { fetchMock } = mockHomeApi(list, { catalogPublic: true, selfRegistration: true })
      renderPage()
      const link = await screen.findByTestId('home-register')
      expect(link).toHaveAttribute('href', '/register')
      expect(link).toHaveTextContent(entry.createAccount)
      expect(screen.getByText(entry.accountsNote)).toBeInTheDocument()
      expect(document.body.textContent).not.toContain(ph.steps.signIn.text)
      // A link, not a second button beside «استعرض البرامج».
      expect(hero().queryByRole('button', { name: new RegExp(entry.createAccount) })).not.toBeInTheDocument()
      expect(header().getByRole('link', { name: entry.createAccount })).toHaveAttribute('href', '/register')
      expect(header().getByText(pc.header.signIn).closest('button')).toBeInTheDocument()
      expect(registerLinks()).toHaveLength(2)
      expect(academyReads(fetchMock)).toBe(1)
    })

    it('lists it in the phone menu and closes the menu on the way there', async () => {
      mockHomeApi(list, { catalogPublic: true, selfRegistration: true })
      renderWithProviders(<PublicHomePage />, {
        auth: makeAuth(),
        route: '/home',
        routes: { '/register': <PathProbe /> },
      })
      await screen.findByTestId('home-register')
      fireEvent.click(header().getByRole('button', { name: new RegExp(pc.header.openMenu) }))
      const menu = await screen.findByRole('dialog')
      fireEvent.click(within(menu).getByRole('link', { name: entry.createAccount }))
      expect(await path()).toBe('/register')
    })

    it('keeps the phone menu free of it while registration is closed', async () => {
      mockHomeApi(list)
      renderPage()
      await programs().findByText('أساسيات بايثون')
      fireEvent.click(header().getByRole('button', { name: new RegExp(pc.header.openMenu) }))
      const menu = await screen.findByRole('dialog')
      expect(within(menu).getByText(pc.header.programsLink)).toBeInTheDocument()
      expect(within(menu).queryByText(entry.createAccount)).not.toBeInTheDocument()
    })

    it.each([
      ['a learner', learner],
      ['staff', staff],
    ])('offers %s no link, and never repeats the untrue line', async (_who, auth) => {
      mockHomeApi(list, { catalogPublic: true, selfRegistration: true })
      renderPage(auth())
      await programs().findByText('أساسيات بايثون')
      await waitFor(() => expect(screen.getByText(entry.accountsNote)).toBeInTheDocument())
      expect(registerLinks()).toHaveLength(0)
      expect(screen.queryByTestId('home-register')).not.toBeInTheDocument()
      expect(document.body.textContent).not.toContain(ph.steps.signIn.text)
    })

    it('offers nothing while the session is still being restored', async () => {
      const { fetchMock } = mockHomeApi(list, { catalogPublic: true, selfRegistration: true })
      renderPage(makeAuth({ status: 'loading' }))
      await programs().findByText('أساسيات بايثون')
      await waitFor(() => expect(academyReads(fetchMock)).toBe(1))
      await new Promise((resolve) => setTimeout(resolve, 20))
      expect(registerLinks()).toHaveLength(0)
    })

    it('words it in English', async () => {
      await i18n.changeLanguage('en')
      mockHomeApi(list, { catalogPublic: true, selfRegistration: true })
      renderPage()
      const link = await screen.findByTestId('home-register')
      expect(link).toHaveTextContent(en.studentRegistration.entry.createAccount)
      expect(document.body.textContent).toContain(en.studentRegistration.entry.accountsNote)
      expect(document.body.textContent).not.toContain(en.publicHome.steps.signIn.text)
    })
  })

  describe('the academy’s own pictures (Settings → Homepage Images)', () => {
    it('shows the academy’s hero and «why» pictures in their places and the defaults of the other two', async () => {
      mockHomeApi(() => jsonResponse(200, makePublicList([makePublicCard()])), { catalogPublic: true, homepageImages: OWN_PICTURES })
      renderPage()

      await screen.findByText('مرحبًا بك في أكاديمية النور')
      expect(pictures()).toEqual({ ...DEFAULT_PICTURES, heroStudent: HERO_URL, whyClassroom: WHY_URL })
      // Each behind its own slide; only the welcome's is fetched with the page, and all are decoration.
      const slides = [...document.querySelectorAll('.public-home__hero-figure img')]
      expect(slides.map((image) => image.getAttribute('src'))).toEqual([HERO_URL, HOME_IMAGES.aboutLearners, WHY_URL, HOME_IMAGES.promoTraining])
      for (const image of slides) expect(image).toHaveAttribute('alt', '')
      expect(slides.map((image) => image.getAttribute('loading'))).toEqual(['eager', 'lazy', 'lazy', 'lazy'])
      expect(slides[0]).toHaveAttribute('fetchpriority', 'high')
    })

    it('shows the four defaults when the academy has none of its own', async () => {
      const none = { heroStudent: null, aboutLearners: null, promoTraining: null, whyClassroom: null }
      mockHomeApi(() => jsonResponse(200, makePublicList([makePublicCard()])), { catalogPublic: true, homepageImages: none })
      renderPage()
      await screen.findByText('مرحبًا بك في أكاديمية النور')
      expect(pictures()).toEqual(DEFAULT_PICTURES)
    })

    it('shows the four defaults when API-205 answers without homepageImages', async () => {
      mockHomeApi(() => jsonResponse(200, makePublicList([makePublicCard()])))
      renderPage()
      await screen.findByText('مرحبًا بك في أكاديمية النور')
      expect(pictures()).toEqual(DEFAULT_PICTURES)
    })

    it('keeps the four frames empty while API-205 loads — no default flashes before the academy’s own picture', async () => {
      let answer!: (response: Response) => void
      const academy = new Promise<Response>((resolve) => {
        answer = resolve
      })
      mockFetch((url) => (url === ACADEMY_PUBLIC_PATH ? academy : url === PUBLIC_DIPLOMAS_PATH ? noDiplomas() : jsonResponse(200, makePublicList([makePublicCard()]))))
      renderPage()

      // The programs are already shown; the pictures still wait for API-205, each in its frame.
      await programs().findByText('أساسيات بايثون')
      expect(pictures()).toEqual(Object.fromEntries(HOME_IMAGE_KEYS.map((key) => [key, HOME_IMAGE_PLACEHOLDER])))
      expect(document.querySelector('.public-home__hero-figure img')).toHaveAttribute('width', '1600')
      expect(document.querySelector('.public-home__hero-figure img')).toHaveAttribute('height', '900')

      answer(jsonResponse(200, makePublicAcademy({ name: NAME, catalogPublic: true, homepageImages: OWN_PICTURES })))
      await screen.findByText('مرحبًا بك في أكاديمية النور')
      expect(pictures()).toEqual({ ...DEFAULT_PICTURES, heroStudent: HERO_URL, whyClassroom: WHY_URL })
    })

    it('shows the defaults when the academy cannot be read', async () => {
      mockFetch((url) =>
        url === ACADEMY_PUBLIC_PATH
          ? jsonResponse(503, { statusCode: 503, code: 'academy_not_configured', message: 'none' })
          : url === PUBLIC_DIPLOMAS_PATH
            ? noDiplomas()
            : jsonResponse(200, makePublicList([makePublicCard()])),
      )
      renderPage()

      expect(await screen.findByText(ph.hero.welcome)).toBeInTheDocument()
      expect(pictures()).toEqual(DEFAULT_PICTURES)
    })

    it('shows the same pictures in English', async () => {
      await i18n.changeLanguage('en')
      mockHomeApi(() => jsonResponse(200, makePublicList([makePublicCard()])), { catalogPublic: true, homepageImages: OWN_PICTURES })
      renderPage()

      expect(await screen.findByText('Welcome to Al-Nour Academy')).toBeInTheDocument()
      expect(pictures()).toEqual({ ...DEFAULT_PICTURES, heroStudent: HERO_URL, whyClassroom: WHY_URL })
    })
  })
})
