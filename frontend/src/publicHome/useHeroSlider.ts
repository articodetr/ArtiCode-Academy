// The slider of the home page's opening (TSK-100, after the one of the owner's Tawasul site): which slide shows, which
// picture stands behind it and when it moves on by itself. The viewer moves with the arrows, the dots, a swipe or the
// arrow keys. It moves on alone every SLIDE_MS, except for a viewer who asks for less motion, after «إيقاف», and while
// the pointer or the keyboard is on it — and only once the next picture is here, so nobody is shown an empty ground.
// The pictures an academy uploads can weigh megabytes: only the first is fetched with the page, the next one when the
// shown one has arrived, and any other when the viewer goes to it (`wanted`). Until a picture arrives the one before it
// stays (`picture`).
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'

export const SLIDE_MS = 6500

const CALM = '(prefers-reduced-motion: reduce)'

function subscribeCalm(onChange: () => void) {
  const list = window.matchMedia(CALM)
  list.addEventListener('change', onChange)
  return () => list.removeEventListener('change', onChange)
}

/** The slide `step` places after `index`, round the ends. */
export function slideAt(index: number, step: number, count: number): number {
  return (((index + step) % count) + count) % count
}

/**
 * A swipe's step: 0 unless it is long and flat enough (a scroll of the page is neither). The next slide lies at the
 * reading end, so a finger going right brings it in Arabic and the previous one in English.
 */
export function swipeStep(dx: number, dy: number, rtl: boolean): -1 | 0 | 1 {
  if (Math.abs(dx) < 45 || Math.abs(dx) < Math.abs(dy) * 1.4) return 0
  return dx > 0 === rtl ? 1 : -1
}

export interface HeroSlider {
  index: number
  /** The slide whose picture shows: the current one, or the one before it until its own has arrived. */
  picture: number
  /** Whether the picture of a slide should be fetched now. */
  wanted: (index: number) => boolean
  /** It moves on by itself (not merely held by the pointer or the keyboard). */
  playing: boolean
  /** It is moving right now: playing, and nothing holds it. */
  moving: boolean
  /** Whether «إيقاف / تشغيل» makes sense: never for a viewer who asks for less motion. */
  canPlay: boolean
  go: (index: number) => void
  arrived: (index: number) => void
  hold: (held: boolean) => void
  toggle: () => void
}

export function useHeroSlider(count: number): HeroSlider {
  const calm = useSyncExternalStore(subscribeCalm, () => window.matchMedia(CALM).matches)
  const [index, setIndex] = useState(0)
  const [picture, setPicture] = useState(0)
  const [visited, setVisited] = useState<readonly number[]>([0])
  const [loaded, setLoaded] = useState<readonly number[]>([])
  const [stopped, setStopped] = useState(false)
  const [held, setHeld] = useState(false)

  const next = slideAt(index, 1, count)
  const ready = loaded.includes(index)
  const nextReady = loaded.includes(next)
  // Adjusted while rendering (no effect, no extra paint).
  if (ready && picture !== index) setPicture(index)

  const go = useCallback((to: number) => {
    setIndex(to)
    setVisited((seen) => (seen.includes(to) ? seen : [...seen, to]))
  }, [])
  const arrived = useCallback((slide: number) => setLoaded((all) => (all.includes(slide) ? all : [...all, slide])), [])

  const playing = !calm && !stopped
  useEffect(() => {
    if (!playing || held || !nextReady) return
    const timer = setTimeout(() => go(next), SLIDE_MS)
    return () => clearTimeout(timer)
  }, [playing, held, nextReady, next, go])

  return {
    index,
    picture,
    wanted: (slide) => visited.includes(slide) || (slide === next && ready),
    playing,
    moving: playing && !held,
    canPlay: !calm,
    go,
    arrived,
    hold: setHeld,
    toggle: () => setStopped((value) => !value),
  }
}
