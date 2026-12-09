// TSK-098 — fixtures of the diploma screens, mirroring the server's DTOs (backend/src/diplomas/diplomas.dto.ts).
import type { CatalogDiploma, DiplomaCourseProgress, DiplomaDetail, DiplomaStanding, DiplomaTranscript, MyDiplomas } from '../api/diplomas'
import type { EnrollmentStudent } from '../api/enrollments'

export const DIPLOMA_ID = '01930000-0000-7000-8000-00000000d001'
export const BATCH_ID = '01930000-0000-7000-8000-00000000b001'
export const ENROLLMENT_ID = '01930000-0000-7000-8000-00000000e001'
export const COURSE_IDS = ['01930000-0000-7000-8000-00000000c001', '01930000-0000-7000-8000-00000000c002'] as const
export const CLASS_ID = '01930000-0000-7000-8000-00000000a001'

export function makeStudent(overrides: Partial<EnrollmentStudent> = {}): EnrollmentStudent {
  return { id: 'st-1', fullName: 'سارة أحمد', fullNameLatin: null, displayName: null, avatarUrl: null, status: 'active', email: null, username: null, phone: null, deletedAt: null, ...overrides }
}

export function makeProgress(overrides: Partial<DiplomaCourseProgress> = {}): DiplomaCourseProgress {
  return {
    courseId: COURSE_IDS[0],
    code: 'CRS-00001',
    name: { ar: 'أساسيات البرمجة', en: 'Programming basics' },
    coverImageUrl: null,
    position: 1,
    state: 'passed',
    classId: CLASS_ID,
    percent: 92.5,
    label: { ar: 'ممتاز', en: 'Excellent' },
    letter: 'A',
    priorCredit: false,
    teacher: { id: 'te-1', fullName: 'خالد المعلم', displayName: null },
    ...overrides,
  }
}

export function makeStanding(overrides: Partial<DiplomaStanding> = {}): DiplomaStanding {
  return {
    id: ENROLLMENT_ID,
    diploma: { id: DIPLOMA_ID, code: 'DIP-00001', name: { ar: 'دبلوم تطوير الويب', en: 'Web development diploma' } },
    coverImageUrl: null,
    sequential: true,
    batch: { id: BATCH_ID, code: 'BAT-00001', name: 'دفعة يناير', startsOn: '2027-01-10', status: 'running' },
    student: makeStudent(),
    status: 'active',
    courses: [
      makeProgress(),
      makeProgress({ courseId: COURSE_IDS[1], code: 'CRS-00002', name: { ar: 'تصميم الواجهات' }, position: 2, state: 'studying', percent: null, label: null, letter: null }),
    ],
    passed: 1,
    average: null,
    label: null,
    letter: null,
    invoice: null,
    certificate: null,
    requestedAt: '2027-01-01T08:00:00.000Z',
    completedAt: null,
    ...overrides,
  }
}

export function makeMyDiplomas(overrides: Partial<MyDiplomas> = {}): MyDiplomas {
  return { students: [{ id: 'st-1', fullName: 'سارة أحمد', displayName: null, relation: 'self' }], studentId: 'st-1', items: [makeStanding()], ...overrides }
}

export function makeTranscript(overrides: Partial<DiplomaTranscript> = {}): DiplomaTranscript {
  return { ...makeStanding(), academy: { ar: 'أكاديمية آرتي كود' }, ...overrides }
}

export function makeCatalogDiploma(overrides: Partial<CatalogDiploma> = {}): CatalogDiploma {
  return {
    id: DIPLOMA_ID,
    code: 'DIP-00001',
    name: { ar: 'دبلوم تطوير الويب' },
    description: { ar: 'من الأساسيات إلى مشروع كامل.' },
    coverImageUrl: null,
    sequential: true,
    feePlan: null,
    courses: [
      { id: COURSE_IDS[0], code: 'CRS-00001', name: { ar: 'أساسيات البرمجة' }, coverImageUrl: null, position: 1, lessonCount: 4, description: { ar: 'المتغيرات والشروط والحلقات.' }, durationHours: 12 },
      { id: COURSE_IDS[1], code: 'CRS-00002', name: { ar: 'تصميم الواجهات' }, coverImageUrl: null, position: 2, lessonCount: 3, description: null, durationHours: null },
    ],
    batches: [{ id: BATCH_ID, code: 'BAT-00001', name: 'دفعة يناير', startsOn: '2027-01-10', status: 'open', seatsLeft: 5 }],
    myEnrollmentId: null,
    ...overrides,
  }
}

export function makeDiplomaDetail(overrides: Partial<DiplomaDetail> = {}): DiplomaDetail {
  return {
    id: DIPLOMA_ID,
    code: 'DIP-00001',
    name: { ar: 'دبلوم تطوير الويب' },
    description: null,
    coverImageUrl: null,
    sequential: true,
    status: 'draft',
    allowedActions: ['publish'],
    feePlan: null,
    courses: makeCatalogDiploma().courses,
    batchCount: 0,
    updatedAt: '2027-01-01T08:00:00.000Z',
    batches: [],
    ...overrides,
  }
}
