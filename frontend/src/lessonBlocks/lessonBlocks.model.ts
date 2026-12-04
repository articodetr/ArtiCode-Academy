// The elements of a lesson as the author edits them (TSK-089 — local, roadmap §4u): pure rules, unit-tested in
// lessonBlocks.model.test.ts. The list on screen is a list of DRAFTS — one per element, the stored ones kept by id —
// turned into the body of API-378 (the WHOLE ordered list) only when it differs from what the server holds.
//
//   - A media element (text, image, video, audio, pdf) carries the content of its kind in the shape of a lesson's
//     content (learning.content.ts on the server): a text `{ body }`, an image `{ url, alt }`, a video
//     `{ provider, url, durationSeconds }` (a file video needs its length), an audio `{ url, durationSeconds }`, a PDF
//     `{ url }`. The Arabic text is edited here; the English / Turkish the server holds are kept as they were.
//   - An exercise names a bank question with its points (the question's own by default), whether it is required to
//     complete the lesson, its attempts (null = unlimited) and when it shows its answer. An exercise learners answered
//     keeps its question and cannot be removed — the server refuses it (409 `exercise_has_attempts`), the editor
//     does not offer it.
//
// It never decides what is right: the key is the bank question's, the grading the server's.
import type { AuthorBlock, AuthorExerciseQuestion, ExerciseReveal, LessonBlockInput, LessonBlockKind, PresentedQuestion } from '../api/lessonBlocks'
import { EXERCISE_ATTEMPTS_MAX, EXERCISE_POINTS_LIMIT, EXERCISE_POINTS_MIN, LESSON_BLOCKS_MAX } from '../api/lessonBlocks'
import type { Question } from '../api/questionBanks'
import type { LocalizedLabel } from '../api/users'

export type VideoProvider = 'file' | 'youtube' | 'vimeo'

export const MEDIA_SECONDS_MAX = 86400

/** One element on screen. */
export interface BlockDraft {
  /** A stable key for the screen: the element's id, or a local one for a new element. */
  key: string
  /** The stored element's id; absent for a new one. */
  id?: string
  kind: LessonBlockKind
  /** The Arabic title ('' = none) and the other languages the server held. */
  title: string
  titleRest: Omit<LocalizedLabel, 'ar'>
  /** A text: its Arabic body and the other languages the server held. */
  body: string
  bodyRest: Omit<LocalizedLabel, 'ar'>
  /** An image, a video, an audio, a PDF. */
  url: string
  /** An image: its Arabic description ('' = none) and the other languages the server held. */
  alt: string
  altRest: Omit<LocalizedLabel, 'ar'>
  provider: VideoProvider
  /** A video or an audio: its length; null = not given (a YouTube or Vimeo video). */
  durationSeconds: number | null
  /** A file video's captions, kept as the server held them (no editor for them here). */
  captions: unknown[] | null
  /** An exercise. */
  questionId: string | null
  question: AuthorExerciseQuestion | null
  presented: PresentedQuestion | null
  points: number | null
  isRequired: boolean
  attemptsAllowed: number | null
  revealAnswer: ExerciseReveal
  /** Learners' attempts at a stored exercise. */
  attemptCount: number
}

const restOf = (label: LocalizedLabel | null | undefined): Omit<LocalizedLabel, 'ar'> => {
  const rest: Omit<LocalizedLabel, 'ar'> = {}
  if (label?.en) rest.en = label.en
  if (label?.tr) rest.tr = label.tr
  return rest
}

const stringOf = (value: unknown): string => (typeof value === 'string' ? value : '')
const numberOf = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) ? value : null)
const labelOf = (value: unknown): LocalizedLabel | null =>
  value !== null && typeof value === 'object' && typeof (value as { ar?: unknown }).ar === 'string' ? (value as LocalizedLabel) : null

