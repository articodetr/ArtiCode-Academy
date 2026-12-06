import { renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { describe, expect, it } from 'vitest'
import '../i18n'
import { CurriculumTermsProvider } from './CurriculumTermsProvider'
import { termFromSearch, useCurriculumT } from './curriculumTerms'
import { levelNumberName } from './curriculum.format'

const unit = ({ children }: { children: ReactNode }) => <CurriculumTermsProvider term="unit">{children}</CurriculumTermsProvider>

describe('curriculum terms (D-R212)', () => {
  it('words a course in levels and a school subject in units', () => {
    const level = renderHook(() => useCurriculumT()).result.current
    const school = renderHook(() => useCurriculumT(), { wrapper: unit }).result.current
    expect(level.term).toBe('level')
    expect(school.term).toBe('unit')
    expect(levelNumberName(level.t, 'ar', 1)).toBe('المستوى الأول')
    expect(levelNumberName(school.t, 'ar', 1)).toBe('الوحدة الأولى')
    expect(levelNumberName(school.t, 'ar', 3)).toBe('الوحدة الثالثة')
    expect(school.t('curriculum.level.add')).toBe('إضافة وحدة')
    expect(school.t('curriculum.levelCount', { count: 3 })).toBe('3 وحدات')
  })

  it('leaves a key without a unit twin unchanged', () => {
    const school = renderHook(() => useCurriculumT(), { wrapper: unit }).result.current
    expect(school.t('curriculum.item.add')).toBe(renderHook(() => useCurriculumT()).result.current.t('curriculum.item.add'))
  })

  it('keeps a context the caller names', () => {
    const school = renderHook(() => useCurriculumT(), { wrapper: unit }).result.current
    expect(school.t('myLessons.hub.emptyCourse', { context: 'subject' })).toBe('لم تُنشر دروس في هذه المادة بعد.')
  })

  it('reads the wording of a page opened in a new tab from ?terms=unit', () => {
    expect(termFromSearch(new URLSearchParams('terms=unit'))).toBe('unit')
    expect(termFromSearch(new URLSearchParams('terms=other'))).toBe('level')
    expect(termFromSearch(new URLSearchParams(''))).toBe('level')
  })
})
