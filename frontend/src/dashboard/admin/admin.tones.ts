// The admin home's two colours for its two-tone icons (J-F59). The palette lives once, as CSS custom properties on
// :root in layout/AppLayout.css (`--ac-icon-line`, `--ac-icon-fill`), so an academy's branding can override it later;
// an icon needs literal colours, so they are read from those properties, with the spec's defaults when unset.
import { useMemo } from 'react'
import { BRAND } from '../../theme/brand'

export const DEFAULT_TONES = { line: BRAND.red, fill: BRAND.redSoft } as const

/** The value of a CSS custom property on the document root, trimmed; '' when unset or outside a browser. */
function rootProperty(name: string): string {
  if (typeof window === 'undefined' || typeof window.getComputedStyle !== 'function') return ''
  return window.getComputedStyle(document.documentElement).getPropertyValue(name).trim()
}

/** `[outline, fill]` for antd's two-tone icons: the red, then its pale shade. */
export function useTwoTone(): [string, string] {
  return useMemo(() => [rootProperty('--ac-icon-line') || DEFAULT_TONES.line, rootProperty('--ac-icon-fill') || DEFAULT_TONES.fill], [])
}
