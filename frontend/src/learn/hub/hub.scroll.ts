/** Brings a part of the lessons page into view, without the animation for a reader who asked for less motion. */
export function scrollToStart(element: HTMLElement | null) {
  const calm = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  element?.scrollIntoView?.({ behavior: calm ? 'auto' : 'smooth', block: 'start' })
}

/** How long after a card is chosen the page keeps the lessons' start in view while they load. */
const REVEAL_FOLLOW_MS = 2000
/** The reader's own scrolling ends that follow-up. */
const USER_SCROLL_EVENTS = ['wheel', 'touchstart', 'keydown'] as const

/**
 * Scrolls to the lessons panel's start below the cards («دوراتي», and «مدرستي» since CH-0403). On the first choice the
 * panel is still empty and the page too short to scroll (KI-160), so the scroll is repeated while the panel grows —
 * until the reader scrolls or types themselves, or REVEAL_FOLLOW_MS has passed. Returns the function that stops
 * following (an effect's cleanup).
 */
export function followPanel(panel: HTMLElement | null): (() => void) | undefined {
  if (!panel) return undefined
  scrollToStart(panel)
  if (typeof ResizeObserver !== 'function') return undefined
  let height = panel.offsetHeight
  const observer = new ResizeObserver(() => {
    if (panel.offsetHeight === height) return
    height = panel.offsetHeight
    scrollToStart(panel)
  })
  const stop = () => {
    observer.disconnect()
    window.clearTimeout(timer)
    for (const type of USER_SCROLL_EVENTS) window.removeEventListener(type, stop)
  }
  const timer = window.setTimeout(stop, REVEAL_FOLLOW_MS)
  observer.observe(panel)
  for (const type of USER_SCROLL_EVENTS) window.addEventListener(type, stop, { passive: true })
  return stop
}
