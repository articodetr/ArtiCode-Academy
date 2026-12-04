// Which levels of the curriculum sidebar are expanded. The level holding the
// current lesson opens by itself whenever the learner arrives at a lesson of
// it; the others keep the state the learner gave them for the browser session
// only (sessionStorage — a convenience of the screen, never progress, which is
// the server's alone — D-R133). Storage may be unavailable (private mode,
// blocked site data): the screen then works without remembering.
import { useCallback, useEffect, useState } from 'react'

const STORAGE_PREFIX = 'aca.learn.levels.'

function readToggles(storageKey: string): Record<string, boolean> {
  try {
    const raw = window.sessionStorage.getItem(storageKey)
    if (!raw) return {}
    const parsed: unknown = JSON.parse(raw)
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return {}
    return Object.fromEntries(Object.entries(parsed).filter((entry): entry is [string, boolean] => typeof entry[1] === 'boolean'))
  } catch {
    return {}
  }
}

function writeToggles(storageKey: string, toggles: Record<string, boolean>) {
  try {
    window.sessionStorage.setItem(storageKey, JSON.stringify(toggles))
  } catch {
    // Remembering is a convenience only.
  }
}

export interface LevelToggles {
  isOpen: (key: string) => boolean
  toggle: (key: string) => void
}

/**
 * `currentKey` = the key (learn.state sectionKeyOf) of the level holding the current lesson, or null;
 * `currentUnitKey` (TSK-091) = the key (unitKeyOf) of its unit, or null — it opens with its level.
 */
export function useLevelToggles(courseId: string, currentKey: string | null, currentUnitKey: string | null = null): LevelToggles {
  const storageKey = `${STORAGE_PREFIX}${courseId}`
  const [toggles, setToggles] = useState<Record<string, boolean>>(() => readToggles(storageKey))
  const seen = `${currentKey ?? ''}|${currentUnitKey ?? ''}`
  const [seenKey, setSeenKey] = useState<string | null>(null)

  // Arriving at a lesson of a collapsed level (or unit) opens it (adjusted during render, not in an effect).
  if (seen !== seenKey) {
    setSeenKey(seen)
    const reopen = [currentKey, currentUnitKey].filter((key): key is string => key !== null && toggles[key] === false)
    if (reopen.length > 0) setToggles({ ...toggles, ...Object.fromEntries(reopen.map((key) => [key, true])) })
  }

  useEffect(() => {
    writeToggles(storageKey, toggles)
  }, [storageKey, toggles])

  const isCurrent = useCallback((key: string) => key === currentKey || (currentUnitKey !== null && key === currentUnitKey), [currentKey, currentUnitKey])
  const isOpen = useCallback((key: string) => toggles[key] ?? isCurrent(key), [toggles, isCurrent])
  const toggle = useCallback((key: string) => setToggles((previous) => ({ ...previous, [key]: !(previous[key] ?? isCurrent(key)) })), [isCurrent])
  return { isOpen, toggle }
}
