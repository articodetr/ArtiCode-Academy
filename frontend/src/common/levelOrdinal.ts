// The one rule for naming a curriculum unit (MOD-20, D-R130; units since D-R212):
// «الوحدة الأولى», «الوحدة الحادية عشرة», «الوحدة الثانية والعشرون» … in Arabic —
// the feminine ordinal word of 1..99, as «الوحدة» is feminine — and the number
// beyond; «Unit 1», «Unit 11» in English. The curriculum editor, the learning
// workspace and the public catalog all call it, so one unit has one name on
// every screen. (A course's difficulty label — the catalog `levels` — keeps the
// word «المستوى» and is not named by number.) Unit-tested in levelOrdinal.test.ts.
import type { Language } from '../i18n/language'

const UNITS = ['', 'الأول', 'الثاني', 'الثالث', 'الرابع', 'الخامس', 'السادس', 'السابع', 'الثامن', 'التاسع'] as const
const TENS = ['', 'العاشر', 'العشرون', 'الثلاثون', 'الأربعون', 'الخمسون', 'الستون', 'السبعون', 'الثمانون', 'التسعون'] as const

/** The Arabic ordinal word of 1..99 (masculine): الأول، الحادي عشر، الثاني والعشرون …; the digits of any other value. */
export function arabicOrdinal(value: number): string {
  if (!Number.isInteger(value) || value < 1 || value > 99) return String(value)
  const tens = Math.floor(value / 10)
  const units = value % 10
  if (tens === 0) return UNITS[units]!
  if (units === 0) return TENS[tens]!
  // «الحادي» — not «الأول» — in a compound number.
  const unit = units === 1 ? 'الحادي' : UNITS[units]!
  if (tens === 1) return `${unit} عشر`
  return `${unit} و${TENS[tens]!}`
}

// D-R212: a curriculum is divided into units, «الوحدة الأولى» … — «الوحدة» is feminine.
const UNITS_F = ['', 'الأولى', 'الثانية', 'الثالثة', 'الرابعة', 'الخامسة', 'السادسة', 'السابعة', 'الثامنة', 'التاسعة'] as const

/** The Arabic ordinal word of 1..99 (feminine): الأولى، الحادية عشرة، الثانية والعشرون …; the digits of any other value. */
export function arabicOrdinalFeminine(value: number): string {
  if (!Number.isInteger(value) || value < 1 || value > 99) return String(value)
  const tens = Math.floor(value / 10)
  const units = value % 10
  if (tens === 0) return UNITS_F[units]!
  if (tens === 1 && units === 0) return 'العاشرة'
  if (units === 0) return TENS[tens]!
  const unit = units === 1 ? 'الحادية' : UNITS_F[units]!
  if (tens === 1) return `${unit} عشرة`
  return `${unit} و${TENS[tens]!}`
}

/** The ordinal part of a unit's name in the UI language: the feminine Arabic word, or the number in English. */
export function levelOrdinalWord(number: number, language: Language): string {
  return language === 'ar' ? arabicOrdinalFeminine(number) : String(number)
}
