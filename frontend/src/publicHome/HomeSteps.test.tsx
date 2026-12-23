// TSK-111: «كيف تبدأ الدراسة؟» as four banners in a row. What jsdom cannot show — the band that runs to the next step,
// the ring, the tones, the row ends on narrower screens and the motion — is in publicHome.css.test.ts and was checked in
// a real browser.
import { act, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ar } from '../i18n/ar'
import { renderWithProviders } from '../test/render'
import { HomeSteps } from './HomeSteps'

const steps = ar.publicHome.steps
const ORDER = ['choose', 'signIn', 'enroll', 'learn'] as const

type Notify = (entries: { isIntersecting: boolean }[]) => void

/** An observer the test fires by hand: jsdom has none, and the steps then simply stand there. */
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
const items = () => within(list()).getAllByRole('listitem')

describe('HomeSteps', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('lays the way to the first lesson in four steps, each with its name and one line', () => {
    renderWithProviders(<HomeSteps />)

    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent(steps.title)
    expect(screen.getByText(steps.subtitle)).toBeInTheDocument()
    expect(list().tagName).toBe('OL')
    expect(items().map((item) => within(item).getByRole('heading', { level: 3 }).textContent)).toEqual(ORDER.map((key) => steps[key].title))
    expect(items().map((item) => item.querySelector('p')?.textContent)).toEqual(ORDER.map((key) => steps[key].text))
  })

  it('opens every step with a banner for the eye only: «الخطوة 01», then the disc with its icon inside a ring', () => {
    renderWithProviders(<HomeSteps />)

    for (const item of items()) {
      const banner = item.firstElementChild!
      expect(banner).toHaveClass('public-home__step-banner')
      // The list counts the steps for a screen reader, and the name under the banner says which step it is.
      expect(banner).toHaveAttribute('aria-hidden', 'true')
      expect(within(banner as HTMLElement).queryByRole('heading')).toBeNull()
      expect(banner.nextElementSibling?.tagName).toBe('H3')
      // The words on the band, then the ring: the stylesheet stands them at the two ends of the banner.
      expect([...banner.children].map((child) => child.className)).toEqual(['public-home__step-label', 'public-home__step-ring'])
      expect(banner.querySelector('.public-home__step-ring > .public-home__step-disc svg')).not.toBeNull()
    }
    // One icon to a step, none of them twice.
    const icons = items().map((item) => item.querySelector('.public-home__step-disc [role="img"]')?.getAttribute('aria-label'))
    expect(new Set(icons).size).toBe(4)
  })

  it('numbers the banners «الخطوة 01» to «الخطوة 04», the digits in their own order', () => {
    renderWithProviders(<HomeSteps />)

    const labels = items().map((item) => item.querySelector('.public-home__step-label')!)
    expect(labels.map((label) => label.textContent)).toEqual(['01', '02', '03', '04'].map((number) => `${steps.label} ${number}`))
    for (const label of labels) {
      const number = label.querySelector('bdi')!
      // The digits keep their order in the Arabic line.
      expect(number).toHaveAttribute('dir', 'ltr')
      expect(number.textContent).toMatch(/^0[1-4]$/)
    }
  })

  it('says that a visitor may create an account only while the academy lets them', () => {
    const note = ar.studentRegistration.entry.accountsNote
    const closed = renderWithProviders(<HomeSteps />)
    expect(screen.getByText(steps.signIn.text)).toBeInTheDocument()
    expect(screen.queryByText(note)).not.toBeInTheDocument()
    closed.unmount()

    renderWithProviders(<HomeSteps registrationOpen />)
    expect(items()[1]!.querySelector('p')).toHaveTextContent(note)
    expect(screen.queryByText(steps.signIn.text)).not.toBeInTheDocument()
    // Only that step changes its words.
    expect(items()[0]!.querySelector('p')).toHaveTextContent(steps.choose.text)
    expect(items()[2]!.querySelector('p')).toHaveTextContent(steps.enroll.text)
    expect(items()[3]!.querySelector('p')).toHaveTextContent(steps.learn.text)
  })

  it('shows the steps at once where nothing can tell that the section came into view', () => {
    renderWithProviders(<HomeSteps />)
    expect(list()).toHaveClass('public-home__steps--shown')
  })

  it('brings the steps in once, when the section is scrolled to', () => {
    const observer = fakeObserver()
    renderWithProviders(<HomeSteps />)

    expect(observer.observe).toHaveBeenCalledTimes(1)
    expect(observer.observe).toHaveBeenCalledWith(list())
    expect(list()).not.toHaveClass('public-home__steps--shown')

    // Still below the screen: the steps keep waiting.
    observer.scroll(false)
    expect(list()).not.toHaveClass('public-home__steps--shown')

    observer.scroll(true)
    expect(list()).toHaveClass('public-home__steps--shown')
    expect(observer.disconnect).toHaveBeenCalled()
    // Shown for good: scrolling away and back does not play it again.
    expect(observer.observe).toHaveBeenCalledTimes(1)
  })
})
