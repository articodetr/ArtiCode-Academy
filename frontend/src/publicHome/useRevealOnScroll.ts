// A part of the public home page that comes into view once, when it is scrolled to (TSK-104, TSK-106): `ref` goes on the
// element to watch, and `shown` turns true for good the first time a part of it is on the screen. Where nothing can tell
// (an old browser, a test without an observer) it is shown from the start, so the part simply stands there.
import { useEffect, useRef, useState } from 'react'

export function useRevealOnScroll<T extends Element>() {
  const ref = useRef<T | null>(null)
  const [shown, setShown] = useState(() => typeof IntersectionObserver === 'undefined')

  useEffect(() => {
    const node = ref.current
    if (shown || !node) return
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return
        setShown(true)
        observer.disconnect()
      },
      { threshold: 0.15 },
    )
    observer.observe(node)
    return () => observer.disconnect()
  }, [shown])

  return { ref, shown }
}
