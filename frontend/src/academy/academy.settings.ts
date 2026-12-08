// Weekly-schedule keys of `academy.settings` (J-F02 on MOD-02-T03, API-035/036).
// Mirrors backend/src/academy/academy.settings.ts: weekdays 0 = Sunday … 6 =
// Saturday, working days 1–7 distinct and stored ascending, `null` = not set (no
// country-bound default). The form shows "not set" as an empty choice; this
// module turns it into the smallest `settings.scheduling` PATCH, key by key:
// an unchanged key is left out, a cleared one becomes `null`. Since J-F51 also
// the certificates key `settings.certificates.serialPrefix` (MOD-10-T02,
// D-R51) — the same rules, in the same single PATCH (at the end of this file).
// Since MOD-20 also `settings.learning.videoCompletionPercent` (D-R134) and
// `settings.catalog.publicBrowsing` (D-R138), at the very end.
import { ACADEMY_OFFERINGS } from '../api/academy'
import type { AcademyOffering, AcademySettingsInput, SchedulingSettings, Weekday } from '../api/academy'

/** 0 = Sunday … 6 = Saturday. */
export const WEEKDAYS: readonly Weekday[] = [0, 1, 2, 3, 4, 5, 6]

/** Translation keys under `settings.weekdays.*`, indexed by weekday. */
export const WEEKDAY_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const

export type SchedulingPatch = NonNullable<AcademySettingsInput['scheduling']>

/** The weekly-schedule part of the settings form. */
export interface SchedulingFormValues {
  /** `undefined` (a cleared select) = not set. */
  weekStartsOn?: Weekday
  /** No day checked = not set. */
  workingDays?: Weekday[]
}

export function isWeekday(value: unknown): value is Weekday {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 6
}

/** Initial form values from the loaded settings (`null` → an empty choice). */
export function schedulingFormValuesOf(settings: SchedulingSettings): SchedulingFormValues {
  return { weekStartsOn: settings.weekStartsOn ?? undefined, workingDays: settings.workingDays ?? [] }
}

/** The days as the server stores them: distinct, ascending; none → `null` (an empty list is refused by the server). */
export function normaliseWorkingDays(days: readonly number[] | null | undefined): Weekday[] | null {
  const unique = [...new Set((days ?? []).filter(isWeekday))].sort((a, b) => a - b)
  return unique.length === 0 ? null : unique
}

export function sameDays(a: readonly Weekday[] | null, b: readonly Weekday[] | null): boolean {
  if (a === null || b === null) return a === b
  return a.length === b.length && a.every((day, index) => day === b[index])
}

/** The seven days starting from the first day of the week (Sunday when it is not set). */
export function orderedWeekdays(start: Weekday | null | undefined): Weekday[] {
  const first = isWeekday(start) ? start : 0
  return WEEKDAYS.map((_, offset) => ((first + offset) % 7) as Weekday)
}

/** The `settings.scheduling` PATCH that moves `current` to `values`, or `null` when nothing differs. */
export function planSchedulingPatch(current: SchedulingSettings, values: SchedulingFormValues): SchedulingPatch | null {
  const patch: SchedulingPatch = {}

  const weekStartsOn = isWeekday(values.weekStartsOn) ? values.weekStartsOn : null
  if (weekStartsOn !== current.weekStartsOn) patch.weekStartsOn = weekStartsOn

  const workingDays = normaliseWorkingDays(values.workingDays)
  if (!sameDays(workingDays, normaliseWorkingDays(current.workingDays))) patch.workingDays = workingDays

  return Object.keys(patch).length === 0 ? null : patch
}

// --- Certificates (J-F51 on MOD-10-T02, D-R51) ---

/** Mirror of `serialPrefixSchema` (backend/src/academy/academy.settings.ts — keep in sync): 2–10 upper-case letters or digits. */
export const SERIAL_PREFIX_PATTERN = /^[A-Z0-9]{2,10}$/
export const SERIAL_PREFIX_MAX_LENGTH = 10
/** The prefix the server uses while the academy has set none (`DEFAULT_CERTIFICATE_SERIAL_PREFIX`). */
export const DEFAULT_CERTIFICATE_SERIAL_PREFIX = 'CERT'

export type CertificatesPatch = NonNullable<AcademySettingsInput['certificates']>

/** The prefix as it is sent: trimmed and upper-cased (`aca` → `ACA`); blank = not set. */
export function normaliseSerialPrefix(value: string | null | undefined): string {
  return (value ?? '').trim().toUpperCase()
}

/** True for a blank field (= not set, the default `CERT`) or a prefix the server accepts once normalised. */
export function isSerialPrefixInput(value: string | null | undefined): boolean {
  const prefix = normaliseSerialPrefix(value)
  return prefix === '' || SERIAL_PREFIX_PATTERN.test(prefix)
}

/**
 * The stored prefix, read defensively: a server before MOD-10-T02 (CH-0176)
 * sends no `settings.certificates`, and anything that is not a valid prefix
 * reads as not set — as the server's lenient `readSettings()` reads it.
 */
export function serialPrefixOf(settings: unknown): string | null {
  const certificates = typeof settings === 'object' && settings !== null ? (settings as { certificates?: unknown }).certificates : undefined
  const prefix = typeof certificates === 'object' && certificates !== null ? (certificates as { serialPrefix?: unknown }).serialPrefix : undefined
  return typeof prefix === 'string' && SERIAL_PREFIX_PATTERN.test(prefix) ? prefix : null
}

