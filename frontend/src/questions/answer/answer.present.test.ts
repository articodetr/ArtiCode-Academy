// TEST-394 (local, provisional — TSK-089): a question the teacher holds with its key, turned into the shared views' shape and key, and the
// learner's preview with the server's opaque keys. Pure. The expected keys were computed with Node's crypto:
// sha256('<id>:<side>').hex.slice(0, 16), as backend/src/questions/question-engine.ts itemKey() does.

import { describe, expect, it } from 'vitest'
import { isEngineOnlyType, keyOf, presentedOf, previewOf, serverItemKey, shapeOf } from './answer.present'

const SERVER_KEYS = {
  'o1:left': 'b52c863bcd7adc64',
  'm1:left': '1d470f0365d631d7',
  'm2:left': '2fc1284b17a8e82c',
  'm1:right': 'b5ffd3967776ea5b',
  'm2:right': '40c2ae69042a68a9',
}

const ORDERING = {
  type: 'ordering' as const,
  options: [
    { id: 'o1', text: { ar: 'الفاتحة' }, isCorrect: false },
    { id: 'o2', text: { ar: 'البقرة' }, isCorrect: false },
    { id: 'o3', text: { ar: 'آل عمران' }, isCorrect: false },
  ],
}

const MATCHING = {
  type: 'matching' as const,
  options: [
    { id: 'm1', text: { ar: 'الفلق' }, matchText: { ar: '5 آيات' }, isCorrect: false },
    { id: 'm2', text: { ar: 'الناس' }, matchText: { ar: '6 آيات' }, isCorrect: false },
  ],
}

describe('answer.present', () => {
  it('names the three types the shared views show', () => {
    expect(['single_choice', 'true_false', 'fill_blank', 'ordering', 'matching'].map((type) => isEngineOnlyType(type as never))).toEqual([false, false, true, true, true])
  })

  it('reads the key the way the server engine does', () => {
    expect(keyOf({ type: 'fill_blank', options: [{ id: 'a', text: { ar: 'الإخلاص' }, isCorrect: true }] }).acceptedAnswers).toEqual([{ ar: 'الإخلاص' }])
    expect(keyOf(ORDERING).correctOrder).toEqual(['o1', 'o2', 'o3'])
    expect(keyOf(MATCHING).correctPairs).toEqual({ m1: 'm1:match', m2: 'm2:match' })
    expect(keyOf({ ...MATCHING, options: MATCHING.options.map((option) => ({ ...option, key: `${option.id}L`, matchKey: `${option.id}R` })) }).correctPairs).toEqual({ m1L: 'm1R', m2L: 'm2R' })
    expect(keyOf({ type: 'single_choice', options: [{ id: 'x', text: { ar: 'x' }, isCorrect: false }, { id: 'y', text: { ar: 'y' }, isCorrect: true }] }).correctOptionId).toBe('y')
    expect(keyOf({ type: 'true_false', options: [], correctAnswer: false }).correctAnswer).toBe(false)
  })

  it('shows items and matches in the stored order for the teacher, scrambled for the preview', () => {
    expect(shapeOf(ORDERING).items.map((item) => item.key)).toEqual(['o1', 'o2', 'o3'])
    const preview = previewOf(ORDERING)
    expect(preview.items.map((item) => item.key)).not.toEqual(['o1', 'o2', 'o3'])
    expect([...preview.items.map((item) => item.key)].sort()).toEqual(['o1', 'o2', 'o3'])
    expect(shapeOf(MATCHING).matches.map((match) => match.text.ar)).toEqual(['5 آيات', '6 آيات'])
  })

  it('computes the server’s opaque keys (sha256 of «id:side», 16 hex digits)', async () => {
    expect(await serverItemKey('o1', 'left')).toBe(SERVER_KEYS['o1:left'])
    const presented = await presentedOf({ ...MATCHING, prompt: { ar: 'صل' } })
    expect(presented).not.toBeNull()
    expect(presented!.items.map((item) => item.key).sort()).toEqual([SERVER_KEYS['m1:left'], SERVER_KEYS['m2:left']].sort())
    expect(presented!.matches.map((item) => item.key).sort()).toEqual([SERVER_KEYS['m1:right'], SERVER_KEYS['m2:right']].sort())
    expect(presented!.options).toEqual([])
  })
})
