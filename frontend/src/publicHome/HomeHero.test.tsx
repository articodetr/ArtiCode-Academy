// TEST-411 (TSK-100) — the slider of the home page's opening: moving through it (arrows, dots, keys, a swipe), moving on
// by itself and what holds it, the pictures fetched one ahead, and what a screen reader meets.
// TEST-415 (TSK-105) — its look since the words stand beside two framed pictures: the stressed words of a title, the
// small frame that shows the picture coming next, the two notes and the second action drawn as a round sign.
import { act, fireEvent, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import i18n from '../i18n'
import { ar } from '../i18n/ar'
import { en } from '../i18n/en'
import { renderWithProviders } from '../test/render'
import { HomeHero } from './HomeHero'
import { SLIDE_MS, slideAt, swipeStep } from './useHeroSlider'

const words = ar.publicHome.hero
const controls = words.slider

const hero = () => document.querySelector<HTMLElement>('.public-home__hero')!
const slides = () => [...document.querySelectorAll<HTMLElement>('[data-slide]')]
const shown = () => slides().filter((slide) => !slide.hasAttribute('inert')).map((slide) => slide.dataset.slide)
const figures = () => [...document.querySelectorAll<HTMLElement>('.public-home__hero-figure')]
const pictureShown = () => figures().findIndex((figure) => figure.classList.contains('public-home__hero-figure--shown'))
const fetched = () => figures().flatMap((figure, index) => (figure.hidden ? [] : [index]))
const arrive = (index: number) => fireEvent.load(figures()[index]!.querySelector('img')!)
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms))
const status = () => hero().querySelector('[role="status"]')!.textContent
const peeks = () => [...document.querySelectorAll<HTMLElement>('.public-home__hero-peek')]
const placeOf = (peek: HTMLElement) => peek.querySelector('img')!.dataset.homeImage
const peekShown = () => peeks().filter((peek) => peek.classList.contains('public-home__hero-peek--shown')).map(placeOf)
const arrivePeek = (place: string) => fireEvent.load(peeks().find((peek) => placeOf(peek) === place)!.querySelector('img')!)

const render = () => renderWithProviders(<HomeHero name="أكاديمية النور" nameLoading={false} viewer="visitor" catalogOpen stats={null} />)

describe('slideAt and swipeStep', () => {
  it('goes round the ends', () => {
    expect([slideAt(0, 1, 4), slideAt(3, 1, 4), slideAt(0, -1, 4)]).toEqual([1, 0, 3])
  })

  it('reads a swipe in the direction of the page, and leaves a scroll or a tap alone', () => {
    expect([swipeStep(80, 5, true), swipeStep(-80, 5, true)]).toEqual([1, -1])
    expect([swipeStep(80, 5, false), swipeStep(-80, 5, false)]).toEqual([-1, 1])
    expect([swipeStep(30, 0, true), swipeStep(60, 90, true), swipeStep(0, 200, false)]).toEqual([0, 0, 0])
  })
})

