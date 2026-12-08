// Pure helpers of the role homes (UX-03, D-R215): the learner's «مدرستي» panel.
import type { MySchool, MySchoolStudent } from '../api/school'
import { MY_SCHOOL_PAGE_PATH, STUDENT_PARAM, SUBJECT_PARAM } from '../school/school.view'

/** One student's school, as the home shows it. */
export interface SchoolOf {
  student: MySchoolStudent
  school: MySchool
}

/** «مدرستي» for one student (a guardian's child carries `?student=`), optionally with a subject chosen. */
export function mySchoolLink(student: Pick<MySchoolStudent, 'id' | 'relation'>, subjectId?: string): string {
  const params = new URLSearchParams()
  if (student.relation === 'child') params.set(STUDENT_PARAM, student.id)
  if (subjectId) params.set(SUBJECT_PARAM, subjectId)
  const query = params.toString()
  return query ? `${MY_SCHOOL_PAGE_PATH}?${query}` : MY_SCHOOL_PAGE_PATH
}

/** Who has something of the school to show: a student in a section (with or without subjects). */
export function schoolsToShow(schools: readonly SchoolOf[]): SchoolOf[] {
  return schools.filter((entry) => entry.school.section !== null)
}
