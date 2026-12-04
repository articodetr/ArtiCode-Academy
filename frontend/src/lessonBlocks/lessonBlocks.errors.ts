// Maps a failed request of a lesson's elements and exercises (API-377..381) to a translation key, with the details a
// screen acts on: the elements the server refused (400 `blocks_invalid { problems }`), the exercises learners answered
// (409 `exercise_has_attempts { blockIds }`). Codes: backend/src/exercises/exercises.errors.ts, the curriculum ones it
// shares (course_not_found, lesson_not_found) and the guards. TSK-089 (local).
import { ApiError } from '../api/client'

export interface BlockProblemDetail {
  index: number
  problem: string
  details: string[]
}

export interface BlocksFailure {
  /** A translation key. */
  key: string
  code: string | null
  /** 400 blocks_invalid. */
  problems?: BlockProblemDetail[]
  /** 409 exercise_has_attempts. */
  blockIds?: string[]
}

const EDITOR_CODES = new Set([
  'blocks_invalid',
  'exercise_has_attempts',
  'question_not_available',
  'question_not_found',
  'exercise_response_invalid',
  'course_not_found',
  'lesson_not_found',
  'permission_denied',
])

const PLAYER_CODES = new Set(['exercise_response_invalid', 'exercise_done', 'exercise_attempts_exhausted', 'exercise_not_found', 'rate_limited'])

function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === 'string') : []
}

function bodyOf(error: ApiError): Record<string, unknown> {
  return (typeof error.body === 'object' && error.body !== null ? error.body : {}) as Record<string, unknown>
}

/** A failure of the author's editor (API-377..379). */
export function describeBlocksFailure(error: unknown): BlocksFailure {
  if (!(error instanceof ApiError)) return { key: 'login.errors.network', code: null }
  const body = bodyOf(error)
  if (error.code && EDITOR_CODES.has(error.code)) {
    const failure: BlocksFailure = { key: `exercises.editor.errors.${error.code}`, code: error.code }
    if (error.code === 'blocks_invalid') {
      failure.problems = (Array.isArray(body.problems) ? body.problems : []).flatMap((entry) => {
        if (entry === null || typeof entry !== 'object') return []
        const problem = entry as Record<string, unknown>
        return typeof problem.index === 'number' && typeof problem.problem === 'string' ? [{ index: problem.index, problem: problem.problem, details: strings(problem.details) }] : []
      })
    }
    if (error.code === 'exercise_has_attempts') failure.blockIds = strings(body.blockIds)
    return failure
  }
  if (error.status >= 500) return { key: 'login.errors.server', code: null }
  return { key: 'exercises.editor.errors.generic', code: error.code }
}

/** A failure of a learner's answer (API-380). */
export function describeAttemptFailure(error: unknown): BlocksFailure {
  if (!(error instanceof ApiError)) return { key: 'exercises.player.errors.generic', code: null }
  if (error.code && PLAYER_CODES.has(error.code)) return { key: `exercises.player.errors.${error.code}`, code: error.code }
  if (error.status === 429) return { key: 'exercises.player.errors.rate_limited', code: 'rate_limited' }
  return { key: 'exercises.player.errors.generic', code: error.code }
}