describe('HomeHero', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(async () => {
    vi.useRealTimers()
    vi.restoreAllMocks()
    await i18n.changeLanguage('ar')
  })

  it('opens on the welcome with one h1, and keeps the other slides out of reach', () => {
    render()
    expect(shown()).toEqual(['welcome'])
    expect(screen.getAllByRole('heading')).toHaveLength(1)
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(words.title)
    for (const slide of slides().slice(1)) expect(slide).toHaveAttribute('aria-hidden', 'true')
  })

  it('moves with the arrows, round the ends, and with the dots', () => {
    render()
    press(controls.next)
    expect(shown()).toEqual(['content'])
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent(words.slides.content.title)
    press(controls.previous)
    press(controls.previous)
    expect(shown()).toEqual(['followUp'])
    press(`الشريحة 3 من 4: ${words.slides.class.title}`)
    expect(shown()).toEqual(['class'])
    const dots = [...document.querySelectorAll('.public-home__slider-dots button')]
    expect(dots.map((dot) => dot.getAttribute('aria-current'))).toEqual(['false', 'false', 'true', 'false'])
  })

  it('follows the arrow keys and a swipe in the direction of the page', async () => {
    const first = render()
    const next = () => screen.getByRole('button', { name: controls.next })
    fireEvent.keyDown(next(), { key: 'ArrowLeft' })
    expect(shown()).toEqual(['content'])
    fireEvent.keyDown(next(), { key: 'ArrowRight' })
    expect(shown()).toEqual(['welcome'])
    const swipe = (from: number, to: number) => {
      fireEvent.touchStart(hero(), { touches: [{ clientX: from, clientY: 200 }] })
      fireEvent.touchEnd(hero(), { changedTouches: [{ clientX: to, clientY: 204 }] })
    }
    swipe(100, 220)
    expect(shown()).toEqual(['content'])
    first.unmount()

    await i18n.changeLanguage('en')
    render()
    fireEvent.keyDown(screen.getByRole('button', { name: en.publicHome.hero.slider.next }), { key: 'ArrowRight' })
    expect(shown()).toEqual(['content'])
    swipe(100, 220)
    expect(shown()).toEqual(['welcome'])
  })

  it('moves on by itself only once the next picture is here, and round to the start', () => {
    render()
    wait(SLIDE_MS * 3)
    expect(shown()).toEqual(['welcome'])
    arrive(0)
    wait(SLIDE_MS * 3)
    expect(shown()).toEqual(['welcome'])
    arrive(1)
    wait(SLIDE_MS - 1)
    expect(shown()).toEqual(['welcome'])
    wait(1)
    expect(shown()).toEqual(['content'])
    arrive(2)
    wait(SLIDE_MS)
    arrive(3)
    wait(SLIDE_MS)
    expect(shown()).toEqual(['followUp'])
    wait(SLIDE_MS)
    expect(shown()).toEqual(['welcome'])
  })

  it('fetches a picture one slide ahead, or when the viewer goes to it, and keeps the one before until it arrives', () => {
    render()
    expect(fetched()).toEqual([0])
    arrive(0)
    expect(fetched()).toEqual([0, 1])
    press(controls.previous)
    expect(fetched()).toEqual([0, 3])
    expect(shown()).toEqual(['followUp'])
    expect(pictureShown()).toBe(0)
    arrive(3)
    expect(pictureShown()).toBe(3)
  })

  it('waits while the mouse is on it, and stops for good with «إيقاف»', () => {
    render()
    arrive(0)
    arrive(1)
    fireEvent.pointerEnter(hero(), { pointerType: 'mouse' })
    wait(SLIDE_MS * 2)
    expect(shown()).toEqual(['welcome'])
    // Held, it may say where it stands; while it moves by itself it says nothing.
    expect(status()).toBe(`الشريحة 1 من 4: ${words.title}`)
    fireEvent.pointerLeave(hero(), { pointerType: 'mouse' })
    expect(status()).toBe('')
    press(controls.pause)
    wait(SLIDE_MS * 2)
    expect(shown()).toEqual(['welcome'])
    press(controls.play)
    wait(SLIDE_MS)
    expect(shown()).toEqual(['content'])
  })

  it('never moves by itself for a viewer who asks for less motion, and offers no «إيقاف»', () => {
    const original = window.matchMedia
    vi.spyOn(window, 'matchMedia').mockImplementation((query) => ({ ...original(query), matches: query.includes('prefers-reduced-motion') }))
    render()
    arrive(0)
    arrive(1)
    wait(SLIDE_MS * 2)
    expect(shown()).toEqual(['welcome'])
    expect(screen.queryByRole('button', { name: controls.pause })).not.toBeInTheDocument()
    press(controls.next)
    expect(shown()).toEqual(['content'])
  })

  it('keeps the viewer’s actions on every slide', () => {
    render()
    press(controls.next)
    expect(screen.getByText(words.browse).closest('button')).toBeEnabled()
    expect(slides().some((slide) => slide.contains(screen.getByText(words.browse)))).toBe(false)
  })

  it('stresses a few words of every title, and each heading still reads as its whole sentence', () => {
    render()
    const accents = [...document.querySelectorAll('.public-home__hero-accent')]
    expect(accents.map((accent) => accent.textContent)).toEqual([words.titleAccent, words.slides.content.accent, words.slides.class.accent, words.slides.followUp.accent])
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(words.title)
    // The line drawn under them is an ornament.
    for (const accent of accents) expect(accent.querySelector('svg')).toHaveAttribute('aria-hidden', 'true')
    press(controls.next)
    expect(screen.getByRole('heading', { level: 2 }).textContent).toBe(words.slides.content.title)
  })

  it('names stressed words that stand in their title, in both languages', () => {
    for (const text of [ar.publicHome.hero, en.publicHome.hero]) {
      expect(text.title).toContain(text.titleAccent)
      for (const slide of Object.values(text.slides)) expect(slide.title).toContain(slide.accent)
    }
  })

  it('shows the picture of the slide that comes next in the small frame once it is here, and asks for no picture by itself', () => {
    render()
    // A copy only of the pictures the slider has asked for already, and none shows before it has arrived.
    expect(peeks().map(placeOf)).toEqual(['heroStudent'])
    arrive(0)
    expect(peeks().map(placeOf)).toEqual(['heroStudent', 'aboutLearners'])
    expect(peekShown()).toEqual([])
    arrivePeek('aboutLearners')
    expect(peekShown()).toEqual(['aboutLearners'])
    for (const peek of peeks()) expect(peek.querySelector('img')).toHaveAttribute('alt', '')

    // On the second slide the large frame takes that picture, and the small one turns to the third.
    arrive(1)
    press(controls.next)
    expect(pictureShown()).toBe(1)
    expect(peekShown()).toEqual([])
    arrivePeek('whyClassroom')
    expect(peekShown()).toEqual(['whyClassroom'])
  })

  it('says its two notes in words beside the pictures', () => {
    render()
    const notes = [...document.querySelectorAll('.public-home__hero-notes li')]
    expect(notes.map((note) => note.textContent)).toEqual([words.notes.teachers, words.notes.certificate])
    for (const note of notes) expect(note.querySelector('.anticon')).toHaveAttribute('aria-hidden', 'true')
  })

  it('draws the way to an account as a round sign beside its words — still a link, and only while registration is open', () => {
    const closed = render()
    expect(screen.queryByTestId('home-register')).not.toBeInTheDocument()
    closed.unmount()

    renderWithProviders(<HomeHero name="أكاديمية النور" nameLoading={false} viewer="visitor" catalogOpen stats={null} registrationOpen />)
    const register = screen.getByTestId('home-register')
    expect(register.tagName).toBe('A')
    expect(register).toHaveAttribute('href', '/register')
    expect(register).toHaveTextContent(ar.studentRegistration.entry.createAccount)
    expect(register.querySelector('.public-home__hero-second-sign')).toHaveAttribute('aria-hidden', 'true')
  })
})
