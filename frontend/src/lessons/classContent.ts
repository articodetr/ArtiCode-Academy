// CH-0402: the one address that opens «the content of a class» for a learner — the subject's page in «مدرستي» for a
// school class, the course's panel in «دوراتي» for a course class. «دروسي» left the student's interface, so /my-lessons
// is, for a student, only this resolver: `StudentLessonsRedirect` reads `?class=` and sends them on (the timetable
// without it). The address is the old one on purpose: the stored notifications and the e-mails of the lesson events
// (`lesson.cancelled`, `lesson.rescheduled`, `attendance.absent`) name /my-lessons, and a guardian still opens their
// children's lessons there.

import { COURSE_PARAM, LESSON_PARAM } from '../learn/hub/hub.view'

/** The query parameter that names the class. */
export const CLASS_PARAM = 'class'

/** The path of the lessons route (`myLessons` in navigation.ts). */
export const MY_LESSONS_PATH = '/my-lessons'

/** Where a learner opens the content of one class (a school subject or a course). */
export function classContentPath(classId: string): string {
  return `${MY_LESSONS_PATH}?${CLASS_PARAM}=${encodeURIComponent(classId)}`
}

/**
 * Where a learner opens one curriculum lesson of a course in its page — the subject's in «مدرستي», the course's panel
 * in «دوراتي» — with the lesson's popup open (the resolver reads `?course=&lesson=`, as the former «دروسي» wrote them).
 */
export function courseLessonContentPath(courseId: string, lessonId: string): string {
  const params = new URLSearchParams({ [COURSE_PARAM]: courseId, [LESSON_PARAM]: lessonId })
  return `${MY_LESSONS_PATH}?${params.toString()}`
}
