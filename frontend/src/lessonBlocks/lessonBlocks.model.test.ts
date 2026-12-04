// TEST-394 (local, provisional — TSK-089): the author's list of a lesson's elements — drafts, the body of API-378 and the local checks. Pure.
import { describe, expect, it } from 'vitest'
import type { AuthorBlock } from '../api/lessonBlocks'
import { blockIssues, draftOf, emptyBlockDraft, inputOf, isRemovable, moveDraft, planBlocks, questionDraft } from './lessonBlocks.model'
import { makeQuestion } from '../test/questionBanks'

const PRESENTED = { type: 'fill_blank' as const, prompt: { ar: 'أكمل' }, imageUrl: null, options: [], items: [], matches: [] }

function textBlock(overrides: Partial<AuthorBlock> = {}): AuthorBlock {
  return { id: 'b1', sortOrder: 0, kind: 'text', title: { ar: 'تمهيد', en: 'Intro' }, content: { body: { ar: 'نص', en: 'Text' } }, exercise: null, updatedAt: '2026-12-04T10:00:00.000Z', ...overrides }
}

function exerciseBlock(attemptCount = 0): AuthorBlock {
  return {
    id: 'b2',
    sortOrder: 1,
    kind: 'exercise',
    title: null,
    content: null,
    exercise: { questionId: 'q1', points: 2, isRequired: true, attemptsAllowed: 3, revealAnswer: 'after_done', attemptCount, question: null, presented: PRESENTED },
    updatedAt: '2026-12-04T10:00:00.000Z',
  }
}

describe('lessonBlocks.model', () => {
  it('sends nothing when the list on screen is the stored one', () => {
    const stored = [textBlock(), exerciseBlock(), textBlock({ id: 'b3', kind: 'video', title: null, content: { provider: 'youtube', videoId: 'abc', url: 'https://www.youtube.com/watch?v=abc', durationSeconds: null } })]
    expect(planBlocks(stored, stored.map(draftOf))).toBeNull()
  })

  it('keeps the other languages of a title and a text, and sends the whole list on a change', () => {
    const stored = [textBlock(), exerciseBlock()]
    const drafts = stored.map(draftOf)
    drafts[0] = { ...drafts[0]!, body: 'نص جديد' }
    const body = planBlocks(stored, moveDraft(drafts, 1, -1))
    expect(body).toEqual([
      { id: 'b2', kind: 'exercise', title: null, questionId: 'q1', points: 2, isRequired: true, attemptsAllowed: 3, revealAnswer: 'after_done' },
      { id: 'b1', kind: 'text', title: { ar: 'تمهيد', en: 'Intro' }, content: { body: { ar: 'نص جديد', en: 'Text' } } },
    ])
  })

  it('builds a new exercise from a bank question with its own points', () => {
    const draft = questionDraft(makeQuestion({ id: 'q9', points: 3 }), 'new-1')
    expect(inputOf(draft)).toEqual({ kind: 'exercise', title: null, questionId: 'q9', points: 3, isRequired: true, attemptsAllowed: null, revealAnswer: 'after_done' })
  })

  it('checks each element before any request', () => {
    expect(blockIssues(emptyBlockDraft('text', 'k'))).toEqual(['body'])
    expect(blockIssues({ ...emptyBlockDraft('pdf', 'k'), url: 'http://example.com/a.pdf' })).toEqual(['url'])
    expect(blockIssues({ ...emptyBlockDraft('audio', 'k'), url: 'https://example.com/a.mp3' })).toEqual(['duration'])
    expect(blockIssues({ ...emptyBlockDraft('video', 'k'), provider: 'youtube', url: 'https://youtu.be/abc' })).toEqual([])
    expect(blockIssues({ ...emptyBlockDraft('video', 'k'), url: 'https://example.com/v.mp4' })).toEqual(['duration'])
    expect(blockIssues({ ...emptyBlockDraft('exercise', 'k'), points: 1.234, attemptsAllowed: 0 })).toEqual(['question', 'points', 'attempts'])
  })

  it('never removes an exercise learners answered', () => {
    expect(isRemovable(draftOf(exerciseBlock(0)))).toBe(true)
    expect(isRemovable(draftOf(exerciseBlock(4)))).toBe(false)
    expect(isRemovable(draftOf(textBlock()))).toBe(true)
  })
})
