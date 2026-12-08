// The school (MOD-21): grades → sections → subjects, with a teacher per subject of a section and its students.
// Types mirror backend/src/school/school.dto.ts. The office's routes need `classes.manage` (and
// `classes.teachers.assign` for a teacher, `enrollments.manage` for the students, `grades.read_all` for the
// results); «مدرستي» and «موادي الدراسية» are by ownership. Each subject of a section is taught through a hidden
// course (its lessons — API-226..228) and class (its students, exams and grades), whose ids every answer carries.
import { apiRequest } from './client'
import type { ClassStatus } from './classes'
import type { EnrollmentStudent } from './enrollments'
import type { LocalizedLabel } from './users'

export const SCHOOL_PATH = '/api/school'
export const MY_SCHOOL_API_PATH = '/api/me/school'

/** Students placed or transferred in one request (the server's limit). */
export const SCHOOL_STUDENTS_BATCH_MAX = 200
/** A name or a description in one language (LocalizedTextDto). */
export const SCHOOL_TEXT_MAX = 200

/** Which classes a list returns: both (default), the courses' alone or the school's alone. */
export type SchoolScope = 'include' | 'exclude' | 'only'

export interface SchoolOverview {
  grades: number
  activeGrades: number
  sections: number
  activeSections: number
  students: number
  teachers: number
  subjects: number
  /** UX-07 (D-R216): what the setup wizard still lacks — over the active structure only. */
  setup: SchoolSetup
}

/** One unfinished step: how many units lack it, and the first of them in school order. */
export interface SchoolSetupGap<T> {
  count: number
  first: T | null
}

export interface SchoolSetup {
  gradesWithoutSections: SchoolSetupGap<SchoolGradeRef>
  sectionsWithoutSubjects: SchoolSetupGap<SchoolSectionRef>
  /** `count` = subject links without a teacher; `first` = the section of the first of them. */
  subjectsWithoutTeacher: SchoolSetupGap<SchoolSectionRef>
  sectionsWithoutStudents: SchoolSetupGap<SchoolSectionRef>
  sectionSubjects: number
}

export interface SchoolGradeRef {
  id: string
  name: LocalizedLabel
  isActive: boolean
}

export interface SchoolSectionRef {
  id: string
  name: LocalizedLabel
  isActive: boolean
  grade: SchoolGradeRef
}

export interface SchoolSubjectRef {
  id: string
  code: string
  name: LocalizedLabel
  description: LocalizedLabel | null
}

export interface SchoolGrade extends SchoolGradeRef {
  description: LocalizedLabel | null
  /** TSK-097: the fee plan a promotion into this grade invoices; null = free. */
  feePlanId: string | null
  sortOrder: number
  counts: { sections: number; students: number; subjects: number }
  createdAt: string
  updatedAt: string
}

export interface SchoolSection extends SchoolSectionRef {
  counts: { students: number; subjects: number; teachers: number }
  createdAt: string
  updatedAt: string
}

export interface SchoolGradeDetail extends SchoolGrade {
  sections: SchoolSection[]
  /** The distinct subjects active in its sections. */
  subjects: SchoolSubjectRef[]
}

/** One subject taught in one section. */
export interface SectionSubject {
  id: string
  subject: SchoolSubjectRef
  section: SchoolSectionRef
  isActive: boolean
  /** It, its section and its grade are all active. */
  isTaught: boolean
  teacher: { userId: string; fullName: string; displayName: string | null } | null
  courseId: string
  classId: string
  classStatus: ClassStatus
  stats: { students: number; lessons: number; lessonsPublished: number; exams: number }
  createdAt: string
}

export interface SectionMember {
  joinedAt: string
  student: EnrollmentStudent
}

export interface SchoolSectionDetail extends SchoolSection {
  /** The active subjects first. */
  subjects: SectionSubject[]
  /** The current students, by name. */
  students: SectionMember[]
}

/** A student and the section they are in now, for placing them. */
export interface SchoolStudent {
  student: EnrollmentStudent
  section: SchoolSectionRef | null
  joinedAt: string | null
  /** TSK-097: promoted into `section` and waiting for the office to activate them. */
  waiting: boolean
}

export interface SectionResultCell {
  sectionSubjectId: string
  /** Exams that count: scored or absent (0); an excused one is left out. */
  exams: number
  score: number
  maxScore: number
  percent: number | null
  final: { percent: number; label: LocalizedLabel; letter: string | null; isPass: boolean } | null
}

