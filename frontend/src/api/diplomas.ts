// Diplomas (TSK-098 — roadmap §4x, API-384..API-404): a path of several published courses taught in batches, each
// batch with one hidden class per course. Types mirror backend/src/diplomas/diplomas.dto.ts. The office works with
// `courses.manage` (diplomas), `classes.manage` (batches) and `enrollments.manage` (students); the catalog reads with
// `courses.read`; «My diplomas» and the transcript go by ownership.
import { apiRequest } from './client'
import type { EnrollmentStudent } from './enrollments'
import type { FeePlanRef, WaitingInvoice } from './school'
import type { LocalizedLabel } from './users'

export const DIPLOMAS_PATH = '/api/diplomas'
export const DIPLOMA_BATCHES_PATH = '/api/diploma-batches'
export const DIPLOMA_ENROLLMENTS_PATH = '/api/diploma-enrollments'
export const DIPLOMA_CATALOG_PATH = '/api/catalog/diplomas'
export const MY_DIPLOMAS_PATH = '/api/me/diplomas'

export const DIPLOMA_COURSES_MAX = 30
export const BATCH_NAME_MAX = 120
export const BATCH_CAPACITY_MAX = 10000
export const DIPLOMA_REASON_MAX = 500

export type DiplomaStatus = 'draft' | 'published' | 'archived'
export type DiplomaAction = 'publish' | 'unpublish' | 'archive' | 'restore'
export type BatchStatus = 'planned' | 'open' | 'running' | 'completed' | 'cancelled'
export type BatchAction = 'open' | 'start' | 'complete' | 'cancel'
export type DiplomaEnrollmentStatus = 'pending' | 'active' | 'completed' | 'withdrawn' | 'cancelled'
export type DiplomaEnrollmentAction = 'approve' | 'reject' | 'withdraw'
export type CourseState = 'passed' | 'studying' | 'waiting' | 'locked'

export interface DiplomaCourse {
  id: string
  code: string
  name: LocalizedLabel
  coverImageUrl: string | null
  position: number
  /** Published lessons. */
  lessonCount: number
  /** The course's own description (the catalog's diploma page shows it). */
  description: LocalizedLabel | null
  durationHours: number | null
}

export interface DiplomaTeacherRef {
  id: string
  fullName: string
  displayName: string | null
}

export interface BatchClass {
  courseId: string
  classId: string
  classCode: string
  teacher: DiplomaTeacherRef | null
  students: number
}

export interface BatchRef {
  id: string
  code: string
  name: string
  /** YYYY-MM-DD */
  startsOn: string
  status: BatchStatus
}

export interface Batch extends BatchRef {
  diplomaId: string
  capacity: number | null
  allowedActions: BatchAction[]
  pending: number
  enrolled: number
  classes: BatchClass[]
}

export interface Diploma {
  id: string
  code: string
  name: LocalizedLabel
  description: LocalizedLabel | null
  coverImageUrl: string | null
  sequential: boolean
  status: DiplomaStatus
  allowedActions: DiplomaAction[]
  feePlan: FeePlanRef | null
  courses: DiplomaCourse[]
  batchCount: number
  updatedAt: string
}

export interface DiplomaDetail extends Diploma {
  batches: Batch[]
}

export interface DiplomaRef {
  id: string
  code: string
  name: LocalizedLabel
}

export interface DiplomaEnrollment {
  id: string
  diploma: DiplomaRef
  batch: BatchRef
  student: EnrollmentStudent
  status: DiplomaEnrollmentStatus
  requestedAt: string
  activatedAt: string | null
  completedAt: string | null
  withdrawnAt: string | null
  rejectedAt: string | null
  rejectionReason: string | null
  invoice: WaitingInvoice | null
  /** The server would approve it now. */
  approvable: boolean
}

