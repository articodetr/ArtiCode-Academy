// Fixtures of the school (MOD-21): the shapes backend/src/school/school.dto.ts answers.
import type { EnrollmentStudent } from '../api/enrollments'
import type { MySchool, SchoolGrade, SchoolGradeDetail, SchoolSection, SchoolSectionDetail, SectionSubject } from '../api/school'

export const GRADE_ID = '0193b000-0000-7000-8000-00000000b001'
export const SECTION_ID = '0193b000-0000-7000-8000-00000000b101'
export const OTHER_SECTION_ID = '0193b000-0000-7000-8000-00000000b102'
export const LINK_ID = '0193b000-0000-7000-8000-00000000b201'
export const SCHOOL_COURSE_ID = '0193b000-0000-7000-8000-00000000b301'
export const SCHOOL_CLASS_ID = '0193b000-0000-7000-8000-00000000b401'
export const SCHOOL_SUBJECT_ID = '0193a000-0000-7000-8000-00000000a001'

/** What the office holds by seed (academy_admin). */
export const SCHOOL_ADMIN_PERMISSIONS = [
  'classes.read',
  'classes.manage',
  'classes.teachers.assign',
  'enrollments.read',
  'enrollments.manage',
  'grades.read_all',
  'courses.read',
  'courses.manage',
  'exams.read',
  'lessons.read',
  'users.read',
]

const AT = '2026-11-30T08:00:00.000Z'

export function makeGrade(overrides: Partial<SchoolGrade> = {}): SchoolGrade {
  return {
    id: GRADE_ID,
    name: { ar: 'الصف الأول' },
    description: null,
    feePlanId: null,
    sortOrder: 0,
    isActive: true,
    counts: { sections: 2, students: 3, subjects: 1 },
    createdAt: AT,
    updatedAt: AT,
    ...overrides,
  }
}

export function makeSection(overrides: Partial<SchoolSection> = {}): SchoolSection {
  return {
    id: SECTION_ID,
    name: { ar: 'الشعبة أ' },
    isActive: true,
    grade: { id: GRADE_ID, name: { ar: 'الصف الأول' }, isActive: true },
    counts: { students: 1, subjects: 1, teachers: 1 },
    createdAt: AT,
    updatedAt: AT,
    ...overrides,
  }
}

export function makeGradeDetail(overrides: Partial<SchoolGradeDetail> = {}): SchoolGradeDetail {
  return {
    ...makeGrade(),
    sections: [makeSection(), makeSection({ id: OTHER_SECTION_ID, name: { ar: 'الشعبة ب' }, counts: { students: 0, subjects: 0, teachers: 0 } })],
    subjects: [{ id: SCHOOL_SUBJECT_ID, code: 'SUB-00001', name: { ar: 'القرآن الكريم' }, description: null }],
    ...overrides,
  }
}

export function makeLink(overrides: Partial<SectionSubject> = {}): SectionSubject {
  return {
    id: LINK_ID,
    subject: { id: SCHOOL_SUBJECT_ID, code: 'SUB-00001', name: { ar: 'القرآن الكريم' }, description: { ar: 'حفظ وتلاوة' } },
    section: { id: SECTION_ID, name: { ar: 'الشعبة أ' }, isActive: true, grade: { id: GRADE_ID, name: { ar: 'الصف الأول' }, isActive: true } },
    isActive: true,
    isTaught: true,
    teacher: { userId: 'teacher-1', fullName: 'أحمد المعلم', displayName: null },
    courseId: SCHOOL_COURSE_ID,
    classId: SCHOOL_CLASS_ID,
    classStatus: 'running',
    stats: { students: 1, lessons: 2, lessonsPublished: 1, exams: 1 },
    createdAt: AT,
    ...overrides,
  }
}

export function makeSchoolStudent(id: string, fullName: string): EnrollmentStudent {
  return { id, fullName, fullNameLatin: null, displayName: null, avatarUrl: null, status: 'active', email: null, username: null, phone: null, deletedAt: null }
}

export function makeSectionDetail(overrides: Partial<SchoolSectionDetail> = {}): SchoolSectionDetail {
  return {
    ...makeSection(),
    subjects: [makeLink()],
    students: [{ joinedAt: AT, student: makeSchoolStudent('student-1', 'سارة الطالبة') }],
    ...overrides,
  }
}

/** The signed-in student of the page tests (makeUser()'s id), as API-341 names them. */
export const MY_SCHOOL_SELF = { id: 'user-1', fullName: 'سارة الطالبة', displayName: null, relation: 'self' as const }

export function makeMySchool(overrides: Partial<MySchool> = {}): MySchool {
  return {
    students: [MY_SCHOOL_SELF],
    student: MY_SCHOOL_SELF,
    section: { id: SECTION_ID, name: { ar: 'الشعبة أ' }, gradeName: { ar: 'الصف الأول' }, isActive: true, joinedAt: AT, status: 'active', payment: null },
    subjects: [
      {
        id: LINK_ID,
        subject: { id: SCHOOL_SUBJECT_ID, code: 'SUB-00001', name: { ar: 'القرآن الكريم' }, description: { ar: 'حفظ وتلاوة' } },
        teacher: { fullName: 'أحمد المعلم', displayName: null },
        courseId: SCHOOL_COURSE_ID,
        classId: SCHOOL_CLASS_ID,
        lessonsPublished: 2,
        exams: 1,
        progress: { percent: 50, completed: 1, required: 2 },
      },
    ],
    ...overrides,
  }
}