export interface SectionResults {
  subjects: { id: string; subject: SchoolSubjectRef; isActive: boolean }[]
  /** `isMember: false` = left the section and keeps results in it. `results` follows `subjects`. */
  students: { student: EnrollmentStudent; isMember: boolean; results: SectionResultCell[] }[]
}

export interface MySchoolSubject {
  id: string
  subject: SchoolSubjectRef
  teacher: { fullName: string; displayName: string | null } | null
  courseId: string
  classId: string
  lessonsPublished: number
  exams: number
  progress: { percent: number | null; completed: number; required: number }
}

/** Whose school the caller may read (API-341): themselves, or a linked child while they hold the `guardian` role. */
export interface MySchoolStudent {
  id: string
  fullName: string
  displayName: string | null
  relation: 'self' | 'child'
}

export interface MySchool {
  /** Everyone whose «مدرستي» the caller may read: self first, then the children by name. */
  students: MySchoolStudent[]
  /** The student this answer is about; null when there is none. */
  student: MySchoolStudent | null
  section: {
    id: string
    name: LocalizedLabel
    gradeName: LocalizedLabel
    isActive: boolean
    joinedAt: string
    /** TSK-097: `waiting` = promoted, not activated yet — no subjects until the office activates them. */
    status: 'active' | 'waiting'
    /** What the promotion asks to pay; null = nothing to pay (or not waiting). */
    payment: MySchoolPayment | null
  } | null
  subjects: MySchoolSubject[]
}

export type YearPaymentState = 'unpaid' | 'partial' | 'paid' | 'not_required'

export interface MySchoolPayment {
  number: string | null
  paymentState: YearPaymentState
  total: string
  paid: string
  balance: string
  currency: string
}

export interface CreateGradeInput {
  name: LocalizedLabel
  description?: LocalizedLabel
  isActive?: boolean
}

export interface UpdateGradeInput {
  name?: LocalizedLabel
  description?: LocalizedLabel | null
  isActive?: boolean
  /** TSK-097: needs `fee_plans.manage`; null = free. */
  feePlanId?: string | null
}

export interface CreateSectionInput {
  gradeId: string
  name: LocalizedLabel
  subjectIds?: string[]
}

export interface UpdateSectionInput {
  name?: LocalizedLabel
  isActive?: boolean
}

export interface AddSubjectInput {
  subjectId: string
  teacherUserId?: string
}

export interface ListSchoolStudentsParams {
  q?: string
  gradeId?: string
  sectionId?: string
  placement?: 'placed' | 'unplaced'
  limit?: number
  cursor?: string
}

const gradePath = (id: string) => `${SCHOOL_PATH}/grades/${encodeURIComponent(id)}`
const sectionPath = (id: string) => `${SCHOOL_PATH}/sections/${encodeURIComponent(id)}`
const linkPath = (id: string) => `${SCHOOL_PATH}/section-subjects/${encodeURIComponent(id)}`

// --- The overview and the grades ----------------------------------------------

export function getSchoolOverview(signal?: AbortSignal): Promise<SchoolOverview> {
  return apiRequest<SchoolOverview>(`${SCHOOL_PATH}/overview`, { signal })
}

export function listGrades(signal?: AbortSignal): Promise<{ items: SchoolGrade[] }> {
  return apiRequest<{ items: SchoolGrade[] }>(`${SCHOOL_PATH}/grades`, { signal })
}

export function getGrade(id: string, signal?: AbortSignal): Promise<SchoolGradeDetail> {
  return apiRequest<SchoolGradeDetail>(gradePath(id), { signal })
}

export function createGrade(input: CreateGradeInput): Promise<SchoolGrade> {
  return apiRequest<SchoolGrade>(`${SCHOOL_PATH}/grades`, { method: 'POST', body: input })
}

export function updateGrade(id: string, input: UpdateGradeInput): Promise<SchoolGrade> {
  return apiRequest<SchoolGrade>(gradePath(id), { method: 'PATCH', body: input })
}

/** Swaps the grade with its neighbour; answers the whole list. */
export function moveGrade(id: string, direction: 'up' | 'down'): Promise<{ items: SchoolGrade[] }> {
  return apiRequest<{ items: SchoolGrade[] }>(`${gradePath(id)}/move`, { method: 'POST', body: { direction } })
}

/** Refused with `409 grade_in_use` while the grade has a section. */
export function deleteGrade(id: string): Promise<void> {
  return apiRequest<void>(gradePath(id), { method: 'DELETE' })
}