export interface DiplomaCourseProgress {
  courseId: string
  code: string
  name: LocalizedLabel
  coverImageUrl: string | null
  position: number
  state: CourseState
  /** The batch class the student studies it in; null while not enrolled in it. */
  classId: string | null
  percent: number | null
  label: LocalizedLabel | null
  letter: string | null
  /** Passed earlier in another class of the same course. */
  priorCredit: boolean
  teacher: DiplomaTeacherRef | null
}

export interface DiplomaCertificateRef {
  id: string
  serial: string
  status: string
  issuedAt: string
}

export interface DiplomaStanding {
  id: string
  diploma: DiplomaRef
  coverImageUrl: string | null
  sequential: boolean
  batch: BatchRef
  student: EnrollmentStudent
  status: DiplomaEnrollmentStatus
  courses: DiplomaCourseProgress[]
  passed: number
  average: number | null
  label: LocalizedLabel | null
  letter: string | null
  invoice: WaitingInvoice | null
  certificate: DiplomaCertificateRef | null
  requestedAt: string
  completedAt: string | null
}

export interface DiplomaTranscript extends DiplomaStanding {
  academy: LocalizedLabel
}

export interface MyDiplomaStudent {
  id: string
  fullName: string
  displayName: string | null
  relation: 'self' | 'child'
}

export interface MyDiplomas {
  students: MyDiplomaStudent[]
  studentId: string | null
  items: DiplomaStanding[]
}

export interface CatalogBatch extends BatchRef {
  seatsLeft: number | null
}

export interface CatalogDiploma {
  id: string
  code: string
  name: LocalizedLabel
  description: LocalizedLabel | null
  coverImageUrl: string | null
  sequential: boolean
  feePlan: FeePlanRef | null
  courses: DiplomaCourse[]
  batches: CatalogBatch[]
  myEnrollmentId: string | null
}

export interface DiplomaInput {
  name: LocalizedLabel
  description?: LocalizedLabel | null
  coverImageUrl?: string | null
  sequential?: boolean
  enrollmentFeePlanId?: string | null
}

export interface BatchTeacherInput {
  courseId: string
  teacherUserId: string | null
}

export interface BatchInput {
  name: string
  startsOn: string
  capacity?: number | null
  teachers?: BatchTeacherInput[]
}

const diplomaPath = (id: string) => `${DIPLOMAS_PATH}/${encodeURIComponent(id)}`
const batchPath = (id: string) => `${DIPLOMA_BATCHES_PATH}/${encodeURIComponent(id)}`
const enrollmentPath = (id: string) => `${DIPLOMA_ENROLLMENTS_PATH}/${encodeURIComponent(id)}`

// --- the office ---------------------------------------------------------------

export function listDiplomas(signal?: AbortSignal): Promise<{ items: Diploma[] }> {
  return apiRequest<{ items: Diploma[] }>(DIPLOMAS_PATH, { signal })
}

export function getDiploma(id: string, signal?: AbortSignal): Promise<DiplomaDetail> {
  return apiRequest<DiplomaDetail>(diplomaPath(id), { signal })
}

/** `enrollmentFeePlanId` is set afterwards through updateDiploma (it needs `fee_plans.manage` too). */
export function createDiploma(input: Omit<DiplomaInput, 'enrollmentFeePlanId'>): Promise<DiplomaDetail> {
  return apiRequest<DiplomaDetail>(DIPLOMAS_PATH, { method: 'POST', body: input })
}

export function updateDiploma(id: string, input: Partial<DiplomaInput>): Promise<DiplomaDetail> {
  return apiRequest<DiplomaDetail>(diplomaPath(id), { method: 'PATCH', body: input })
}

export function replaceDiplomaCourses(id: string, courseIds: string[]): Promise<DiplomaDetail> {
  return apiRequest<DiplomaDetail>(`${diplomaPath(id)}/courses`, { method: 'PUT', body: { courseIds } })
}

export function changeDiplomaStatus(id: string, action: DiplomaAction): Promise<DiplomaDetail> {
  return apiRequest<DiplomaDetail>(`${diplomaPath(id)}/status`, { method: 'POST', body: { action } })
}

