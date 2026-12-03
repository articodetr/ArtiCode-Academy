import { describe, expect, it } from 'vitest'
import type { MyClassItem } from '../api/enrollments'
import type { MySchool } from '../api/school'
import { CLASS_COURSE_ID, CLASS_ID } from '../test/classes'
import { makeMyClassItem } from '../test/enrollments'
import { LINK_ID, SCHOOL_CLASS_ID, SCHOOL_COURSE_ID, makeMySchool } from '../test/school'
import { classContentPath } from './classContent'
import { STUDENT_LESSONS_FALLBACK, classIdParam, isUuidShaped, namesSomething, studentLessonsQuery, studentLessonsTarget } from './studentLessons'
import type { StudentLessonsQuery, StudentLessonsSources } from './studentLessons'

const OTHER_CLASS_ID = '0193b000-0000-7000-8000-00000000e999'
const LESSON_ID = '0193b000-0000-7000-8000-00000000e501'

/** A query naming a class. */
const byClass = (classId: string | null): StudentLessonsQuery => ({ classId, courseId: null, lessonId: null })
/** A query naming a course and maybe a lesson (the former «دروسي» popup). */
const byCourse = (courseId: string, lessonId: string | null = null): StudentLessonsQuery => ({ classId: null, courseId, lessonId })
/** The three answers: «مدرستي», «دوراتي» (courses only) and every enrollment (the courses by default). */
const sources = (school: MySchool | null, courses: MyClassItem[], classes: MyClassItem[] = courses): StudentLessonsSources => ({ school, courses, classes })

/** The student's enrollment in the school class (API-060 lists it while it is active or completed). */
const schoolEnrollment = () => makeMyClassItem({ class: { ...makeMyClassItem().class, id: SCHOOL_CLASS_ID, course: { ...makeMyClassItem().class.course, id: SCHOOL_COURSE_ID } } })

