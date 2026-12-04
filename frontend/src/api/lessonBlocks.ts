// A lesson's elements and interactive exercises (TSK-089 — local, provisional; roadmap §4u). Types mirror
// backend/src/exercises/exercises.dto.ts field by field:
//
//   - API-377 `GET  /api/courses/:id/curriculum/items/:itemId/blocks` — the author's list, WITH the keys (the author
//     rule of API-227/228: `courses.manage`, or the teacher of a class of the course reads; `canManage` says who writes).
//   - API-378 `PUT  /api/courses/:id/curriculum/items/:itemId/blocks` — the whole ordered list (≤ 30): kept by id,
//     created without one, removed when left out; one audit event per effective write. An exercise somebody answered
//     keeps its question and cannot be removed (409 `exercise_has_attempts`); its points and rules may change.
//   - API-379 `POST /api/courses/:id/curriculum/exercises/check` — the author checks an answer to a bank question
//     (the preview); nothing is stored.
//   - API-380 `POST /api/me/learning/items/:itemId/blocks/:blockId/attempts` — a learner's answer, graded by the
//     server at once (api/learning.ts); the key comes back only as the exercise's rule allows it.
//   - API-381 `GET  /api/classes/:id/exercise-results` — a class's results per exercise and per student.
//
// The question a learner sees is the PRESENTED one: options without their key, the items of an ordering question
// shuffled and named by opaque keys, the two sides of a matching question shuffled apart — the same engine as the
// online exams (questions/question-engine.ts on the server).
import { apiRequest } from './client'
import type { EnrollmentStudent } from './enrollments'
import type { QuestionStatus, QuestionType } from './questionBanks'
import type { LocalizedLabel } from './users'

/** The kinds of an element, in the order of the Prisma enum `lesson_block_kind`. */
export const LESSON_BLOCK_KINDS = ['text', 'image', 'video', 'audio', 'pdf', 'exercise'] as const
export type LessonBlockKind = (typeof LESSON_BLOCK_KINDS)[number]

/** When an exercise shows its answer and explanation: never, after every attempt, or once it is done (the default). */
export const EXERCISE_REVEALS = ['after_done', 'after_attempt', 'never'] as const
export type ExerciseReveal = (typeof EXERCISE_REVEALS)[number]

/** Mirrors of the limits (exercises.policy.ts — keep in sync). */
export const LESSON_BLOCKS_MAX = 30
export const EXERCISE_ATTEMPTS_MAX = 20
export const EXERCISE_POINTS_MIN = 0.01
export const EXERCISE_POINTS_LIMIT = 9999.99

/** `AttemptOptionDto`: a choice WITHOUT its key. */
export interface PresentedOption {
  id: string
  text: LocalizedLabel
  imageUrl: string | null
}

/** `AttemptItemDto`: an item of an ordering question or one side of a matching pair, named by an opaque key. */
export interface PresentedItem {
  key: string
  text: LocalizedLabel
}

/** `PresentedQuestionDto`: a question as a learner sees it — never its key. */
export interface PresentedQuestion {
  type: QuestionType
  prompt: LocalizedLabel
  imageUrl: string | null
  /** `single_choice`: the choices in display order; [] otherwise. */
  options: PresentedOption[]
  /** `ordering`: the items shuffled; `matching`: the first sides shuffled; [] otherwise. */
  items: PresentedItem[]
  /** `matching`: the other sides shuffled; [] otherwise. */
  matches: PresentedItem[]
}

/** `ExerciseKeyDto`: the answer of a question, once it may be shown; the field of the question's type is set. */
export interface ExerciseKey {
  correctOptionId: string | null
  correctAnswer: boolean | null
  /** `fill_blank`: the accepted answers as the author wrote them. */
  acceptedAnswers: LocalizedLabel[] | null
  /** `ordering`: the item keys in their correct order. */
  correctOrder: string[] | null
  /** `matching`: first-side key → its match's key. */
  correctPairs: Record<string, string> | null
  explanation: LocalizedLabel | null
}

/** One answer as the server takes it (`response`): exactly the field of the question's type. */
export type ExerciseResponse = { optionId: string } | { value: boolean } | { text: string } | { order: string[] } | { pairs: Record<string, string> }

/** `AttemptAnswerDto`: a stored answer as it is shown back — every field, the one of the question's type set. */
export interface ShownAnswer {
  optionId: string | null
  value: boolean | null
  text?: string | null
  order?: string[] | null
  pairs?: Record<string, string> | null
}

// ---------------------------------------------------------------------------
// The author (API-377..379)
// ---------------------------------------------------------------------------

export interface AuthorQuestionOption {
  id: string
  text: LocalizedLabel
  isCorrect: boolean
  matchText: LocalizedLabel | null
  imageUrl: string | null
}

/** The bank question an exercise serves, with its key — the author's view only. */
export interface AuthorExerciseQuestion {
  id: string
  bankId: string
  type: QuestionType
  status: QuestionStatus
  prompt: LocalizedLabel
  explanation: LocalizedLabel | null
  imageUrl: string | null
  points: number
  correctAnswer: boolean | null
  options: AuthorQuestionOption[]
}

