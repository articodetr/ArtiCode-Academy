// One learner's answer to a presented question (TSK-089 — local, roadmap §4u), shared by the online exam page and the
// lesson exercises: the five types the server's one engine grades (questions/question-engine.ts). Pure; unit-tested in
// answer.model.test.ts. Nothing here knows which answer is right — the server grades, and shows the key only as its
// rule allows (SEC-R-24).
//
//   - single_choice → `{ optionId }`, true_false → `{ value }`, fill_blank → `{ text }` (the server normalises it),
//     ordering → `{ order: [every item key] }`, matching → `{ pairs: { itemKey: matchKey } }` with EVERY item paired.
//   - An ordering or matching answer is whole or it is no answer: a half-matched question sends nothing.
import type { ExerciseResponse, PresentedQuestion, ShownAnswer } from '../../api/lessonBlocks'
import type { QuestionType } from '../../api/questionBanks'

/** The longest typed answer (`FILL_BLANK_ANSWER_MAX`). */
export const TYPED_ANSWER_MAX = 500

/** An answer on screen: every field, the one of the question's type set; null = no answer. */
export interface AnswerDraft {
  optionId: string | null
  value: boolean | null
  text: string | null
  order: string[] | null
  pairs: Record<string, string> | null
}

export const EMPTY_ANSWER: AnswerDraft = { optionId: null, value: null, text: null, order: null, pairs: null }

export const choiceDraft = (optionId: string): AnswerDraft => ({ ...EMPTY_ANSWER, optionId })
export const booleanDraft = (value: boolean): AnswerDraft => ({ ...EMPTY_ANSWER, value })
export const textDraft = (text: string): AnswerDraft => ({ ...EMPTY_ANSWER, text })
export const orderDraft = (order: string[]): AnswerDraft => ({ ...EMPTY_ANSWER, order: [...order] })
export const pairsDraft = (pairs: Record<string, string>): AnswerDraft => ({ ...EMPTY_ANSWER, pairs: { ...pairs } })

/** A stored answer as the server shows it back, on screen; null when it holds none. */
export function draftOfShown(shown: ShownAnswer | null | undefined): AnswerDraft | null {
  if (!shown) return null
  const draft: AnswerDraft = {
    optionId: shown.optionId ?? null,
    value: shown.value ?? null,
    text: shown.text ?? null,
    order: shown.order ?? null,
    pairs: shown.pairs ?? null,
  }
  return hasAnyField(draft) ? draft : null
}

function hasAnyField(answer: AnswerDraft): boolean {
  return answer.optionId !== null || answer.value !== null || (answer.text !== null && answer.text.trim() !== '') || answer.order !== null || answer.pairs !== null
}

type QuestionShape = Pick<PresentedQuestion, 'type' | 'items'>

/** True when the answer is a whole answer of its question — what the server would grade. */
export function isCompleteAnswer(question: QuestionShape, answer: AnswerDraft | null | undefined): boolean {
  if (!answer) return false
  switch (question.type) {
    case 'single_choice':
      return answer.optionId !== null
    case 'true_false':
      return answer.value !== null
    case 'fill_blank':
      return answer.text !== null && answer.text.trim() !== ''
    case 'ordering':
      return answer.order !== null && answer.order.length === question.items.length && new Set(answer.order).size === question.items.length
    case 'matching': {
      if (answer.pairs === null) return false
      const keys = question.items.map((item) => item.key)
      return keys.length > 0 && keys.every((key) => typeof answer.pairs![key] === 'string') && Object.keys(answer.pairs).length === keys.length
    }
  }
}

/** The body the server takes for a whole answer (API-379/380 `response`); null while the answer is not whole. */
export function responseOf(question: QuestionShape, answer: AnswerDraft | null | undefined): ExerciseResponse | null {
  if (!answer || !isCompleteAnswer(question, answer)) return null
  switch (question.type) {
    case 'single_choice':
      return { optionId: answer.optionId! }
    case 'true_false':
      return { value: answer.value! }
    case 'fill_blank':
      return { text: answer.text!.slice(0, TYPED_ANSWER_MAX) }
    case 'ordering':
      return { order: [...answer.order!] }
    case 'matching':
      return { pairs: { ...answer.pairs! } }
  }
}

/** Two answers that would be sent as the same thing. */
export function sameAnswerDraft(a: AnswerDraft | null | undefined, b: AnswerDraft | null | undefined): boolean {
  const left = a && hasAnyField(a) ? a : null
  const right = b && hasAnyField(b) ? b : null
  if (left === null || right === null) return left === right
  return (
    left.optionId === right.optionId &&
    left.value === right.value &&
    (left.text ?? '') === (right.text ?? '') &&
    JSON.stringify(left.order) === JSON.stringify(right.order) &&
    JSON.stringify(sortedPairs(left.pairs)) === JSON.stringify(sortedPairs(right.pairs))
  )
}

function sortedPairs(pairs: Record<string, string> | null): [string, string][] | null {
  return pairs === null ? null : Object.entries(pairs).sort(([a], [b]) => a.localeCompare(b))
}

/** The order with the item at `from` moved to `to` (both clamped into the list). */
export function moveKey(order: readonly string[], from: number, to: number): string[] {
  const list = [...order]
  if (from < 0 || from >= list.length) return list
  const target = Math.max(0, Math.min(list.length - 1, to))
  const [moved] = list.splice(from, 1)
  list.splice(target, 0, moved!)
  return list
}

/**
 * The pairs with `itemKey` matched to `matchKey` (null unmatches it). A match is used once: a match another item held
 * moves to this one, and that item is left unmatched.
 */
export function pairWith(pairs: Readonly<Record<string, string>>, itemKey: string, matchKey: string | null): Record<string, string> {
  const next: Record<string, string> = {}
  for (const [left, right] of Object.entries(pairs)) {
    if (left === itemKey) continue
    if (matchKey !== null && right === matchKey) continue
    next[left] = right
  }
  if (matchKey !== null) next[itemKey] = matchKey
  return next
}

/** The text of an item or a match by its key (the presented question names them); the key itself if unknown. */
export function itemTextOf(items: readonly { key: string; text: { ar: string } }[], key: string): { ar: string } | null {
  return items.find((item) => item.key === key)?.text ?? null
}

/** The question types whose answer is built in several steps and sent only once whole. */
export function isComposedType(type: QuestionType): boolean {
  return type === 'ordering' || type === 'matching'
}
