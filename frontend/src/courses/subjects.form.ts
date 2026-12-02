// Subject form ↔ API bodies (PORTAL-04, simplified in MOD-21): a name, an optional description and a state — the server
// generates the code. The create body carries only what was filled in, the PATCH body only what changed (a localized
// text travels whole and keeps the languages the form does not show), nothing changed → null. Also the choices of the
// course form's subject picker.
import type { CourseSubject } from '../api/courses'
import type { CreateSubjectInput, Subject, UpdateSubjectInput } from '../api/subjects'

export interface SubjectFormValues {
  name: string
  description?: string
  isActive: boolean
}

export const EMPTY_SUBJECT_FORM: SubjectFormValues = { name: '', description: '', isActive: true }

export function subjectFormValuesOf(subject: Subject): SubjectFormValues {
  return { name: subject.name.ar, description: subject.description?.ar ?? '', isActive: subject.isActive }
}

export function buildCreateSubjectInput(values: SubjectFormValues): CreateSubjectInput {
  const input: CreateSubjectInput = { name: { ar: values.name.trim() } }
  const description = values.description?.trim()
  if (description) input.description = { ar: description }
  // The server creates active subjects by default: send the flag only to create an inactive one.
  if (values.isActive === false) input.isActive = false
  return input
}

/** The smallest PATCH body, or null when nothing changed. */
export function planSubjectPatch(subject: Subject, values: SubjectFormValues): UpdateSubjectInput | null {
  const body: UpdateSubjectInput = {}
  const name = values.name.trim()
  if (name !== '' && name !== subject.name.ar) body.name = { ...subject.name, ar: name }
  const description = values.description?.trim() ?? ''
  if (description !== (subject.description?.ar ?? '')) body.description = description === '' ? null : { ...subject.description, ar: description }
  if (values.isActive !== subject.isActive) body.isActive = values.isActive
  return Object.keys(body).length > 0 ? body : null
}

/** Courses and school sections that use the subject: one in use is deactivated, not deleted. */
export function subjectUses(subject: Pick<Subject, 'courseCount' | 'sectionCount'>): number {
  return (subject.courseCount ?? 0) + (subject.sectionCount ?? 0)
}

/** The full order after moving one subject up (-1) or down (+1); null at the edges. */
export function moveSubject(subjects: readonly Subject[], index: number, delta: -1 | 1): string[] | null {
  const target = index + delta
  if (index < 0 || index >= subjects.length || target < 0 || target >= subjects.length) return null
  const ids = subjects.map((subject) => subject.id)
  ;[ids[index], ids[target]] = [ids[target]!, ids[index]!]
  return ids
}

/** One choice of the course form's subject picker. */
export interface SubjectChoice {
  id: string
  code: string
  name: Subject['name']
  /** Unknown (a subject the list did not bring) reads as active: nothing is said about it. */
  isActive?: boolean
}

/**
 * The picker's choices: the subjects read, plus the course's own subject when the list lacks it (a failed read, or a
 * subject hidden from this reader), so the picker names it instead of showing a raw id.
 */
export function subjectChoicesFor(subjects: readonly Subject[], current: CourseSubject | null | undefined): SubjectChoice[] {
  const choices: SubjectChoice[] = [...subjects]
  if (current && !subjects.some((subject) => subject.id === current.id)) choices.push({ id: current.id, code: current.code, name: current.name })
  return choices
}
