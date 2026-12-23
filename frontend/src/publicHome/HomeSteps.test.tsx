// TSK-106: «كيف تبدأ الدراسة؟» as four pins standing on one line. What jsdom cannot show — the pins on their line, their
// tones, two beside each other on a phone and the motion — is in publicHome.css.test.ts and was checked in a real browser.
import { act, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ar } from '../i18n/ar'
import { renderWithProviders } from '../test/render'
import { HomeSteps } from './HomeSteps'

const steps = ar.publicHome.steps
const ORDER = ['choose', 'signIn', 'enroll', 'learn'] as const

type Notify = (entries: { isIntersecting: boolean }[]) => void

/** An observer the test fires by hand: jsdom has none, and the pins then simply stand there. */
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

const list = () => screen.getByTestId('home-steps')

describe('HomeSteps', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('lays the way to the first lesson in four steps, each a pin with its name and one line under it', () => {
    renderWithProviders(<HomeSteps />)

    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent(steps.title)
    expect(screen.getByText(steps.subtitle)).toBeInTheDocument()
    expect(list().tagName).toBe('OL')
    const items = within(list()).getAllByRole('listitem')
    expect(items.map((item) => within(item).getByRole('heading', { level: 3 }).textContent)).toEqual(ORDER.map((key) => steps[key].title))
    expect(items.map((item) => item.querySelector('p')?.textContent)).toEqual(ORDER.map((key) => steps[key].text))
    for (const item of items) {
      // The name of a step stands on the white face of its pin; the pin itself is a drawing.
      const pin = item.querySelector('.public-home__pin')!
      expect(pin.querySelector('.public-home__pin-face h3')).not.toBeNull()
      expect(pin.querySelector('svg')).toHaveAttribute('aria-hidden', 'true')
      expect(pin.querySelector('svg')).toHaveAttribute('viewBox', '0 0 200 292')
      expect(pin.querySelector('.public-home__pin-icon')).toHaveAttribute('aria-hidden', 'true')
    }
  })

  it('numbers the steps under the line for the eye only: the list counts them for a screen reader', () => {
    renderWithProviders(<HomeSteps />)

    const labels = within(list())
      .getAllByRole('listitem')
      .map((item) => item.querySelector('.public-home__step-label')!)
    expect(labels.map((label) => label.textContent)).toEqual(['01', '02', '03', '04'].map((number) => `${steps.label} ${number}`))
    for (const label of labels) {
      expect(label).toHaveAttribute('aria-hidden', 'true')
      // The digits keep their order in the Arabic line.
      expect(label.querySelector('bdi')).toHaveAttribute('dir', 'ltr')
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

  it('shows the pins at once where nothing can tell that the section came into view', () => {
    renderWithProviders(<HomeSteps />)
    expect(list()).toHaveClass('public-home__steps--shown')
  })

  it('raises the pins once, when the section is scrolled to', () => {
    const observer = fakeObserver()
    renderWithProviders(<HomeSteps />)

    expect(observer.observe).toHaveBeenCalledTimes(1)
    expect(observer.observe).toHaveBeenCalledWith(list())
    expect(list()).not.toHaveClass('public-home__steps--shown')

    // Still below the screen: the pins keep waiting.
    observer.scroll(false)
    expect(list()).not.toHaveClass('public-home__steps--shown')

    observer.scroll(true)
    expect(list()).toHaveClass('public-home__steps--shown')
    expect(observer.disconnect).toHaveBeenCalled()
    // Shown for good: scrolling away and back does not play it again.
    expect(observer.observe).toHaveBeenCalledTimes(1)
  })
})
