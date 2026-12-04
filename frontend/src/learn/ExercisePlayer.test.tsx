// TEST-394 (local, provisional — TSK-089): a learner answers a lesson exercise — the answer goes to API-380 as typed, the verdict and the key
// are the server's, «محاولة جديدة» clears the controls, and a finished exercise shows the answer beside the key.
import { fireEvent, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { ExerciseAttemptResult } from '../api/learning'
import type { LearnerBlock, LearnerExercise } from '../api/lessonBlocks'
import { ar } from '../i18n/ar'
import { jsonResponse, mockFetch } from '../test/http'
import { renderWithProviders } from '../test/render'
import { ExercisePlayer } from './ExercisePlayer'

const PROGRESS = { state: 'started', percent: null, completedAt: null, watchedPercent: null, positionSeconds: null } as never

function block(exercise: Partial<LearnerExercise> = {}): LearnerBlock & { exercise: LearnerExercise } {
  return {
    id: 'blk-1',
    kind: 'exercise',
    title: { ar: 'تدريب' },
    content: null,
    exercise: {
      points: 2,
      isRequired: true,
      attemptsAllowed: 3,
      attemptsUsed: 0,
      done: false,
      revealAnswer: 'after_attempt',
      question: { type: 'fill_blank', prompt: { ar: 'ما السورة التي تُقرأ في كل ركعة؟' }, imageUrl: null, options: [], items: [], matches: [] },
      lastAttempt: null,
      key: null,
      ...exercise,
    },
  }
}

function answerOf(exercise: Partial<LearnerExercise>, isCorrect: boolean): ExerciseAttemptResult {
  const next = block(exercise)
  return {
    attempt: { attemptNo: next.exercise.attemptsUsed, isCorrect, pointsAwarded: isCorrect ? 2 : 0, maxPoints: 2 },
    block: next,
    pendingExercises: isCorrect ? [] : ['blk-1'],
    progress: PROGRESS,
    section: { required: 1, completedRequired: 0, percent: 0 } as never,
    unit: null,
    course: { required: 1, completedRequired: 0, percent: 0 } as never,
    completedNow: false,
    certificate: null,
  }
}

describe('ExercisePlayer', () => {
  it('sends the typed answer, shows the server’s verdict and key, and clears the controls for a new attempt', async () => {
    const wrong = answerOf(
      {
        attemptsUsed: 1,
        lastAttempt: { attemptNo: 1, isCorrect: false, pointsAwarded: 0, answer: { optionId: null, value: null, text: 'البقرة' }, at: '2026-12-04T10:00:00.000Z' },
        key: { correctOptionId: null, correctAnswer: null, acceptedAnswers: [{ ar: 'الفاتحة' }], correctOrder: null, correctPairs: null, explanation: { ar: 'لا صلاة إلا بها.' } },
      },
      false,
    )
    const fetchMock = mockFetch(() => jsonResponse(201, wrong))
    const onAnswered = vi.fn()
    renderWithProviders(<ExercisePlayer itemId="item-1" block={block()} onAnswered={onAnswered} />)

    const check = screen.getByText(ar.exercises.player.check).closest('button')!
    expect(check).toBeDisabled()
    fireEvent.change(screen.getByPlaceholderText(ar.exercises.answer.textPlaceholder), { target: { value: 'البقرة' } })
    fireEvent.click(check)

    await screen.findByText(ar.exercises.player.wrong)
    const [url, init] = fetchMock.mock.calls[0]!
    expect(String(url)).toBe('/api/me/learning/items/item-1/blocks/blk-1/attempts')
    expect(JSON.parse(String(init?.body))).toEqual({ response: { text: 'البقرة' } })
    expect(onAnswered).toHaveBeenCalledWith(wrong)
    expect(screen.getByText('الفاتحة')).toBeInTheDocument()
    expect(screen.getByText('لا صلاة إلا بها.')).toBeInTheDocument()

    fireEvent.click(screen.getByText(ar.exercises.player.retry).closest('button')!)
    await waitFor(() => expect((screen.getByPlaceholderText(ar.exercises.answer.textPlaceholder) as HTMLInputElement).value).toBe(''))
  })

  it('shows a finished exercise with the learner’s answer and no controls', () => {
    renderWithProviders(
      <ExercisePlayer
        itemId="item-1"
        block={block({
          done: true,
          attemptsUsed: 1,
          revealAnswer: 'never',
          lastAttempt: { attemptNo: 1, isCorrect: true, pointsAwarded: 2, answer: { optionId: null, value: null, text: 'الفاتحة' }, at: '2026-12-04T10:00:00.000Z' },
        })}
      />,
    )
    expect(screen.getByText(ar.exercises.player.done, { exact: false })).toBeInTheDocument()
    expect(screen.queryByPlaceholderText(ar.exercises.answer.textPlaceholder)).toBeNull()
    expect(screen.getByText(ar.exercises.player.keyNever)).toBeInTheDocument()
  })

  it('sends nothing in the author’s preview', () => {
    const fetchMock = mockFetch(() => jsonResponse(500, {}))
    renderWithProviders(<ExercisePlayer itemId="item-1" block={block()} preview />)
    fireEvent.change(screen.getByPlaceholderText(ar.exercises.answer.textPlaceholder), { target: { value: 'الفاتحة' } })
    expect(screen.getByText(ar.exercises.player.check).closest('button')).toBeDisabled()
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
