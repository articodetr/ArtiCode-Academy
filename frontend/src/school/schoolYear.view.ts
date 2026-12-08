// TSK-097 — pure rules of the school-year screens (SchoolYear.tsx, TranscriptPage.tsx, «مدرستي»). Unit-tested in
// schoolYear.view.test.ts.
import type { Language } from '../i18n/language'
import { formatMoney } from '../payments/payments.format'

/** The server's limit of a year's name (`YEAR_NAME_MAX`). */
export const YEAR_NAME_MAX = 40

/** The server's spelling of a year's name: trimmed, one space, none around «/» (normalizeYearName of the backend). */
export function normalizeYearName(value: string): string {
  return value.trim().replace(/\s*\/\s*/g, '/').replace(/\s+/g, ' ')
}

/** Who may close a year: the keys of API-378/379. */
export function mayCloseYear(hasPermission: (key: string) => boolean): boolean {
  return hasPermission('classes.manage') && hasPermission('enrollments.manage') && hasPermission('grades.read_all')
}

/** An amount the server sends as two-decimal text, in its currency. */
export function money(amount: string, currency: string, language: Language): string {
  return formatMoney(Number(amount), currency, language)
}

/** A final grade's or an average's percent as the transcript prints it; «—» when none was fixed. */
export function percentText(value: number | null): string {
  return value === null ? '—' : `${Number.isInteger(value) ? value : value.toFixed(2)}%`
}
