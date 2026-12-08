// UX-07 (D-R216): the five steps of «أنشئ مدرستك», computed from the school overview (API-320's `setup` block). A step
// is done when the ACTIVE structure has what it needs everywhere: an active grade; a section in every active grade;
// a subject in every active section; a teacher for every active subject link; a student in every active section.
import type { SchoolGradeRef, SchoolOverview, SchoolSectionRef } from '../api/school'

export const SETUP_STEPS = ['grades', 'sections', 'subjects', 'teachers', 'students'] as const
export type SetupStepKey = (typeof SETUP_STEPS)[number]

export interface SetupStep {
  key: SetupStepKey
  done: boolean
  /** How many units still lack this step (0 when done or when nothing exists yet to count). */
  missing: number
  /** The grade (step «sections») or section (the later steps) to go to first; null for «grades» or when done. */
  first: SchoolGradeRef | SchoolSectionRef | null
}

export interface SetupState {
  steps: SetupStep[]
  /** The first step that is not done, or null when the school is set up. */
  current: SetupStepKey | null
}

export function setupStateOf(overview: SchoolOverview): SetupState {
  const { setup } = overview
  const steps: SetupStep[] = [
    { key: 'grades', done: overview.activeGrades > 0, missing: 0, first: null },
    { key: 'sections', done: overview.activeSections > 0 && setup.gradesWithoutSections.count === 0, missing: setup.gradesWithoutSections.count, first: setup.gradesWithoutSections.first },
    { key: 'subjects', done: setup.sectionSubjects > 0 && setup.sectionsWithoutSubjects.count === 0, missing: setup.sectionsWithoutSubjects.count, first: setup.sectionsWithoutSubjects.first },
    { key: 'teachers', done: setup.sectionSubjects > 0 && setup.subjectsWithoutTeacher.count === 0, missing: setup.subjectsWithoutTeacher.count, first: setup.subjectsWithoutTeacher.first },
    { key: 'students', done: overview.students > 0 && setup.sectionsWithoutStudents.count === 0, missing: setup.sectionsWithoutStudents.count, first: setup.sectionsWithoutStudents.first },
  ]
  return { steps, current: steps.find((step) => !step.done)?.key ?? null }
}

/** True for a section reference (it carries its grade), false for a grade's. */
export function isSectionRef(ref: SchoolGradeRef | SchoolSectionRef): ref is SchoolSectionRef {
  return 'grade' in ref
}