export function deleteDiploma(id: string): Promise<void> {
  return apiRequest<void>(diplomaPath(id), { method: 'DELETE' })
}

export function createBatch(diplomaId: string, input: BatchInput): Promise<Batch> {
  return apiRequest<Batch>(`${diplomaPath(diplomaId)}/batches`, { method: 'POST', body: input })
}

export function updateBatch(id: string, input: Partial<BatchInput>): Promise<Batch> {
  return apiRequest<Batch>(batchPath(id), { method: 'PATCH', body: input })
}

export function changeBatchStatus(id: string, action: BatchAction): Promise<Batch> {
  return apiRequest<Batch>(`${batchPath(id)}/status`, { method: 'POST', body: { action } })
}

export function replaceBatchTeachers(id: string, teachers: BatchTeacherInput[]): Promise<Batch> {
  return apiRequest<Batch>(`${batchPath(id)}/teachers`, { method: 'PUT', body: { teachers } })
}

export function addDiplomaStudent(batchId: string, studentId: string): Promise<DiplomaEnrollment> {
  return apiRequest<DiplomaEnrollment>(`${batchPath(batchId)}/students`, { method: 'POST', body: { studentId } })
}

export interface DiplomaEnrollmentFilters {
  diplomaId?: string
  batchId?: string
  status?: DiplomaEnrollmentStatus | 'all'
}

export function listDiplomaEnrollments(filters: DiplomaEnrollmentFilters, signal?: AbortSignal): Promise<{ items: DiplomaEnrollment[] }> {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(filters)) if (value) params.set(key, value)
  const query = params.toString()
  return apiRequest<{ items: DiplomaEnrollment[] }>(query ? `${DIPLOMA_ENROLLMENTS_PATH}?${query}` : DIPLOMA_ENROLLMENTS_PATH, { signal })
}

/** approve is refused with `409 payment_required` while the invoice has a balance; reject needs a reason. */
export function actOnDiplomaEnrollment(id: string, action: DiplomaEnrollmentAction, reason?: string): Promise<DiplomaEnrollment> {
  return apiRequest<DiplomaEnrollment>(`${enrollmentPath(id)}/status`, { method: 'POST', body: reason ? { action, reason } : { action } })
}

/** The student, a linked guardian, the office and the batch's teachers; anyone else gets 404. */
export function getDiplomaTranscript(id: string, signal?: AbortSignal): Promise<DiplomaTranscript> {
  return apiRequest<DiplomaTranscript>(`${enrollmentPath(id)}/transcript`, { signal })
}

// --- the learner --------------------------------------------------------------

export function listCatalogDiplomas(signal?: AbortSignal): Promise<{ items: CatalogDiploma[] }> {
  return apiRequest<{ items: CatalogDiploma[] }>(DIPLOMA_CATALOG_PATH, { signal })
}

/** API-400 — one published diploma of the catalog (`courses.read`). */
export function getCatalogDiploma(id: string, signal?: AbortSignal): Promise<CatalogDiploma> {
  return apiRequest<CatalogDiploma>(`${DIPLOMA_CATALOG_PATH}/${encodeURIComponent(id)}`, { signal })
}

export function joinDiplomaBatch(batchId: string): Promise<DiplomaEnrollment> {
  return apiRequest<DiplomaEnrollment>(`/api/catalog/diploma-batches/${encodeURIComponent(batchId)}/enroll`, { method: 'POST' })
}

export function getMyDiplomas(signal?: AbortSignal, studentId?: string): Promise<MyDiplomas> {
  const path = studentId ? `${MY_DIPLOMAS_PATH}?${new URLSearchParams({ studentId }).toString()}` : MY_DIPLOMAS_PATH
  return apiRequest<MyDiplomas>(path, { signal })
}

export function cancelMyDiplomaRequest(id: string): Promise<DiplomaEnrollment> {
  return apiRequest<DiplomaEnrollment>(`/api/me/diploma-enrollments/${encodeURIComponent(id)}/cancel`, { method: 'POST' })
}
