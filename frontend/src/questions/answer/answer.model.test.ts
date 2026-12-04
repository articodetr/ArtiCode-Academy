// TEST-394 (local, provisional — TSK-089): the answer of a presented question — what is a whole answer, what is sent, and the ordering /
// matching edits. Pure.
import { describe, expect, it } from 'vitest'
import {
  booleanDraft,
  choiceDraft,
  draftOfShown,
  isCompleteAnswer,
  moveKey,
  orderDraft,
  pairWith,
  pairsDraft,
  responseOf,
  sameAnswerDraft,
  textDraft,
} from './answer.model'

const ITEMS = [
  { key: 'a', text: { ar: 'أ' } },
  { key: 'b', text: { ar: 'ب' } },
  { key: 'c', text: { ar: 'ج' } },
]

describe('answer.model', () => {
  it('knows a whole answer of each type', () => {
    expect(isCompleteAnswer({ type: 'single_choice', items: [] }, choiceDraft('o1'))).toBe(true)
    expect(isCompleteAnswer({ type: 'true_false', items: [] }, booleanDraft(false))).toBe(true)
    expect(isCompleteAnswer({ type: 'fill_blank', items: [] }, textDraft('   '))).toBe(false)
    expect(isCompleteAnswer({ type: 'fill_blank', items: [] }, textDraft('الفاتحة'))).toBe(true)
    expect(isCompleteAnswer({ type: 'ordering', items: ITEMS }, orderDraft(['a', 'b']))).toBe(false)
    expect(isCompleteAnswer({ type: 'ordering', items: ITEMS }, orderDraft(['a', 'a', 'b']))).toBe(false)
    expect(isCompleteAnswer({ type: 'ordering', items: ITEMS }, orderDraft(['c', 'a', 'b']))).toBe(true)
    expect(isCompleteAnswer({ type: 'matching', items: ITEMS }, pairsDraft({ a: 'x', b: 'y' }))).toBe(false)
    expect(isCompleteAnswer({ type: 'matching', items: ITEMS }, pairsDraft({ a: 'x', b: 'y', c: 'z' }))).toBe(true)
    expect(isCompleteAnswer({ type: 'single_choice', items: [] }, null)).toBe(false)
  })

  it('sends exactly the field of the type, and nothing for a partial answer', () => {
    expect(responseOf({ type: 'single_choice', items: [] }, choiceDraft('o1'))).toEqual({ optionId: 'o1' })
    expect(responseOf({ type: 'true_false', items: [] }, booleanDraft(true))).toEqual({ value: true })
    expect(responseOf({ type: 'fill_blank', items: [] }, textDraft('سورة الإخلاص'))).toEqual({ text: 'سورة الإخلاص' })
    expect(responseOf({ type: 'fill_blank', items: [] }, textDraft('x'.repeat(600)))).toEqual({ text: 'x'.repeat(500) })
    expect(responseOf({ type: 'ordering', items: ITEMS }, orderDraft(['b', 'c', 'a']))).toEqual({ order: ['b', 'c', 'a'] })
    expect(responseOf({ type: 'matching', items: ITEMS }, pairsDraft({ a: 'x' }))).toBeNull()
  })

  it('compares answers as they would be sent', () => {
    expect(sameAnswerDraft(pairsDraft({ a: 'x', b: 'y' }), pairsDraft({ b: 'y', a: 'x' }))).toBe(true)
    expect(sameAnswerDraft(orderDraft(['a', 'b']), orderDraft(['b', 'a']))).toBe(false)
    expect(sameAnswerDraft(textDraft(''), null)).toBe(true)
  })

  it('moves an item and keeps it inside the list', () => {
    expect(moveKey(['a', 'b', 'c'], 0, 2)).toEqual(['b', 'c', 'a'])
    expect(moveKey(['a', 'b', 'c'], 2, -5)).toEqual(['c', 'a', 'b'])
    expect(moveKey(['a', 'b', 'c'], 7, 0)).toEqual(['a', 'b', 'c'])
  })

  it('uses a match once: picking a taken match moves it to this item', () => {
    expect(pairWith({ a: 'x', b: 'y' }, 'c', 'x')).toEqual({ b: 'y', c: 'x' })
    expect(pairWith({ a: 'x', b: 'y' }, 'a', null)).toEqual({ b: 'y' })
    expect(pairWith({ a: 'x' }, 'a', 'y')).toEqual({ a: 'y' })
  })

  it('shows a stored answer back, none when it holds nothing', () => {
    expect(draftOfShown({ optionId: null, value: null, text: null, order: null, pairs: null })).toBeNull()
    expect(draftOfShown({ optionId: null, value: null, order: ['b', 'a'] })).toEqual({ optionId: null, value: null, text: null, order: ['b', 'a'], pairs: null })
    expect(draftOfShown(null)).toBeNull()
  })
})