/**
 * The `settings.certificates` PATCH that moves `current` to the typed prefix
 * (a blank field clears it), or `null` when nothing differs — and for a form
 * without the field at all (`undefined`), which changes nothing.
 */
export function planCertificatesPatch(current: string | null, value: string | null | undefined): CertificatesPatch | null {
  if (value === undefined) return null
  const typed = normaliseSerialPrefix(value)
  const next = typed === '' ? null : typed
  return next === current ? null : { serialPrefix: next }
}

/**
 * An example of a serial's format with this prefix — the default one while the field is blank or not valid yet
 * (`ACA-2026-00001`). Only the format: the sequence continues the year's counter, shared by every prefix (D-R53), so
 * a year that has certificates goes on from its last number.
 */
export function exampleSerial(value: string | null | undefined, year: number): string {
  const typed = normaliseSerialPrefix(value)
  const prefix = SERIAL_PREFIX_PATTERN.test(typed) ? typed : DEFAULT_CERTIFICATE_SERIAL_PREFIX
  return `${prefix}-${year}-00001`
}

// --- Learning (MOD-20, D-R134) ---

/**
 * Mirror of the backend schema of `settings.learning.videoCompletionPercent` (backend/src/academy/academy.settings.ts —
 * keep in sync): an integer from 50 to 100; `null` = not set, the server then uses the default 90.
 */
export const VIDEO_COMPLETION_MIN = 50
export const VIDEO_COMPLETION_MAX = 100
/** The share the server applies while the academy has set none (`DEFAULT_COMPLETION_PERCENT`). */
export const DEFAULT_VIDEO_COMPLETION_PERCENT = 90

export type LearningPatch = NonNullable<AcademySettingsInput['learning']>
export type CatalogPatch = NonNullable<AcademySettingsInput['catalog']>

export function isVideoCompletionPercent(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= VIDEO_COMPLETION_MIN && value <= VIDEO_COMPLETION_MAX
}

/** True for an empty field (= not set, the default 90) or a share the server accepts. */
export function isVideoCompletionInput(value: unknown): boolean {
  return value === null || value === undefined || value === '' || isVideoCompletionPercent(value)
}

function domainOf(settings: unknown, domain: string): Record<string, unknown> | null {
  const section = typeof settings === 'object' && settings !== null ? (settings as Record<string, unknown>)[domain] : undefined
  return typeof section === 'object' && section !== null && !Array.isArray(section) ? (section as Record<string, unknown>) : null
}

/**
 * The stored share, read defensively: a server before MOD-20 sends no `settings.learning`, and anything outside the
 * schema reads as not set — as the server's lenient `readSettings()` reads it.
 */
export function videoCompletionPercentOf(settings: unknown): number | null {
  const value = domainOf(settings, 'learning')?.videoCompletionPercent
  return isVideoCompletionPercent(value) ? value : null
}

/**
 * The `settings.learning` PATCH that moves `current` to the typed share (an emptied field clears it), or `null` when
 * nothing differs — and for a form without the field at all (`undefined`), which changes nothing.
 */
export function planLearningPatch(current: number | null, value: number | null | undefined): LearningPatch | null {
  if (value === undefined) return null
  const next = isVideoCompletionPercent(value) ? value : null
  return next === current ? null : { videoCompletionPercent: next }
}

// --- Public catalog (MOD-20, D-R138) ---

/** The stored switch: `true`, `false` (stored by hand) or `null` (not set); anything else reads as not set. */
export function publicBrowsingOf(settings: unknown): boolean | null {
  const value = domainOf(settings, 'catalog')?.publicBrowsing
  return typeof value === 'boolean' ? value : null
}

/**
 * The `settings.catalog` PATCH for the switch: on → `true`, off → `null` (not set — off is the default, so the
 * academy never stores `false`), or `null` when the switch shows what is stored (a stored `false` reads as off) — and
 * for a form without the switch (`undefined`).
 */
export function planCatalogPatch(current: boolean | null, checked: boolean | undefined): CatalogPatch | null {
  if (checked === undefined) return null
  if (checked === (current === true)) return null
  return { publicBrowsing: checked ? true : null }
}

// --- What the academy offers (UX-02, D-R214) ---

/** The stored choice, or `null` (not set = both); anything the server would not store reads as not set. */
export function storedOfferingOf(settings: unknown): AcademyOffering | null {
  const value = domainOf(settings, 'offering')?.kind
  return typeof value === 'string' && (ACADEMY_OFFERINGS as readonly string[]).includes(value) ? (value as AcademyOffering) : null
}

/** What the academy offers: the stored choice, `both` when none is stored (or the academy is not read yet). */
export function offeringOf(settings: unknown): AcademyOffering {
  return storedOfferingOf(settings) ?? 'both'
}

/**
 * The `settings.offering` PATCH for the choice: `school`/`courses` are stored, `both` clears the key (it is the
 * default, so the academy never stores it); `null` when the choice shows what is stored — and for a form without it.
 */
export function planOfferingPatch(current: AcademyOffering | null, value: AcademyOffering | undefined): { kind: AcademyOffering | null } | null {
  if (value === undefined) return null
  if (value === (current ?? 'both')) return null
  return { kind: value === 'both' ? null : value }
}
