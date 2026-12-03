// TEST-363 (unit part) — the pure rules of the school screens (MOD-21).
import { describe, expect, it } from 'vitest'
import { ApiError } from '../api/client'
import { ar } from '../i18n/ar'
import { en } from '../i18n/en'
import { makeGrade, makeLink, makeSectionDetail } from '../test/school'
import {
  SECTION_TABS,
  chosenSubjectOf,
  groupBySection,
  isGone,
  isSchoolClassCode,
  isNameTaken,
  markText,
  mySchoolRedirectPath,
  mySchoolSubjectPath,
  planGradePatch,
  planSectionPatch,
  schoolFailureKey,
  sectionPagePath,
  tabOf,
  teachersOf,
  withoutTeacher,
} from './school.view'

const failure = (status: number, code?: string) => new ApiError(status, 'refused', code ? { statusCode: status, code, message: 'refused' } : { statusCode: status, message: 'refused' })

describe('the messages of a refused request', () => {
  it('names the server’s codes, and says something for everything else', () => {
    expect(schoolFailureKey(failure(409, 'student_in_other_section'))).toBe('school.errors.student_in_other_section')
    expect(schoolFailureKey(failure(500))).toBe('school.errors.unknown')
    expect(schoolFailureKey(failure(409, 'something_new'))).toBe('school.errors.unknown')
    expect(schoolFailureKey(new TypeError('Failed to fetch'))).toBe('school.errors.network')
  })

  it('has every message in both languages', () => {
    expect(Object.keys(en.school.errors).sort()).toEqual(Object.keys(ar.school.errors).sort())
  })

  it('tells a page that is gone and a name that is taken', () => {
    expect(isGone(failure(404, 'section_not_found'))).toBe(true)
    // An id that is not a uuid (a typed address) is no page either.
    expect(isGone(failure(400))).toBe(true)
    expect(isGone(failure(500))).toBe(false)
    expect(isNameTaken(failure(409, 'grade_name_taken'))).toBe(true)
    expect(isNameTaken(failure(409, 'section_name_taken'))).toBe(true)
    expect(isNameTaken(failure(409, 'grade_in_use'))).toBe(false)
  })
})

describe('the smallest bodies of the forms', () => {
  it('sends only what changed of a grade, keeping the other languages', () => {
    const grade = makeGrade({ name: { ar: 'الصف الأول', en: 'Grade 1' }, description: { ar: 'وصف' } })
    expect(planGradePatch(grade, { name: ' الصف الأول ', description: 'وصف', isActive: true })).toBeNull()
    expect(planGradePatch(grade, { name: 'الأول', description: '', isActive: false })).toEqual({ name: { ar: 'الأول', en: 'Grade 1' }, description: null, isActive: false })
    expect(planGradePatch(makeGrade(), { name: 'الصف الأول', description: 'جديد', isActive: true })).toEqual({ description: { ar: 'جديد' } })
  })

  it('sends only what changed of a section', () => {
    const section = { name: { ar: 'الشعبة أ', en: 'A' }, isActive: true }
    expect(planSectionPatch(section, { name: 'الشعبة أ', isActive: true })).toBeNull()
    expect(planSectionPatch(section, { name: 'الفجر', isActive: true })).toEqual({ name: { ar: 'الفجر', en: 'A' } })
    expect(planSectionPatch(section, { name: 'الشعبة أ', isActive: false })).toEqual({ isActive: false })
  })
})