/** Adds the subject to every active section of the grade that does not have it. */
export function addSubjectToGrade(id: string, input: AddSubjectInput): Promise<{ grade: SchoolGradeDetail; added: number; skipped: number }> {
  return apiRequest<{ grade: SchoolGradeDetail; added: number; skipped: number }>(`${gradePath(id)}/subjects`, { method: 'POST', body: input })
}

// --- The sections ----------------------------------------------------------------

export function getSection(id: string, signal?: AbortSignal): Promise<SchoolSectionDetail> {
  return apiRequest<SchoolSectionDetail>(sectionPath(id), { signal })
}

export function createSection(input: CreateSectionInput): Promise<SchoolSectionDetail> {
  return apiRequest<SchoolSectionDetail>(`${SCHOOL_PATH}/sections`, { method: 'POST', body: input })
}

export function updateSection(id: string, input: UpdateSectionInput): Promise<SchoolSectionDetail> {
  return apiRequest<SchoolSectionDetail>(sectionPath(id), { method: 'PATCH', body: input })
}

/** Refused with `409 section_in_use` once the section had a student or has a subject. */
export function deleteSection(id: string): Promise<void> {
  return apiRequest<void>(sectionPath(id), { method: 'DELETE' })
}

export function addSubjectToSection(id: string, input: AddSubjectInput): Promise<SectionSubject> {
  return apiRequest<SectionSubject>(`${sectionPath(id)}/subjects`, { method: 'POST', body: input })
}

export function placeStudents(id: string, studentIds: string[]): Promise<SchoolSectionDetail> {
  return apiRequest<SchoolSectionDetail>(`${sectionPath(id)}/students`, { method: 'POST', body: { studentIds } })
}

export function transferStudents(id: string, studentIds: string[], toSectionId: string): Promise<{ from: SchoolSectionDetail; to: SchoolSectionDetail }> {
  return apiRequest<{ from: SchoolSectionDetail; to: SchoolSectionDetail }>(`${sectionPath(id)}/students/transfer`, { method: 'POST', body: { studentIds, toSectionId } })
}

export function removeStudent(id: string, studentId: string): Promise<SchoolSectionDetail> {
  return apiRequest<SchoolSectionDetail>(`${sectionPath(id)}/students/${encodeURIComponent(studentId)}`, { method: 'DELETE' })
}

export function getSectionResults(id: string, signal?: AbortSignal): Promise<SectionResults> {
  return apiRequest<SectionResults>(`${sectionPath(id)}/results`, { signal })
}

export function schoolStudentsPath(params: ListSchoolStudentsParams = {}): string {
  const query = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) if (value !== undefined && value !== '') query.set(key, String(value))
  const text = query.toString()
  return text ? `${SCHOOL_PATH}/students?${text}` : `${SCHOOL_PATH}/students`
}

export function listSchoolStudents(params: ListSchoolStudentsParams = {}, signal?: AbortSignal): Promise<{ items: SchoolStudent[]; nextCursor: string | null }> {
  return apiRequest<{ items: SchoolStudent[]; nextCursor: string | null }>(schoolStudentsPath(params), { signal })
}

// --- One subject of a section --------------------------------------------------------

/** For the office, and for its teacher while it is taught; anyone else gets 404. */
export function getSectionSubject(id: string, signal?: AbortSignal): Promise<SectionSubject> {
  return apiRequest<SectionSubject>(linkPath(id), { signal })
}

export function setSectionSubjectActive(id: string, isActive: boolean): Promise<SectionSubject> {
  return apiRequest<SectionSubject>(linkPath(id), { method: 'PATCH', body: { isActive } })
}

export function setSectionSubjectTeacher(id: string, teacherUserId: string | null): Promise<SectionSubject> {
  return apiRequest<SectionSubject>(`${linkPath(id)}/teacher`, { method: 'PUT', body: { teacherUserId } })
}

/** Refused with `409 section_subject_in_use` while it holds a lesson, an exam, a grade or progress. */
export function removeSectionSubject(id: string): Promise<void> {
  return apiRequest<void>(linkPath(id), { method: 'DELETE' })
}

// --- «مدرستي» and «موادي الدراسية» -----------------------------------------------------

/** «مدرستي» of the caller, or of `studentId` (one of `students` — a guardian's child). */
export function getMySchool(signal?: AbortSignal, studentId?: string): Promise<MySchool> {
  const path = studentId ? `${MY_SCHOOL_API_PATH}?${new URLSearchParams({ studentId }).toString()}` : MY_SCHOOL_API_PATH
  return apiRequest<MySchool>(path, { signal })
}

