import { describe, expect, it } from 'vitest'
import { arabicOrdinal, arabicOrdinalFeminine, levelOrdinalWord, unitOrdinalWord } from './levelOrdinal'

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
    expect(levelOrdinalWord(11, 'ar')).toBe('الحادي عشر')
    expect(levelOrdinalWord(11, 'en')).toBe('11')
  })
})

describe('unit ordinals (TSK-091, local)', () => {
  it('names 1..99 by the feminine Arabic ordinal word («الوحدة» is feminine) and anything else by its digits', () => {
    expect([1, 2, 3, 10, 11, 12, 19, 20, 21, 22, 35, 99, 100].map(arabicOrdinalFeminine)).toEqual([
      'الأولى',
      'الثانية',
      'الثالثة',
      'العاشرة',
      'الحادية عشرة',
      'الثانية عشرة',
      'التاسعة عشرة',
      'العشرون',
      'الحادية والعشرون',
      'الثانية والعشرون',
      'الخامسة والثلاثون',
      'التاسعة والتسعون',
      '100',
    ])
    expect(unitOrdinalWord(2, 'ar')).toBe('الثانية')
    expect(unitOrdinalWord(2, 'en')).toBe('2')
  })
})
