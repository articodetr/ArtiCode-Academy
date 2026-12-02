// Pure rules of the school screens (MOD-21): the addresses, the messages of a refused request, the smallest bodies of
// the forms, and what the section page derives from the server's answer. Unit-tested in school.view.test.ts.
import { ApiError } from '../api/client'
import type { SchoolSectionDetail, SectionSubject, UpdateGradeInput } from '../api/school'
import type { LocalizedLabel } from '../api/users'
import { displayNameOf } from '../users/users.format'

export const SCHOOL_PAGE_PATH = '/school'
export const TEACHING_PAGE_PATH = '/my-subjects'
export const MY_SCHOOL_PAGE_PATH = '/my-school'

export const gradePagePath = (gradeId: string) => `${SCHOOL_PAGE_PATH}/grades/${encodeURIComponent(gradeId)}`
export const sectionPagePath = (sectionId: string, tab?: SectionTab) =>
  `${SCHOOL_PAGE_PATH}/sections/${encodeURIComponent(sectionId)}${tab && tab !== 'overview' ? `?${TAB_PARAM}=${tab}` : ''}`
/** A subject of a section as the office opens it, and as its teacher does. */
export const subjectPagePath = (sectionSubjectId: string) => `${SCHOOL_PAGE_PATH}/subjects/${encodeURIComponent(sectionSubjectId)}`
export const teachingSubjectPath = (sectionSubjectId: string) => `${TEACHING_PAGE_PATH}/${encodeURIComponent(sectionSubjectId)}`
/** A subject of the student's own section. */
export const mySchoolSubjectPath = (sectionSubjectId: string) => `${MY_SCHOOL_PAGE_PATH}/${encodeURIComponent(sectionSubjectId)}`

/** The query parameter that remembers the open tab. */
export const TAB_PARAM = 'tab'

export const SECTION_TABS = ['overview', 'students', 'subjects', 'teachers', 'results'] as const
export type SectionTab = (typeof SECTION_TABS)[number]

/** The value of `?tab=` when it is one of `tabs`, else the first one. */
export function tabOf<T extends string>(param: string | null, tabs: readonly T[]): T {
  return tabs.find((tab) => tab === param) ?? tabs[0]!
}

/** Codes of backend/src/school/school.errors.ts (and the class/people codes it reuses) with a message of their own. */
const KNOWN_CODES: ReadonlySet<string> = new Set([
  'grade_not_found',
  'section_not_found',
  'section_subject_not_found',
  'subject_not_found',
  'subject_inactive',
  'grade_name_taken',
  'section_name_taken',
  'unit_not_active',
  'grade_in_use',
  'section_in_use',
  'section_subject_in_use',
  'subject_already_linked',
  'grade_without_sections',
  'student_in_other_section',
  'student_not_in_section',
  'transfer_same_section',
  'nothing_to_update',
  'not_a_teacher',
  'not_a_student',
  'user_not_eligible',
  'user_not_found',
  'permission_denied',
  'rate_limited',
])

/** The i18n key of a failed request's message. */
export function schoolFailureKey(error: unknown): string {
  if (!(error instanceof ApiError)) return 'school.errors.network'
  return error.code !== null && KNOWN_CODES.has(error.code) ? `school.errors.${error.code}` : 'school.errors.unknown'
}

/** True when the server answers that what the page shows does not exist (or is not the caller's to see). */
export function isGone(error: unknown): boolean {
  return error instanceof ApiError && (error.status === 404 || error.status === 400)
}

/** True for a name another grade or section already has: the message belongs under the name field. */
export function isNameTaken(error: unknown): boolean {
  return error instanceof ApiError && (error.code === 'grade_name_taken' || error.code === 'section_name_taken')
}

export interface GradeFormValues {
  name: string
  description?: string
  isActive: boolean
}

/** The Arabic name a form edits, with the other languages the stored name already has. */
export function renamed(current: LocalizedLabel, name: string): LocalizedLabel {
  return { ...current, ar: name.trim() }
}

/** The smallest PATCH of a grade, or null when nothing changed. */
export function planGradePatch(current: { name: LocalizedLabel; description: LocalizedLabel | null; isActive: boolean }, values: GradeFormValues): UpdateGradeInput | null {
  const patch: UpdateGradeInput = {}
  if (values.name.trim() !== current.name.ar) patch.name = renamed(current.name, values.name)
  const description = values.description?.trim() ?? ''
  if (description !== (current.description?.ar ?? '')) patch.description = description === '' ? null : renamed(current.description ?? { ar: '' }, description)
  if (values.isActive !== current.isActive) patch.isActive = values.isActive
  return Object.keys(patch).length > 0 ? patch : null
}

/** The smallest PATCH of a section, or null when nothing changed. */
export function planSectionPatch(current: { name: LocalizedLabel; isActive: boolean }, values: { name: string; isActive: boolean }): { name?: LocalizedLabel; isActive?: boolean } | null {
  const patch: { name?: LocalizedLabel; isActive?: boolean } = {}
  if (values.name.trim() !== current.name.ar) patch.name = renamed(current.name, values.name)
  if (values.isActive !== current.isActive) patch.isActive = values.isActive
  return Object.keys(patch).length > 0 ? patch : null
}

export interface TeacherOfSection {
  userId: string
  name: string
  subjects: SectionSubject[]
}

/** The teachers of a section, each once with the active subjects they teach in it, in the order of its subjects. */
export function teachersOf(section: Pick<SchoolSectionDetail, 'subjects'>): TeacherOfSection[] {
  const teachers = new Map<string, TeacherOfSection>()
  for (const subject of section.subjects) {
    if (!subject.isActive || !subject.teacher) continue
    const entry = teachers.get(subject.teacher.userId)
    if (entry) entry.subjects.push(subject)
    else teachers.set(subject.teacher.userId, { userId: subject.teacher.userId, name: displayNameOf(subject.teacher), subjects: [subject] })
  }
  return [...teachers.values()]
}

/** The active subjects of a section that have no teacher yet. */
export function withoutTeacher(section: Pick<SchoolSectionDetail, 'subjects'>): SectionSubject[] {
  return section.subjects.filter((subject) => subject.isActive && subject.teacher === null)
}

export interface TeachingGroup {
  sectionId: string
  section: SectionSubject['section']
  subjects: SectionSubject[]
}

/** A teacher's subjects by section, in the server's order (grade, section, subject). */
export function groupBySection(subjects: readonly SectionSubject[]): TeachingGroup[] {
  const groups: TeachingGroup[] = []
  for (const subject of subjects) {
    const last = groups.at(-1)
    if (last && last.sectionId === subject.section.id) last.subjects.push(subject)
    else groups.push({ sectionId: subject.section.id, section: subject.section, subjects: [subject] })
  }
  return groups
}

/** The code the server gives the class of a school subject (mirrors `schoolCode()` of backend/src/school/school.policy.ts). */
export function isSchoolClassCode(code: string): boolean {
  return /^SCH-[A-HJ-NP-Z2-9]{10}$/.test(code)
}

/** 17, 17.5 — never 17.00: a mark as people write it. */
export function markText(value: number): string {
  return String(Math.round(value * 100) / 100)
}