export function listMyTeaching(signal?: AbortSignal): Promise<{ items: SectionSubject[] }> {
  return apiRequest<{ items: SectionSubject[] }>(`${MY_SCHOOL_API_PATH}/teaching`, { signal })
}

// --- TSK-097: the school year (API-378..API-383) -------------------------------------------

/** One subject's line of a year: its final grade, or nulls when none was fixed. */
export interface YearRecordSubject {
  sectionSubjectId: string
  subject: { code: string; name: LocalizedLabel }
  percent: number | null
  label: LocalizedLabel | null
  letter: string | null
  isPass: boolean | null
}

export interface FeePlanRef {
  id: string
  name: LocalizedLabel
  /** Two decimals, as text. */
  total: string
  currency: string
  isActive: boolean
}

export type YearBlocker = 'section_without_subjects' | 'next_section_missing'

export interface YearPreview {
  section: SchoolSectionRef
  /** null = the last grade: the chosen students are marked «completed» and stay. */
  nextGrade: SchoolGradeRef | null
  nextSection: SchoolSectionRef | null
  feePlan: FeePlanRef | null
  blocker: YearBlocker | null
  suggestedName: string
  closedYears: string[]
  subjects: { id: string; subject: SchoolSubjectRef; taught: boolean; finalized: number }[]
  students: { student: EnrollmentStudent; passed: boolean; average: number | null; subjects: YearRecordSubject[]; failing: YearRecordSubject[] }[]
}

export interface YearCloseResult {
  closingId: string
  promoted: number
  repeated: number
  completed: number
  invoices: number
  classes: number
}

export interface WaitingInvoice {
  id: string
  number: string | null
  status: 'draft' | 'issued' | 'cancelled'
  paymentState: YearPaymentState
  total: string
  paid: string
  balance: string
  currency: string
}

export interface WaitingMember {
  membershipId: string
  student: EnrollmentStudent
  section: SchoolSectionRef
  since: string
  /** null = free. */
  invoice: WaitingInvoice | null
  /** The server would activate them now. */
  activatable: boolean
}

export type YearResult = 'promoted' | 'repeated' | 'completed'

export interface TranscriptYear {
  id: string
  name: string
  closedAt: string
  gradeName: LocalizedLabel
  sectionName: LocalizedLabel
  result: YearResult
  average: number | null
  subjects: YearRecordSubject[]
}

export interface Transcript {
  student: { id: string; fullName: string; displayName: string | null }
  current: { section: SchoolSectionRef; status: 'active' | 'waiting'; average: number | null; subjects: YearRecordSubject[] } | null
  /** Newest first. */
  years: TranscriptYear[]
}

export function getYearPreview(sectionId: string, signal?: AbortSignal): Promise<YearPreview> {
  return apiRequest<YearPreview>(`${sectionPath(sectionId)}/year`, { signal })
}

export function closeYear(sectionId: string, input: { name: string; promote: string[] }): Promise<YearCloseResult> {
  return apiRequest<YearCloseResult>(`${sectionPath(sectionId)}/year/close`, { method: 'POST', body: input })
}

export function promoteStudents(sectionId: string, studentIds: string[]): Promise<{ promoted: number; invoices: number; toSection: SchoolSectionRef }> {
  return apiRequest<{ promoted: number; invoices: number; toSection: SchoolSectionRef }>(`${sectionPath(sectionId)}/promote`, { method: 'POST', body: { studentIds } })
}

export function listWaiting(sectionId?: string, signal?: AbortSignal): Promise<{ items: WaitingMember[] }> {
  const path = sectionId ? `${SCHOOL_PATH}/waiting?${new URLSearchParams({ sectionId }).toString()}` : `${SCHOOL_PATH}/waiting`
  return apiRequest<{ items: WaitingMember[] }>(path, { signal })
}

/** Refused with `409 payment_required` while the promotion's invoice has a balance. */
export function activateMembership(membershipId: string): Promise<WaitingMember> {
  return apiRequest<WaitingMember>(`${SCHOOL_PATH}/memberships/${encodeURIComponent(membershipId)}/activate`, { method: 'POST' })
}

/** The student, a linked guardian, the office and their current teachers; anyone else gets 404. */
export function getTranscript(studentId: string, signal?: AbortSignal): Promise<Transcript> {
  return apiRequest<Transcript>(`${SCHOOL_PATH}/students/${encodeURIComponent(studentId)}/transcript`, { signal })
}