describe('studentLessonsTarget (CH-0402)', () => {
  it('sends a student without a class to the timetable', () => {
    expect(STUDENT_LESSONS_FALLBACK).toBe('/schedule')
    expect(studentLessonsTarget(byClass(null), sources(makeMySchool(), [makeMyClassItem()]))).toBe('/schedule')
    expect(studentLessonsTarget(byClass(null), sources(null, []))).toBe('/schedule')
  })

  it('opens the subject’s page in «مدرستي» for a class of the student’s section', () => {
    expect(studentLessonsTarget(byClass(SCHOOL_CLASS_ID), sources(makeMySchool(), [makeMyClassItem()], [makeMyClassItem(), schoolEnrollment()]))).toBe(`/my-school?subject=${LINK_ID}`)
  })

  it('opens the course’s panel in «دوراتي» for a course class of the student’s own', () => {
    expect(studentLessonsTarget(byClass(CLASS_ID), sources(makeMySchool(), [makeMyClassItem()]))).toBe(`/my-classes?course=${CLASS_COURSE_ID}`)
    // Without «مدرستي» (no section, or its read failed) the course is still found.
    expect(studentLessonsTarget(byClass(CLASS_ID), sources(null, [makeMyClassItem()]))).toBe(`/my-classes?course=${CLASS_COURSE_ID}`)
  })

  it('opens the class’s own lessons page for a school subject «مدرستي» no longer lists (it is not taught now)', () => {
    // The subject was made inactive: API-341 drops it, «دوراتي» leaves the school out, the enrollment completed.
    const noSubjects = makeMySchool({ subjects: [] })
    expect(studentLessonsTarget(byClass(SCHOOL_CLASS_ID), sources(noSubjects, [makeMyClassItem()], [makeMyClassItem(), schoolEnrollment()]))).toBe(`/my-classes/${SCHOOL_CLASS_ID}`)
    expect(studentLessonsTarget(byCourse(SCHOOL_COURSE_ID, LESSON_ID), sources(noSubjects, [], [schoolEnrollment()]))).toBe(`/my-classes/${SCHOOL_CLASS_ID}`)
  })

  it('opens a child’s class on its lessons page for a student who is also a guardian — never as their own course', () => {
    const child = makeMyClassItem({ relation: 'child' })
    expect(studentLessonsTarget(byClass(CLASS_ID), sources(null, [child], [child]))).toBe(`/my-classes/${CLASS_ID}`)
    // The child's course is not the student's to study: an old popup link to it ends on the timetable.
    expect(studentLessonsTarget(byCourse(CLASS_COURSE_ID), sources(null, [child], [child]))).toBe('/schedule')
  })

  it('names the student on the class page when two of the caller’s students share the class', () => {
    const self = makeMyClassItem()
    const child = makeMyClassItem({ relation: 'child', enrollmentId: 'other', student: { ...self.student, id: '0193b000-0000-7000-8000-00000000c777' } })
    const target = studentLessonsTarget(byClass(CLASS_ID), sources(null, [], [child, self]))
    expect(target.startsWith(`/my-classes/${CLASS_ID}?`)).toBe(true)
    expect(target).toContain(child.student.id)
  })

  it('prefers the school subject when both answers name the class', () => {
    const both = makeMyClassItem({ class: { ...makeMyClassItem().class, id: SCHOOL_CLASS_ID } })
    expect(studentLessonsTarget(byClass(SCHOOL_CLASS_ID), sources(makeMySchool(), [both]))).toBe(`/my-school?subject=${LINK_ID}`)
  })

  it('falls back to the timetable for a class it cannot find', () => {
    expect(studentLessonsTarget(byClass(OTHER_CLASS_ID), sources(makeMySchool(), [makeMyClassItem()]))).toBe('/schedule')
    expect(studentLessonsTarget(byClass(OTHER_CLASS_ID), sources(makeMySchool({ section: null, subjects: [] }), []))).toBe('/schedule')
  })

  it('opens a lesson of the former «دروسي» popup in its subject’s page or its course’s panel', () => {
    expect(studentLessonsTarget(byCourse(SCHOOL_COURSE_ID, LESSON_ID), sources(makeMySchool(), []))).toBe(`/my-school?subject=${LINK_ID}&course=${SCHOOL_COURSE_ID}&lesson=${LESSON_ID}`)
    expect(studentLessonsTarget(byCourse(CLASS_COURSE_ID, LESSON_ID), sources(makeMySchool(), [makeMyClassItem()]))).toBe(`/my-classes?course=${CLASS_COURSE_ID}&lesson=${LESSON_ID}`)
    // A course without a lesson opens its panel.
    expect(studentLessonsTarget(byCourse(CLASS_COURSE_ID), sources(null, [makeMyClassItem()]))).toBe(`/my-classes?course=${CLASS_COURSE_ID}`)
    // A course the student no longer studies ends on the timetable.
    expect(studentLessonsTarget(byCourse(OTHER_CLASS_ID, LESSON_ID), sources(makeMySchool(), [makeMyClassItem()]))).toBe('/schedule')
  })

  it('lets a named class win over a named course', () => {
    const query: StudentLessonsQuery = { classId: SCHOOL_CLASS_ID, courseId: CLASS_COURSE_ID, lessonId: LESSON_ID }
    expect(studentLessonsTarget(query, sources(makeMySchool(), [makeMyClassItem()]))).toBe(`/my-school?subject=${LINK_ID}`)
  })
})

describe('the address parameters', () => {
  it('accepts a uuid-shaped class only, as the notifications write it (classContentPath)', () => {
    expect(isUuidShaped(CLASS_ID)).toBe(true)
    expect(isUuidShaped(CLASS_ID.toUpperCase())).toBe(true)
    expect(classIdParam(new URLSearchParams(classContentPath(CLASS_ID).split('?')[1]).get('class'))).toBe(CLASS_ID)
    for (const value of [null, '', 'abc', `${CLASS_ID}x`, ' ' + CLASS_ID, '../schedule']) expect(classIdParam(value)).toBeNull()
    expect(isUuidShaped(42)).toBe(false)
  })

  it('reads the class, the course and its lesson; a lesson without a course counts for nothing', () => {
    expect(studentLessonsQuery(new URLSearchParams(`class=${CLASS_ID}`))).toEqual(byClass(CLASS_ID))
    expect(studentLessonsQuery(new URLSearchParams(`course=${CLASS_COURSE_ID}&lesson=${LESSON_ID}`))).toEqual(byCourse(CLASS_COURSE_ID, LESSON_ID))
    expect(studentLessonsQuery(new URLSearchParams(`lesson=${LESSON_ID}`))).toEqual(byClass(null))
    expect(studentLessonsQuery(new URLSearchParams('course=bad&lesson=bad'))).toEqual(byClass(null))
    expect(namesSomething(studentLessonsQuery(new URLSearchParams('view=sessions')))).toBe(false)
    expect(namesSomething(byCourse(CLASS_COURSE_ID))).toBe(true)
  })
})
