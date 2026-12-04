// A question the TEACHER holds with its key (TSK-089 — local, roadmap §4u) — a frozen exam copy, a student's graded
// attempt — turned into what the shared views take: the presented shape (options, items, matches) and the key, the
// way the server's one engine reads the options (backend/src/questions/question-engine.ts):
//
//   - single_choice: the option whose `isCorrect` is true is the key;
//   - true_false: `correctAnswer`;
//   - fill_blank: every option is an accepted answer;
//   - ordering: the options in their stored order ARE the correct order;
//   - matching: each option is a pair — its text the item, its `matchText` the match.
//
// A teacher-side attempt names each option's opaque `key` / `matchKey` (what the student's answer names); a frozen
// copy without them keys the views by the option id. previewOf() builds the LEARNER's view of a question without any
// of it: the choices, and the items and matches in a scrambled order that does not follow the stored (correct) one.
// Pure; unit-tested in answer.present.test.ts.
import type { ExerciseKey, PresentedQuestion } from '../../api/lessonBlocks'
import type { QuestionType } from '../../api/questionBanks'
import type { LocalizedLabel } from '../../api/users'

/** An option as the teacher's routes send it. */
export interface KeyedOption {
  id: string
  text: LocalizedLabel
  isCorrect: boolean
  matchText?: LocalizedLabel | null
  imageUrl?: string | null
  /** The opaque item key a student's answer names (a teacher-side attempt). */
  key?: string
  /** The opaque match key a student's answer names (a teacher-side attempt). */
  matchKey?: string
}

export interface KeyedQuestion {
  type: QuestionType
  options: readonly KeyedOption[]
  correctAnswer?: boolean | null
  explanation?: LocalizedLabel | null
}

export type PresentedShape = Pick<PresentedQuestion, 'type' | 'options' | 'items' | 'matches'>

const itemKeyOf = (option: KeyedOption) => option.key ?? option.id
const matchKeyOf = (option: KeyedOption) => option.matchKey ?? `${option.id}:match`

/** The types the shared views show (the two older ones keep their own screens). */
export function isEngineOnlyType(type: QuestionType): boolean {
  return type === 'fill_blank' || type === 'ordering' || type === 'matching'
}

/** The presented shape of a question the teacher holds, in the STORED order (the views mark the key, so order is no secret here). */
export function shapeOf(question: KeyedQuestion): PresentedShape {
  const choices = question.type === 'single_choice' ? question.options.map((option) => ({ id: option.id, text: option.text, imageUrl: option.imageUrl ?? null })) : []
  const items = question.type === 'ordering' || question.type === 'matching' ? question.options.map((option) => ({ key: itemKeyOf(option), text: option.text })) : []
  const matches = question.type === 'matching' ? question.options.map((option) => ({ key: matchKeyOf(option), text: option.matchText ?? { ar: '' } })) : []
  return { type: question.type, options: choices, items, matches }
}

/** The key of a question the teacher holds, as the shared key view takes it. */
export function keyOf(question: KeyedQuestion): ExerciseKey {
  const key: ExerciseKey = { correctOptionId: null, correctAnswer: null, acceptedAnswers: null, correctOrder: null, correctPairs: null, explanation: question.explanation ?? null }
  switch (question.type) {
    case 'single_choice':
      return { ...key, correctOptionId: question.options.find((option) => option.isCorrect)?.id ?? null }
    case 'true_false':
      return { ...key, correctAnswer: question.correctAnswer ?? null }
    case 'fill_blank':
      return { ...key, acceptedAnswers: question.options.map((option) => option.text) }
    case 'ordering':
      return { ...key, correctOrder: question.options.map(itemKeyOf) }
    case 'matching':
      return { ...key, correctPairs: Object.fromEntries(question.options.map((option) => [itemKeyOf(option), matchKeyOf(option)])) }
  }
}

/** A stable scramble: by a hash of the key, so the stored (correct) order never shows through a preview. */
function scrambled<T extends { key: string }>(list: readonly T[]): T[] {
  const hash = (value: string) => {
    let h = 2166136261
    for (let i = 0; i < value.length; i += 1) {
      h ^= value.charCodeAt(i)
      h = Math.imul(h, 16777619)
    }
    return h >>> 0
  }
  const result = [...list].sort((a, b) => hash(a.key) - hash(b.key) || a.key.localeCompare(b.key))
  // A list the hash left in the stored order is turned once, so an ordering preview never starts solved.
  if (result.length > 1 && result.every((entry, index) => entry.key === list[index]!.key)) result.push(result.shift()!)
  return result
}

/** The learner's view of a question the teacher holds: no key — the items and matches scrambled. */
export function previewOf(question: KeyedQuestion): PresentedShape {
  const shape = shapeOf(question)
  return { ...shape, items: scrambled(shape.items), matches: scrambled(shape.matches) }
}

/**
 * The opaque key the server names an ordering item or a matching side by: the first 16 hex digits of
 * SHA-256(`<option id>:<side>`) — a mirror of `itemKey()` of backend/src/questions/question-engine.ts (keep in sync).
 * Null where the browser has no Web Crypto (a page served over plain http on another host).
 */
export async function serverItemKey(optionId: string, side: 'left' | 'right'): Promise<string | null> {
  const subtle = globalThis.crypto?.subtle
  if (!subtle) return null
  const digest = await subtle.digest('SHA-256', new TextEncoder().encode(`${optionId}:${side}`))
  return Array.from(new Uint8Array(digest).slice(0, 8), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

/**
 * A bank question as a learner would be served it, with the SERVER's keys — so an answer built on it can be checked
 * by API-379 — and its items and matches scrambled. Null when the keys cannot be computed here.
 */
export async function presentedOf(question: KeyedQuestion & { prompt: LocalizedLabel; imageUrl?: string | null }): Promise<PresentedQuestion | null> {
  const base: PresentedQuestion = { type: question.type, prompt: question.prompt, imageUrl: question.imageUrl ?? null, options: [], items: [], matches: [] }
  if (question.type === 'single_choice') return { ...base, options: question.options.map((option) => ({ id: option.id, text: option.text, imageUrl: option.imageUrl ?? null })) }
  if (question.type !== 'ordering' && question.type !== 'matching') return base
  const items: { key: string; text: LocalizedLabel }[] = []
  const matches: { key: string; text: LocalizedLabel }[] = []
  for (const option of question.options) {
    const left = await serverItemKey(option.id, 'left')
    const right = await serverItemKey(option.id, 'right')
    if (left === null || right === null) return null
    items.push({ key: left, text: option.text })
    if (question.type === 'matching') matches.push({ key: right, text: option.matchText ?? { ar: '' } })
  }
  return { ...base, items: scrambled(items), matches: scrambled(matches) }
}
