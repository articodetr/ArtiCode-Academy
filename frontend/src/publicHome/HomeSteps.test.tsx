// TSK-109: «كيف تبدأ الدراسة؟» as a staircase that climbs to an arrow. What jsdom cannot show — the steps one rise above
// each other, their tones, the list under the drawing and the motion — is in publicHome.css.test.ts and was checked in a
// real browser.
import { act, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ar } from '../i18n/ar'
import { renderWithProviders } from '../test/render'
import { HomeSteps } from './HomeSteps'

const steps = ar.publicHome.steps
const ORDER = ['choose', 'signIn', 'enroll', 'learn'] as const

type Notify = (entries: { isIntersecting: boolean }[]) => void

/** An observer the test fires by hand: jsdom has none, and the staircase then simply stands there. */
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

const stairs = () => screen.getByTestId('home-stairs')
const list = () => screen.getByTestId('home-steps')

describe('HomeSteps', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('lays the way to the first lesson in four steps, each with its name and one line', () => {
    renderWithProviders(<HomeSteps />)

    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent(steps.title)
    expect(screen.getByText(steps.subtitle)).toBeInTheDocument()
    expect(list().tagName).toBe('OL')
    const items = within(list()).getAllByRole('listitem')
    expect(items.map((item) => within(item).getByRole('heading', { level: 3 }).textContent)).toEqual(ORDER.map((key) => steps[key].title))
    expect(items.map((item) => item.querySelector('p')?.textContent)).toEqual(ORDER.map((key) => steps[key].text))
  })

  it('draws the staircase for the eye only: three folded steps with a climber on each, then the arrow', () => {
    renderWithProviders(<HomeSteps />)

    const art = stairs().querySelector('.public-home__stair-art')!
    // The drawing says nothing a screen reader needs: the list under it carries the steps.
    expect(art).toHaveAttribute('aria-hidden', 'true')
    expect(within(art as HTMLElement).queryByRole('heading')).toBeNull()
    expect(art.nextElementSibling).toBe(list())

    const drawn = [...art.querySelectorAll('.public-home__stair')]
    expect(drawn).toHaveLength(4)
    for (const step of drawn) expect(step.querySelector('.public-home__stair-face svg')).not.toBeNull()
    // A step folds down towards the next one; the last one is the arrow, with a head and no fold.
    expect(drawn.map((step) => step.querySelector('.public-home__stair-fold') !== null)).toEqual([true, true, true, false])
    expect(drawn.map((step) => step.querySelector('.public-home__stair-head') !== null)).toEqual([false, false, false, true])
    expect(drawn.map((step) => step.classList.contains('public-home__stair--goal'))).toEqual([false, false, false, true])
    // One looks ahead, one runs, one has planted a flag; nobody stands on the point of the arrow.
    expect(drawn.map((step) => step.querySelector('.public-home__climber')?.getAttribute('data-pose') ?? null)).toEqual(['point', 'run', 'flag', null])
    for (const climber of art.querySelectorAll('.public-home__climber')) expect(climber).toHaveAttribute('viewBox', '0 0 48 56')
  })

  it('numbers the steps for the eye only: the list counts them for a screen reader', () => {
    renderWithProviders(<HomeSteps />)

    const numbers = within(list())
      .getAllByRole('listitem')
      .map((item) => item.querySelector('.public-home__step-number')!)
    expect(numbers.map((number) => number.textContent)).toEqual(['01', '02', '03', '04'])
    for (const number of numbers) {
      expect(number).toHaveAttribute('aria-hidden', 'true')
      // The digits keep their order in the Arabic line.
      expect(number.tagName).toBe('BDI')
      expect(number).toHaveAttribute('dir', 'ltr')
    }
  })

  it('says that a visitor may create an account only while the academy lets them', () => {
    const note = ar.studentRegistration.entry.accountsNote
    const closed = renderWithProviders(<HomeSteps />)
    expect(screen.getByText(steps.signIn.text)).toBeInTheDocument()
    expect(screen.queryByText(note)).not.toBeInTheDocument()
    closed.unmount()

    renderWithProviders(<HomeSteps registrationOpen />)
    const items = within(list()).getAllByRole('listitem')
    expect(items[1]!.querySelector('p')).toHaveTextContent(note)
    expect(screen.queryByText(steps.signIn.text)).not.toBeInTheDocument()
    // Only that step changes its words.
    expect(items[0]!.querySelector('p')).toHaveTextContent(steps.choose.text)
    expect(items[2]!.querySelector('p')).toHaveTextContent(steps.enroll.text)
    expect(items[3]!.querySelector('p')).toHaveTextContent(steps.learn.text)
  })

  it('shows the staircase at once where nothing can tell that the section came into view', () => {
    renderWithProviders(<HomeSteps />)
    expect(stairs()).toHaveClass('public-home__stairs--shown')
  })

  it('raises the steps once, when the section is scrolled to', () => {
    const observer = fakeObserver()
    renderWithProviders(<HomeSteps />)

    expect(observer.observe).toHaveBeenCalledTimes(1)
    expect(observer.observe).toHaveBeenCalledWith(stairs())
    expect(stairs()).not.toHaveClass('public-home__stairs--shown')

    // Still below the screen: the steps keep waiting.
    observer.scroll(false)
    expect(stairs()).not.toHaveClass('public-home__stairs--shown')

    observer.scroll(true)
    expect(stairs()).toHaveClass('public-home__stairs--shown')
    expect(observer.disconnect).toHaveBeenCalled()
    // Shown for good: scrolling away and back does not play it again.
    expect(observer.observe).toHaveBeenCalledTimes(1)
  })
})
