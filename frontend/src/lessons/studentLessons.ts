// CH-0402: where /my-lessons sends a student. «دروسي» left the student's interface — a student's lessons live in
// «مدرستي» per subject, in «دوراتي» per course and in «الجدول الزمني» by date — so for a student the old address only
// resolves what it names to the page that holds it:
// - `?class=<classId>` (classContent.ts; the lesson notifications name it) → the class's subject or course;
// - `?course=<courseId>[&lesson=<itemId>]` — the address the former «دروسي» gave a lesson it opened in its popup, kept in
//   bookmarks and shared links → the same lesson, opened in its subject's panel in «مدرستي» (`?subject=` — CH-0403) or
//   its course's panel in «دوراتي» (both open a lesson from `?course=&lesson=` — `HubLessons`).
// When neither holds it — a school subject that is no longer taught, a child's class — the class's own lessons page
// (`/my-classes/:classId`) keeps its recordings, attachments and attendance within reach.
// Pure; the component that reads the two «my …» answers is StudentLessonsRedirect.tsx. Unit-tested in studentLessons.test.ts.
import type { MyClassItem } from '../api/enrollments'
import type { MySchool } from '../api/school'
import { COURSE_PARAM, LESSON_PARAM } from '../learn/hub/hub.view'
import { mySchoolSubjectPath } from '../school/school.view'
import { CLASS_PARAM } from './classContent'
import { classLessonsPath } from './myLessons.view'

/** The dated view every student has: the fallback whenever nothing is named or nothing named is found. */
export const STUDENT_LESSONS_FALLBACK = '/schedule'

const UUID_SHAPE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** True for a value shaped like a server id (a UUID); anything else in the address is ignored, as if absent. */
export function isUuidShaped(value: unknown): value is string {
  return typeof value === 'string' && UUID_SHAPE.test(value)
}

/** The class id the address names, or null when it names none or a malformed one. */
export function classIdParam(value: string | null): string | null {
  return isUuidShaped(value) ? value : null
}

/** What a /my-lessons address names, each value an id or null. */
export interface StudentLessonsQuery {
  classId: string | null
  courseId: string | null
  /** Only with `courseId`: the lesson to open in the popup. */
  lessonId: string | null
}

/** The ids the address names; a malformed value counts as absent. */
export function studentLessonsQuery(params: URLSearchParams): StudentLessonsQuery {
  const courseId = classIdParam(params.get(COURSE_PARAM))
  return {
    classId: classIdParam(params.get(CLASS_PARAM)),
    courseId,
    lessonId: courseId ? classIdParam(params.get(LESSON_PARAM)) : null,
  }
}

/** True when the address names something to look up; otherwise the timetable opens at once, with no request. */
export function namesSomething(query: StudentLessonsQuery): boolean {
  return query.classId !== null || query.courseId !== null
}

/** `?course=…[&lesson=…]` for the popup of a lessons panel. */
function lessonQuery(courseId: string, lessonId: string | null): string {
  const params = new URLSearchParams({ [COURSE_PARAM]: courseId })
  if (lessonId) params.set(LESSON_PARAM, lessonId)
  return params.toString()
}

/** The three «my …» answers the resolver reads; a failed read is an empty answer. */
export interface StudentLessonsSources {
  /** API-341 — the student's section and its subjects now taught. */
  school: MySchool | null
  /** API-060 with `school=exclude` — the standalone courses «دوراتي» shows a student. */
  courses: readonly MyClassItem[]
  /** API-060 unscoped — every `active`/`completed` enrollment, a child's and a school subject's too. */
  classes: readonly MyClassItem[]
}

/**
 * The page that holds what the address names, for a student, in this order: «مدرستي» with the subject chosen when it is
 * a subject of their section now taught; the course's panel in «دوراتي» when it is a standalone course of their own;
 * else the class's own lessons page (`/my-classes/:classId` — `classLessonsPath()`), which serves any enrollment the
 * caller owns: a school subject «مدرستي» no longer lists (the subject, its section or its grade was made inactive, so
 * its enrollment completed), or a child's class for a student who is also a guardian (the lesson notifications reach
 * the guardian too); else the timetable. A class wins over a course when both are named.
 */
export function studentLessonsTarget(query: StudentLessonsQuery, sources: StudentLessonsSources): string {
  const subjects = sources.school?.subjects ?? []
  const ownCourses = sources.courses.filter((item) => item.relation === 'self')
  const { classId, courseId, lessonId } = query
  if (classId) {
    const subject = subjects.find((item) => item.classId === classId)
    if (subject) return mySchoolSubjectPath(subject.id)
    const course = ownCourses.find((item) => item.class.id === classId)
    if (course) return `/my-classes?${lessonQuery(course.class.course.id, null)}`
    const enrolled = sources.classes.find((item) => item.class.id === classId)
    if (enrolled) return classLessonsPath(enrolled, sources.classes)
    return STUDENT_LESSONS_FALLBACK
  }
  if (courseId) {
    const subject = subjects.find((item) => item.courseId === courseId)
    if (subject) return mySchoolSubjectPath(subject.id, { courseId, lessonId })
    if (ownCourses.some((item) => item.class.course.id === courseId)) return `/my-classes?${lessonQuery(courseId, lessonId)}`
    const enrolled = sources.classes.find((item) => item.relation === 'self' && item.class.course.id === courseId)
    if (enrolled) return classLessonsPath(enrolled, sources.classes)
  }
  return STUDENT_LESSONS_FALLBACK
}
