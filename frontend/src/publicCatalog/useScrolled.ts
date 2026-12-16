// Whether the page is scrolled past `threshold` pixels — the header of a page that opens with a picture turns from
// transparent into a solid bar there (PublicShell `overlay`). The component renders again only when the answer changes.
import { useSyncExternalStore } from 'react'

function subscribe(onChange: () => void) {
  window.addEventListener('scroll', onChange, { passive: true })
  return () => window.removeEventListener('scroll', onChange)
}

export function useScrolled(threshold: number): boolean {
  return useSyncExternalStore(subscribe, () => window.scrollY > threshold)
}
