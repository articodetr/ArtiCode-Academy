// TSK-104: «لماذا <الأكاديمية>؟» in four numbered cards. What jsdom cannot show — the numerals half behind their cards, the
// pointers and the motion — is in publicHome.css.test.ts and was checked in a real browser.
import { act, fireEvent, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ar } from '../i18n/ar'
import { LocationProbe } from '../test/LocationProbe'
import { renderWithProviders } from '../test/render'
import { HomeAbout } from './HomeAbout'

const points = ar.publicHome.about.points

type Notify = (entries: { isIntersecting: boolean }[]) => void

/** An observer the test fires by hand: jsdom has none, and the cards then simply stand there. */
function fakeObserver() {
  let notify: Notify = () => {}
  const observe = vi.fn()
  const disconnect = vi.fn()
  class FakeObserver {
    constructor(callback: Notify) {
      notify = callback
    }
    observe = observe
    disconnect = disconnect
  }
  vi.stubGlobal('IntersectionObserver', FakeObserver)
  return { observe, disconnect, scroll: (isIntersecting: boolean) => act(() => notify([{ isIntersecting }])) }
}

const list = () => screen.getByTestId('home-reasons')

describe('HomeAbout', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('answers in four cards, numbered by their order, each with a title and one line', () => {
    renderWithProviders(<HomeAbout name="أكاديمية النور" programsPath={null} />)

    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('لماذا أكاديمية النور؟')
    expect(list().tagName).toBe('OL')
    const cards = within(list()).getAllByRole('listitem')
    expect(cards.map((card) => within(card).getByRole('heading', { level: 3 }).textContent)).toEqual([
      points.content.title,
      points.teachers.title,
      points.certificates.title,
      points.family.title,
    ])
    expect(cards.map((card) => card.querySelector('p')?.textContent)).toEqual(Object.values(points).map((point) => point.text))
    // A numeral is a drawing: the list counts its items for a screen reader, so no numeral is read twice.
    for (const card of cards) {
      const numeral = card.querySelector('.public-home__reason-number')!
      expect(numeral).toHaveAttribute('aria-hidden', 'true')
      expect(numeral.querySelector('svg')).toHaveAttribute('viewBox', '0 0 100 200')
      expect(numeral.querySelectorAll('path')).toHaveLength(1)
    }
    expect(new Set(cards.map((card) => card.querySelector('.public-home__reason-number path')!.getAttribute('d'))).size).toBe(4)
  })

  it('speaks without the academy’s name until it is known, and leads to the programs only while they can be browsed', async () => {
    const closed = renderWithProviders(<HomeAbout name="" programsPath={null} />)
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent(ar.publicHome.about.title)
    expect(screen.queryByText(ar.publicHome.about.action)).not.toBeInTheDocument()
    closed.unmount()

    renderWithProviders(<HomeAbout name="أكاديمية النور" programsPath="/explore" />, { routes: { '/explore': <LocationProbe /> } })
    fireEvent.click(screen.getByText(ar.publicHome.about.action).closest('button')!)
    expect(await screen.findByTestId('location')).toHaveTextContent('/explore')
  })

  it('shows the cards at once where nothing can tell that the section came into view', () => {
    renderWithProviders(<HomeAbout name="أكاديمية النور" programsPath={null} />)
    expect(list()).toHaveClass('public-home__reasons--shown')
  })

  it('brings the cards into view once, when the section is scrolled to', () => {
    const observer = fakeObserver()
    renderWithProviders(<HomeAbout name="أكاديمية النور" programsPath={null} />)

    expect(observer.observe).toHaveBeenCalledTimes(1)
    expect(observer.observe).toHaveBeenCalledWith(list())
    expect(list()).not.toHaveClass('public-home__reasons--shown')

    // Still below the screen: the cards keep waiting.
    observer.scroll(false)
    expect(list()).not.toHaveClass('public-home__reasons--shown')

    observer.scroll(true)
    expect(list()).toHaveClass('public-home__reasons--shown')
    expect(observer.disconnect).toHaveBeenCalled()
    // Shown for good: scrolling away and back does not play it again.
    expect(observer.observe).toHaveBeenCalledTimes(1)
  })
})