const BLANK: Omit<BlockDraft, 'key' | 'kind'> = {
  title: '',
  titleRest: {},
  body: '',
  bodyRest: {},
  url: '',
  alt: '',
  altRest: {},
  provider: 'file',
  durationSeconds: null,
  captions: null,
  questionId: null,
  question: null,
  presented: null,
  points: null,
  isRequired: true,
  attemptsAllowed: null,
  revealAnswer: 'after_done',
  attemptCount: 0,
}

/** A new, empty element of a kind (an exercise gets its question from questionDraft()). */
export function emptyBlockDraft(kind: LessonBlockKind, key: string): BlockDraft {
  return { ...BLANK, key, kind }
}

/** The bank question an exercise serves, from a question the picker or the editor handed over. */
export function exerciseQuestionOf(question: Question): AuthorExerciseQuestion {
  return {
    id: question.id,
    bankId: question.bankId,
    type: question.type,
    status: question.status,
    prompt: question.prompt,
    explanation: question.explanation,
    imageUrl: question.imageUrl,
    points: question.points,
    correctAnswer: question.correctAnswer,
    options: question.options.map((option) => ({ id: option.id, text: option.text, isCorrect: option.isCorrect, matchText: option.matchText, imageUrl: option.imageUrl })),
  }
}

/** A new exercise on a bank question: its points by default, required, unlimited attempts, the answer once done. */
export function questionDraft(question: Question, key: string): BlockDraft {
  return { ...BLANK, key, kind: 'exercise', questionId: question.id, question: exerciseQuestionOf(question), points: question.points }
}

/** A stored element on screen. */
export function draftOf(block: AuthorBlock): BlockDraft {
  const content = block.content ?? {}
  const body = labelOf(content.body)
  const alt = labelOf(content.alt)
  const draft: BlockDraft = {
    ...BLANK,
    key: block.id,
    id: block.id,
    kind: block.kind,
    title: block.title?.ar ?? '',
    titleRest: restOf(block.title),
    body: body?.ar ?? '',
    bodyRest: restOf(body),
    url: stringOf(content.url),
    alt: alt?.ar ?? '',
    altRest: restOf(alt),
    provider: content.provider === 'youtube' || content.provider === 'vimeo' ? content.provider : 'file',
    durationSeconds: numberOf(content.durationSeconds),
    captions: Array.isArray(content.captions) ? content.captions : null,
  }
  if (block.exercise) {
    draft.questionId = block.exercise.questionId
    draft.question = block.exercise.question
    draft.presented = block.exercise.presented
    draft.points = block.exercise.points
    draft.isRequired = block.exercise.isRequired
    draft.attemptsAllowed = block.exercise.attemptsAllowed
    draft.revealAnswer = block.exercise.revealAnswer
    draft.attemptCount = block.exercise.attemptCount
  }
  return draft
}

const labelWith = (ar: string, rest: Omit<LocalizedLabel, 'ar'>): LocalizedLabel => ({ ar: ar.trim(), ...rest })

/** The content of a media element, in the shape the server takes. */
export function contentOf(draft: BlockDraft): Record<string, unknown> | null {
  const url = draft.url.trim()
  switch (draft.kind) {
    case 'text':
      return { body: labelWith(draft.body, draft.bodyRest) }
    case 'image':
      return { url, alt: draft.alt.trim() ? labelWith(draft.alt, draft.altRest) : null }
    case 'video':
      if (draft.provider === 'file') return { provider: 'file', url, durationSeconds: draft.durationSeconds, ...(draft.captions && draft.captions.length > 0 ? { captions: draft.captions } : {}) }
      return { provider: draft.provider, url, durationSeconds: draft.durationSeconds }
    case 'audio':
      return { url, durationSeconds: draft.durationSeconds }
    case 'pdf':
      return { url }
    case 'exercise':
      return null
  }
}

