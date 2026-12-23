// TEST-411 (TSK-100) — the slider of the home page's opening: moving through it (arrows, dots, keys, a swipe), moving on
// by itself and what holds it, the pictures fetched one ahead, and what a screen reader meets.
// TEST-418 (TSK-108) — its look since ONE wide card holds the picture and the words: what stands in the card and what
// under it, every title a plain sentence beside its line of text, one copy of each picture in the wide frame, and the
// second action still a link drawn as a round sign.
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
const card = () => document.querySelector<HTMLElement>('.public-home__hero-card')!
const foot = () => document.querySelector<HTMLElement>('.public-home__hero-foot')!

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

  it('holds the pictures and the words in one card, and the figures and the controls under it', () => {
    renderWithProviders(<HomeHero name="أكاديمية النور" nameLoading={false} viewer="visitor" catalogOpen stats={{ programs: 7, lessons: 14, hours: 0, openClasses: 2, partial: false }} />)
    // The pictures come first in the card, the words lie over them; the viewer's actions stand with the words.
    expect([...card().children].map((part) => part.className)).toEqual(['public-home__hero-pictures', 'public-home__hero-words'])
    expect(card().querySelectorAll('.public-home__hero-pictures .public-home__hero-figure')).toHaveLength(4)
    expect(card().querySelectorAll('.public-home__hero-words [data-slide]')).toHaveLength(4)
    expect(card().querySelector('.public-home__hero-words')).toContainElement(screen.getByText(words.browse))
    // Under the card: the academy's figures (a zero one is left out), then moving through the slides.
    expect(card().nextElementSibling).toBe(foot())
    const figuresShown = [...foot().querySelectorAll<HTMLElement>('[data-testid="home-stats"] [data-figure]')]
    expect(figuresShown.map((figure) => [figure.dataset.figure, figure.querySelector('dd')!.textContent])).toEqual([
      ['programs', '7'],
      ['lessons', '14'],
      ['openClasses', '2'],
    ])
    expect(foot()).toContainElement(screen.getByRole('button', { name: controls.next }))
    expect(card()).not.toContainElement(screen.getByRole('button', { name: controls.next }))
  })

  it('writes every title as one plain sentence, under its pill and beside its line of text', () => {
    render()
    const texts = [
      [words.title, words.subtitle],
      [words.slides.content.title, words.slides.content.text],
      [words.slides.class.title, words.slides.class.text],
      [words.slides.followUp.title, words.slides.followUp.text],
    ]
    slides().forEach((slide, index) => {
      // Two parts: the pill with the title, and the line of text — the sheet stands them at the two sides of the card.
      expect([...slide.children].map((part) => part.className)).toEqual(['public-home__hero-head', 'public-home__hero-subtitle'])
      const head = slide.firstElementChild!
      expect(head.querySelector('.public-home__hero-eyebrow')).toBeInTheDocument()
      const title = head.querySelector('.public-home__hero-title')!
      expect(title.textContent).toBe(texts[index]![0])
      // No word of a title is drawn apart from the others.
      expect(title.children).toHaveLength(0)
      expect(slide.lastElementChild!.textContent).toBe(texts[index]![1])
    })
    expect(slides()[0]!.querySelector('.public-home__hero-eyebrow')).toHaveTextContent('مرحبًا بك في أكاديمية النور')
  })

  it('shows each picture once, as decoration, in the wide frame', () => {
    render()
    arrive(0)
    arrive(1)
    const pictures = [...hero().querySelectorAll('img')]
    // One copy of each place: no second frame asks for a picture again.
    expect(pictures.map((picture) => picture.dataset.homeImage)).toEqual(['heroStudent', 'aboutLearners', 'whyClassroom', 'promoTraining'])
    for (const picture of pictures) {
      expect(picture).toHaveAttribute('alt', '')
      expect([picture.getAttribute('width'), picture.getAttribute('height')]).toEqual(['1600', '900'])
    }
    expect(pictures.every((picture) => card().contains(picture))).toBe(true)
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
