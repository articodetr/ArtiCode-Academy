import { describe, expect, it } from 'vitest'
import { arabicOrdinal, arabicOrdinalFeminine, levelOrdinalWord } from './levelOrdinal'

describe('level ordinals (MOD-20, D-R130)', () => {
  it('names 1..99 by the masculine Arabic ordinal word and anything else by its digits', () => {
    expect([1, 2, 3, 10, 11, 12, 19, 20, 21, 22, 35, 50, 99, 100, 0].map(arabicOrdinal)).toEqual([
      'الأول',
      'الثاني',
      'الثالث',
      'العاشر',
      'الحادي عشر',
      'الثاني عشر',
      'التاسع عشر',
      'العشرون',
      'الحادي والعشرون',
      'الثاني والعشرون',
      'الخامس والثلاثون',
      'الخمسون',
      'التاسع والتسعون',
      '100',
      '0',
    ])
  })

  it('gives the Arabic word in Arabic and the number in English', () => {
    expect(levelOrdinalWord(11, 'ar')).toBe('الحادية عشرة')
    expect(levelOrdinalWord(11, 'en')).toBe('11')
  })

  it('names a unit by the feminine Arabic ordinal word (D-R212)', () => {
    expect([1, 2, 3, 8, 10, 11, 12, 19, 20, 21, 33, 99, 100].map(arabicOrdinalFeminine)).toEqual([
      'الأولى',
      'الثانية',
      'الثالثة',
      'الثامنة',
      'العاشرة',
      'الحادية عشرة',
      'الثانية عشرة',
      'التاسعة عشرة',
      'العشرون',
      'الحادية والعشرون',
      'الثالثة والثلاثون',
      'التاسعة والتسعون',
      '100',
    ])
    expect(levelOrdinalWord(2, 'en')).toBe('2')
    expect(levelOrdinalWord(3, 'ar')).toBe('الثالثة')
  })
})
