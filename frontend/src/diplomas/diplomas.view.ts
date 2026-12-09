// TSK-098 — pure rules of the diploma screens (the office's «الدبلومات», the catalog section, «دبلوماتي» and the
// transcript). Every number is the server's; nothing here computes a grade. Unit-tested in diplomas.view.test.ts.
import { ApiError } from '../api/client'
import { coverSrc } from '../catalog/catalog.view'
import type { BatchStatus, CourseState, DiplomaDetail, DiplomaEnrollmentStatus, DiplomaInput, DiplomaStatus } from '../api/diplomas'

/** The keys of the office's three areas (no new permission key — D-R226). */
export const DIPLOMA_KEYS = { diplomas: 'courses.manage', batches: 'classes.manage', students: 'enrollments.manage', price: 'fee_plans.manage' } as const

/** The office page opens to anyone holding one of the three keys; each tab acts only with its own. */
export function mayOpenDiplomas(hasPermission: (key: string) => boolean): boolean {
  return hasPermission(DIPLOMA_KEYS.diplomas) || hasPermission(DIPLOMA_KEYS.batches) || hasPermission(DIPLOMA_KEYS.students)
}

const KNOWN_CODES = new Set([
  'diploma_not_found',
  'batch_not_found',
  'diploma_enrollment_not_found',
  'course_not_found',
  'course_not_published',
  'courses_invalid',
  'course_in_use',
  'diploma_has_batches',
  'diploma_not_deletable',
  'diploma_without_courses',
  'diploma_not_published',
  'invalid_transition',
  'course_without_lessons',
  'teachers_invalid',
  'batch_not_enrollable',
  'batch_full',
  'already_enrolled',
  'payment_required',
  'rejection_reason_required',
  'request_has_payments',
  'fee_plan_not_found',
  'fee_plan_inactive',
  'batch_has_students',
  'nothing_to_update',
  'not_a_student',
  'not_a_teacher',
  'user_not_eligible',
  'permission_denied',
])

/** The i18n key under `diplomas.errors` for a failure. */
export function diplomaFailureKey(error: unknown): string {
  if (!(error instanceof ApiError)) return 'diplomas.errors.network'
  if (error.code && KNOWN_CODES.has(error.code)) return `diplomas.errors.${error.code}`
  if (error.status === 403) return 'diplomas.errors.permission_denied'
  return 'diplomas.errors.server'
}

/** True when what the page shows does not exist or is not the caller's to see. */
export function isDiplomaGone(error: unknown): boolean {
  return error instanceof ApiError && error.status === 404
}

export const DIPLOMA_STATUS_COLORS: Readonly<Record<DiplomaStatus, string>> = { draft: 'default', published: 'green', archived: 'orange' }
export const BATCH_STATUS_COLORS: Readonly<Record<BatchStatus, string>> = { planned: 'default', open: 'blue', running: 'green', completed: 'purple', cancelled: 'red' }
export const ENROLLMENT_STATUS_COLORS: Readonly<Record<DiplomaEnrollmentStatus, string>> = {
  pending: 'gold',
  active: 'blue',
  completed: 'green',
  withdrawn: 'default',
  cancelled: 'red',
}
export const COURSE_STATE_COLORS: Readonly<Record<CourseState, string>> = { passed: 'green', studying: 'blue', waiting: 'default', locked: 'default' }

/** The ordered course list after moving one course up (-1) or down (+1); unchanged at an edge. */
export function moveCourse(ids: readonly string[], index: number, step: -1 | 1): string[] {
  const target = index + step
  if (index < 0 || index >= ids.length || target < 0 || target >= ids.length) return [...ids]
  const next = [...ids]
  ;[next[index], next[target]] = [next[target]!, next[index]!]
  return next
}

/** Same ids in the same order. */
export function sameOrder(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((value, index) => value === b[index])
}

/** «2 of 3 courses» progress as a whole percent for a progress bar. */
export function progressPercent(passed: number, total: number): number {
  return total === 0 ? 0 : Math.round((passed / total) * 100)
}

/** The learner's path to study a course of the diploma: the learning workspace, once enrolled in its batch class. */
export function studyPath(courseId: string, classId: string | null): string | null {
  return classId ? `/learn/${encodeURIComponent(courseId)}` : null
}

/** «استكشف الدبلومات» — the diplomas' own catalog, apart from the courses' (ExploreDiplomasPage). */
export const EXPLORE_DIPLOMAS_PATH = '/catalog/diplomas'

/** «دبلوماتي» — the learner's diplomas, each with its own transcript (MyDiplomasPage). */
export const MY_DIPLOMAS_PATH = '/my-diplomas'

/** The diploma's page in the catalog (CatalogDiplomaPage). */
export function catalogDiplomaPath(diplomaId: string): string {
  return `/catalog/diplomas/${encodeURIComponent(diplomaId)}`
}

export function transcriptPath(diplomaEnrollmentId: string): string {
  return `/diploma-transcript/${encodeURIComponent(diplomaEnrollmentId)}`
}

/** The values of the diploma form (DiplomaFormModal). */
export interface DiplomaFormValues {
  name: string
  nameEn?: string
  description?: string
  coverImageUrl?: string
  sequential: boolean
  feePlanId?: string | null
}

/** The smallest change between the stored diploma and the form; null when nothing differs. */
export function planDiplomaPatch(diploma: DiplomaDetail, values: DiplomaFormValues, pricing: boolean): Partial<DiplomaInput> | null {
  const patch: Partial<DiplomaInput> = {}
  const name = { ar: values.name.trim(), ...(values.nameEn?.trim() ? { en: values.nameEn.trim() } : {}) }
  if (name.ar !== diploma.name.ar || (name.en ?? '') !== (diploma.name.en ?? '')) patch.name = name
  const description = values.description?.trim() ?? ''
  if (description !== (diploma.description?.ar ?? '')) patch.description = description ? { ar: description } : null
  const cover = values.coverImageUrl?.trim() ?? ''
  if (cover !== (diploma.coverImageUrl ?? '')) patch.coverImageUrl = cover || null
  if (values.sequential !== diploma.sequential) patch.sequential = values.sequential
  if (pricing && (values.feePlanId ?? null) !== (diploma.feePlan?.id ?? null)) patch.enrollmentFeePlanId = values.feePlanId ?? null
  return Object.keys(patch).length > 0 ? patch : null
}

/** What a diploma's photo is read from: its own cover, then its courses' (in their order). */
export interface DiplomaPhotoSource {
  coverImageUrl: string | null
  courses: ReadonlyArray<{ coverImageUrl: string | null }>
}

/**
 * A diploma's background photo: its own cover, else the first photo among its courses — a diploma is a series of
 * those courses — else null (the plate). Only an address the page may load (`coverSrc()`).
 */
export function diplomaPhotoOf(diploma: DiplomaPhotoSource): string | null {
  const own = coverSrc(diploma.coverImageUrl)
  if (own) return own
  for (const course of diploma.courses) {
    const photo = coverSrc(course.coverImageUrl)
    if (photo) return photo
  }
  return null
}
