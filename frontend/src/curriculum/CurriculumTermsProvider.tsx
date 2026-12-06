import type { ReactNode } from 'react'
import { CurriculumTermContext } from './curriculumTerms'
import type { CurriculumTerm } from './curriculumTerms'

/** D-R212: words every curriculum component below it in `term` (`unit` on a school subject's screens). */
export function CurriculumTermsProvider({ term, children }: { term: CurriculumTerm; children: ReactNode }) {
  return <CurriculumTermContext.Provider value={term}>{children}</CurriculumTermContext.Provider>
}
