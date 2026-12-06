// D-R212 (CH-0447, Muhammad Geabel 2026-12-06): a school subject's curriculum is divided into UNITS, not levels — the
// same structure (course_sections) worded «الوحدة الأولى»، «إضافة وحدة»، «نشر الوحدة» … A training course keeps its
// levels. The screens of a school subject (the office's and the teacher's subject page, the learner's «مدرستي»
// panel, a preview opened from there) provide `unit` through CurriculumTermsProvider; every curriculum component
// reads its texts through `useCurriculumT()`, which adds the i18next context `unit` — a key with a `_unit` twin uses
// it, any other key is unchanged. Nothing is stored: the word is the screen's.
import { createContext, useCallback, useContext } from 'react'
import { useTranslation } from 'react-i18next'

export type CurriculumTerm = 'level' | 'unit'

export const CurriculumTermContext = createContext<CurriculumTerm>('level')

/** The URL parameter a link adds so a page opened in a new tab (the preview) keeps the school's wording. */
export const CURRICULUM_TERMS_PARAM = 'terms'

/** `unit` for `?terms=unit`, else `level`. */
export function termFromSearch(search: URLSearchParams): CurriculumTerm {
  return search.get(CURRICULUM_TERMS_PARAM) === 'unit' ? 'unit' : 'level'
}

/** useTranslation() whose `t` words a curriculum in the screen's term (`_unit` keys for a school subject). */
export function useCurriculumT() {
  const translation = useTranslation()
  const term = useContext(CurriculumTermContext)
  const base = translation.t
  const unitT = useCallback(
    // A context the caller names (e.g. HubLessons' `subject`) wins over the screen's term.
    (key: string, options?: Record<string, unknown>) => base(key, options?.context !== undefined ? options : { ...(options ?? {}), context: 'unit' }),
    [base],
  )
  const t = term === 'unit' ? (unitT as unknown as typeof base) : base
  return { ...translation, t, term }
}