describe('what the pages derive from the server’s answer', () => {
  it('lists each teacher of a section once with their active subjects, and the subjects without one', () => {
    const quran = makeLink()
    const islamic = makeLink({ id: 'l2', subject: { ...quran.subject, id: 's2', name: { ar: 'التربية الإسلامية' } } })
    const national = makeLink({ id: 'l3', subject: { ...quran.subject, id: 's3', name: { ar: 'التربية الوطنية' } }, teacher: null })
    const stopped = makeLink({ id: 'l4', isActive: false, teacher: { userId: 'teacher-9', fullName: 'غير مذكور', displayName: null } })
    const stoppedWithout = makeLink({ id: 'l5', isActive: false, teacher: null })
    const section = makeSectionDetail({ subjects: [quran, islamic, national, stopped, stoppedWithout] })
    expect(teachersOf(section)).toEqual([{ userId: 'teacher-1', name: 'أحمد المعلم', subjects: [quran, islamic] }])
    expect(withoutTeacher(section)).toEqual([national])
  })

  it('groups a teacher’s subjects by section in the server’s order', () => {
    const first = makeLink()
    const second = makeLink({ id: 'l2' })
    const other = makeLink({ id: 'l3', section: { ...first.section, id: 'other' } })
    expect(groupBySection([first, second, other]).map((group) => [group.sectionId, group.subjects.length])).toEqual([
      [first.section.id, 2],
      ['other', 1],
    ])
    expect(groupBySection([])).toEqual([])
  })

  it('reads the open tab of the address, and writes it only when it is not the first', () => {
    expect(tabOf('students', SECTION_TABS)).toBe('students')
    expect(tabOf('nope', SECTION_TABS)).toBe('overview')
    expect(tabOf(null, SECTION_TABS)).toBe('overview')
    expect(sectionPagePath('s1')).toBe('/school/sections/s1')
    expect(sectionPagePath('s1', 'overview')).toBe('/school/sections/s1')
    expect(sectionPagePath('s1', 'subjects')).toBe('/school/sections/s1?tab=subjects')
  })

  it('knows the class of a school subject by the code the server gives it', () => {
    expect(isSchoolClassCode('SCH-ABCDEFGH23')).toBe(true)
    for (const code of ['SCH-101', 'SCH-ABCDEFGHI0', 'PY-101-A', 'sch-abcdefgh23']) expect(isSchoolClassCode(code), code).toBe(false)
  })

  it('writes a mark as people do', () => {
    expect([markText(17), markText(17.5), markText(76.666)]).toEqual(['17', '17.5', '76.67'])
  })
})

// TEST-367 (unit part) — the addresses of «مدرستي» with a subject chosen below its cards (CH-0403).
describe('the chosen subject of «مدرستي»', () => {
  const subjects = [
    { id: 'link-a', courseId: 'course-a' },
    { id: 'link-b', courseId: 'course-b' },
  ]

  it('writes the subject in the query, and its lesson after it', () => {
    expect(mySchoolSubjectPath('link-a')).toBe('/my-school?subject=link-a')
    expect(mySchoolSubjectPath('link-a', { courseId: 'course-a', lessonId: 'i3' })).toBe('/my-school?subject=link-a&course=course-a&lesson=i3')
    expect(mySchoolSubjectPath('link-a', { courseId: 'course-a', lessonId: null })).toBe('/my-school?subject=link-a&course=course-a')
    expect(mySchoolSubjectPath('a b')).toBe('/my-school?subject=a+b')
  })

  it('moves the former page of a subject to the query, keeping every other parameter', () => {
    expect(mySchoolRedirectPath('link-a', '')).toBe('/my-school?subject=link-a')
    expect(mySchoolRedirectPath('link-a', '?lesson=i3')).toBe('/my-school?subject=link-a&lesson=i3')
    expect(mySchoolRedirectPath('link-a', '?course=course-a&lesson=i3')).toBe('/my-school?subject=link-a&course=course-a&lesson=i3')
    // The path names the subject: a `subject` in its query never wins.
    expect(mySchoolRedirectPath('link-a', '?subject=link-b&lesson=i3')).toBe('/my-school?subject=link-a&lesson=i3')
  })

  it('chooses the subject the address names, else the one whose course it names, else none', () => {
    expect(chosenSubjectOf(subjects, new URLSearchParams('subject=link-b'))?.id).toBe('link-b')
    expect(chosenSubjectOf(subjects, new URLSearchParams('course=course-a&lesson=i3'))?.id).toBe('link-a')
    // A named subject that is not one of the student's is none, whatever the course says.
    expect(chosenSubjectOf(subjects, new URLSearchParams('subject=other&course=course-a'))).toBeNull()
    expect(chosenSubjectOf(subjects, new URLSearchParams('course=other'))).toBeNull()
    expect(chosenSubjectOf(subjects, new URLSearchParams(''))).toBeNull()
  })
})