export interface AuthorExercise {
  questionId: string
  points: number
  isRequired: boolean
  attemptsAllowed: number | null
  revealAnswer: ExerciseReveal
  /** Learners' attempts so far: above 0 the element keeps its question and cannot be removed. */
  attemptCount: number
  /** Null when the question is out of the caller's reach. */
  question: AuthorExerciseQuestion | null
  /** The question as a learner would see it — for the preview. */
  presented: PresentedQuestion
}

export interface AuthorBlock {
  id: string
  sortOrder: number
  kind: LessonBlockKind
  title: LocalizedLabel | null
  /** A media element's content, in the shape of the lesson content of its kind; null for an exercise. */
  content: Record<string, unknown> | null
  exercise: AuthorExercise | null
  updatedAt: string
}

export interface LessonBlocks {
  itemId: string
  /** True when the caller may write the list (the API-227 author rule). */
  canManage: boolean
  blocks: AuthorBlock[]
}

/** One element of API-378: kept by `id`, created without one. A media element carries `content`, an exercise `questionId` and its rules. */
export interface LessonBlockInput {
  id?: string
  kind: LessonBlockKind
  title?: LocalizedLabel | null
  content?: Record<string, unknown> | null
  questionId?: string | null
  /** Absent/null = the question's own points. */
  points?: number | null
  isRequired?: boolean
  /** 1..20, null = unlimited. */
  attemptsAllowed?: number | null
  revealAnswer?: ExerciseReveal
}

export interface ExerciseCheckResult {
  isCorrect: boolean
  key: ExerciseKey
}

const blocksPath = (courseId: string, itemId: string) => `/api/courses/${encodeURIComponent(courseId)}/curriculum/items/${encodeURIComponent(itemId)}/blocks`

/** API-377. */
export function getLessonBlocks(courseId: string, itemId: string, signal?: AbortSignal): Promise<LessonBlocks> {
  return apiRequest<LessonBlocks>(blocksPath(courseId, itemId), { signal })
}

/** API-378: 400 `blocks_invalid { problems }`, 409 `exercise_has_attempts { blockIds }`, 422 `question_not_available { questionIds }`. */
export function replaceLessonBlocks(courseId: string, itemId: string, blocks: LessonBlockInput[]): Promise<LessonBlocks> {
  return apiRequest<LessonBlocks>(blocksPath(courseId, itemId), { method: 'PUT', body: { blocks } })
}

/** API-379: the author's preview check — 400 `exercise_response_invalid { problem }` for a malformed answer. */
export function checkExercise(courseId: string, questionId: string, response: ExerciseResponse): Promise<ExerciseCheckResult> {
  return apiRequest<ExerciseCheckResult>(`/api/courses/${encodeURIComponent(courseId)}/curriculum/exercises/check`, { method: 'POST', body: { questionId, response } })
}

// ---------------------------------------------------------------------------
// The learner (API-231 `blocks`, API-380)
// ---------------------------------------------------------------------------

export interface LearnerExerciseAttempt {
  attemptNo: number
  isCorrect: boolean
  pointsAwarded: number
  answer: ShownAnswer
  at: string
}

export interface LearnerExercise {
  points: number
  isRequired: boolean
  attemptsAllowed: number | null
  attemptsUsed: number
  /** Answered correctly, or no attempt left. */
  done: boolean
  revealAnswer: ExerciseReveal
  question: PresentedQuestion
  /** The learner's latest attempt. */
  lastAttempt: LearnerExerciseAttempt | null
  /** The answer and the explanation, once the exercise's rule allows it. */
  key: ExerciseKey | null
}

export interface LearnerBlock {
  id: string
  kind: LessonBlockKind
  title: LocalizedLabel | null
  content: Record<string, unknown> | null
  exercise: LearnerExercise | null
}

export interface ExerciseAttemptOutcome {
  attemptNo: number
  isCorrect: boolean
  pointsAwarded: number
  maxPoints: number
}

// ---------------------------------------------------------------------------
// A class's results (API-381)
// ---------------------------------------------------------------------------

export interface ClassExercise {
  blockId: string
  lesson: { id: string; title: LocalizedLabel }
  title: LocalizedLabel | null
  questionType: QuestionType
  prompt: LocalizedLabel
  points: number
  isRequired: boolean
  /** Students who answered at least once. */
  attempted: number
  /** Students who answered correctly. */
  correct: number
  /** correct ÷ attempted, floored; null when nobody answered. */
  passRate: number | null
  attempts: number
}

export interface ClassExerciseStudent {
  enrollmentId: string
  student: EnrollmentStudent
  answered: number
  correct: number
  points: number
  maxPoints: number
  pendingRequired: number
}

export interface ClassExerciseResults {
  classId: string
  exercises: ClassExercise[]
  students: ClassExerciseStudent[]
}

/** API-381: `enrollments.read` with the class visibility (a teacher of the class, or `classes.manage`); others 404. */
export function getClassExerciseResults(classId: string, signal?: AbortSignal): Promise<ClassExerciseResults> {
  return apiRequest<ClassExerciseResults>(`/api/classes/${encodeURIComponent(classId)}/exercise-results`, { signal })
}