/** One element of API-378. */
export function inputOf(draft: BlockDraft): LessonBlockInput {
  const title = draft.title.trim() ? labelWith(draft.title, draft.titleRest) : null
  const base: LessonBlockInput = { ...(draft.id ? { id: draft.id } : {}), kind: draft.kind, title }
  if (draft.kind === 'exercise') {
    return { ...base, questionId: draft.questionId, points: draft.points, isRequired: draft.isRequired, attemptsAllowed: draft.attemptsAllowed, revealAnswer: draft.revealAnswer }
  }
  return { ...base, content: contentOf(draft) }
}

function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`
  if (value !== null && typeof value === 'object') {
    return `{${Object.entries(value as Record<string, unknown>)
      .filter(([, entry]) => entry !== undefined)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, entry]) => `${JSON.stringify(key)}:${canonical(entry)}`)
      .join(',')}}`
  }
  return JSON.stringify(value ?? null)
}

/** The body of API-378, or null when the list on screen is the one the server holds. */
export function planBlocks(stored: readonly AuthorBlock[], drafts: readonly BlockDraft[]): LessonBlockInput[] | null {
  const next = drafts.map(inputOf)
  const before = stored.map((block) => inputOf(draftOf(block)))
  return canonical(next) === canonical(before) ? null : next
}

/** What keeps an element from being saved, checked on screen before any request. */
export type BlockIssue = 'body' | 'url' | 'duration' | 'question' | 'points' | 'attempts'

const HTTPS = /^https:\/\/[^\s/?#]+\.[^\s/?#]+(?:[/?#]\S*)?$/i

export function isHttpsLink(value: string): boolean {
  return HTTPS.test(value.trim())
}

const twoDecimals = (value: number) => Math.round(value * 100) === value * 100 || Math.abs(Math.round(value * 100) - value * 100) < 1e-6

export function blockIssues(draft: BlockDraft): BlockIssue[] {
  const issues: BlockIssue[] = []
  switch (draft.kind) {
    case 'text':
      if (!draft.body.trim()) issues.push('body')
      break
    case 'image':
    case 'pdf':
      if (!isHttpsLink(draft.url)) issues.push('url')
      break
    case 'video':
      if (!isHttpsLink(draft.url)) issues.push('url')
      if (draft.provider === 'file' ? !isMediaSeconds(draft.durationSeconds) : draft.durationSeconds !== null && !isMediaSeconds(draft.durationSeconds)) issues.push('duration')
      break
    case 'audio':
      if (!isHttpsLink(draft.url)) issues.push('url')
      if (!isMediaSeconds(draft.durationSeconds)) issues.push('duration')
      break
    case 'exercise':
      if (!draft.questionId) issues.push('question')
      if (draft.points === null || draft.points < EXERCISE_POINTS_MIN || draft.points > EXERCISE_POINTS_LIMIT || !twoDecimals(draft.points)) issues.push('points')
      if (draft.attemptsAllowed !== null && (!Number.isInteger(draft.attemptsAllowed) || draft.attemptsAllowed < 1 || draft.attemptsAllowed > EXERCISE_ATTEMPTS_MAX)) issues.push('attempts')
      break
  }
  return issues
}

export function isMediaSeconds(value: number | null): boolean {
  return value !== null && Number.isInteger(value) && value >= 1 && value <= MEDIA_SECONDS_MAX
}

/** The list with the element at `from` moved one place up (-1) or down (+1). */
export function moveDraft(drafts: readonly BlockDraft[], from: number, delta: -1 | 1): BlockDraft[] {
  const to = from + delta
  if (from < 0 || from >= drafts.length || to < 0 || to >= drafts.length) return [...drafts]
  const next = [...drafts]
  const [moved] = next.splice(from, 1)
  next.splice(to, 0, moved!)
  return next
}

/** True when an element can leave the list on screen: anything but an exercise learners answered. */
export function isRemovable(draft: BlockDraft): boolean {
  return draft.kind !== 'exercise' || draft.attemptCount === 0
}

/** True when the list takes another element. */
export function hasRoom(drafts: readonly BlockDraft[]): boolean {
  return drafts.length < LESSON_BLOCKS_MAX
}
