// Fixtures for the schedule screen (MOD-07 — J-F05; moved from test/schedule.ts by J-F08): the shapes of API-090/091
// and API-084 as the backend returns them, plus permission sets; the lessons of API-101 (J-F65) and the exams of
// API-121 (CH-0402) a learner's «my schedule» also reads.
import type { Branch } from '../api/branches'
import type { MyExamItem, MyExamList } from '../api/myExams'
import type { MyLessonItem, MyLessonList } from '../api/myLessons'
import type { Room, RoomList } from '../api/rooms'
import type { AcademySchedule, MySchedule, MyScheduleItem, TimetableSlot } from '../api/timetable'
import { makeAcademy } from './academy'
import { makeBranch } from './branches'
import { CLASS_COURSE_ID, CLASS_ID } from './classes'

export const SLOT_ID = '0193c000-0000-7000-8000-00000000a001'
export const ROOM_ID = '0193c000-0000-7000-8000-00000000b001'
export const BRANCH_ID = '0193c000-0000-7000-8000-00000000c001'
export const STUDENT_ID = '0193c000-0000-7000-8000-00000000d001'

/** Holders of `schedule.manage` (academy_admin by seed): both views, every filter. */
export const SCHEDULE_MANAGER_PERMISSIONS = ['schedule.read', 'schedule.manage', 'classes.read', 'classes.manage', 'users.read']
/** Staff by seed: `classes.manage` opens the academy view too. */
export const SCHEDULE_STAFF_PERMISSIONS = ['schedule.read', 'classes.read', 'classes.manage', 'users.read']
/** Teachers, students and guardians by seed: «my schedule» only. */
export const SCHEDULE_READER_PERMISSIONS = ['schedule.read']

export function makeRoom(overrides: Partial<Room> = {}): Room {
  return {
    id: ROOM_ID,
    code: 'LAB-1',
    name: { ar: 'مختبر 1', en: 'Lab 1' },
    capacity: 24,
    kind: 'lab',
    branchId: null,
    branch: null,
    // RoomDto.timeZone (CH-0189): the academy's zone of makeAcademy() — a room of the site, or of a branch without a zone.
    timeZone: 'Asia/Riyadh',
    isActive: true,
    createdAt: '2026-11-04T10:00:00.000Z',
    updatedAt: '2026-11-04T10:00:00.000Z',
    ...overrides,
  }
}

export function makeRoomList(items: Room[]): RoomList {
  return { items }
}

const CLASS = {
  id: CLASS_ID,
  code: 'PY-101-A',
  name: { ar: 'بايثون — الفصل أ', en: 'Python — class A' },
  status: 'open' as const,
  course: { id: CLASS_COURSE_ID, code: 'PY-101', name: { ar: 'أساسيات بايثون', en: 'Python Basics' } },
}

/** Sunday 10:00–11:30 in LAB-1 with the lead teacher, open-ended from 2026-01-01. */
export function makeSlot(overrides: Partial<TimetableSlot> = {}): TimetableSlot {
  return {
    id: SLOT_ID,
    weekday: 0,
    startTime: '10:00',
    endTime: '11:30',
    room: { id: ROOM_ID, code: 'LAB-1', name: { ar: 'مختبر 1', en: 'Lab 1' }, branch: null },
    teacher: { userId: '0193b000-0000-7000-8000-00000000f001', fullName: 'خالد المعلم' },
    effectiveFrom: '2026-01-01',
    effectiveTo: null,
    createdAt: '2026-11-06T10:00:00.000Z',
    updatedAt: '2026-11-06T10:00:00.000Z',
    timeZone: 'Asia/Riyadh',
    class: CLASS,
    ...overrides,
  }
}

export function makeAcademySchedule(slots: TimetableSlot[], on = '2026-11-08'): AcademySchedule {
  return { on, slots }
}

export function makeMyItem(overrides: Partial<MyScheduleItem> = {}): MyScheduleItem {
  return {
    id: SLOT_ID,
    weekday: 0,
    startTime: '10:00',
    endTime: '11:30',
    timeZone: 'Asia/Riyadh',
    room: { id: ROOM_ID, code: 'LAB-1', name: { ar: 'مختبر 1', en: 'Lab 1' }, branch: null },
    teacher: { fullName: 'خالد المعلم', displayName: null },
    effectiveFrom: '2026-01-01',
    effectiveTo: null,
    class: CLASS,
    relation: 'self',
    student: { id: STUDENT_ID, fullName: 'سارة الطالبة', displayName: null },
    ...overrides,
  }
}

export function makeMySchedule(items: MyScheduleItem[], on = '2026-11-08'): MySchedule {
  return { on, items }
}

// ---- J-F65 (the learner's real lessons on «my schedule») --------------------

export const LESSON_ID = '0193c000-0000-7000-8000-00000000e001'

/** An API-101 item: a lesson added by hand on Tuesday 2026-11-10, 12:00–13:00 in Riyadh. */
export function makeCalendarLesson(overrides: Partial<MyLessonItem> = {}): MyLessonItem {
  return {
    id: LESSON_ID,
    title: { ar: 'درس المتغيرات', en: 'Variables' },
    description: null,
    deliveryMode: 'live_online',
    startsAt: '2026-11-10T09:00:00.000Z',
    endsAt: '2026-11-10T10:00:00.000Z',
    status: 'scheduled',
    meetingUrl: 'https://meet.example.com/variables',
    room: null,
    timeZone: 'Asia/Riyadh',
    teacher: { fullName: 'خالد المعلم', displayName: null },
    syllabusItem: null,
    class: CLASS,
    relation: 'self',
    student: { id: STUDENT_ID, fullName: 'سارة الطالبة', displayName: null },
    attendance: null,
    ...overrides,
  } as MyLessonItem
}

export function makeCalendarLessons(items: MyLessonItem[] = [], nextCursor: string | null = null): MyLessonList {
  return { items, nextCursor }
}

// ---- CH-0402 (the learner's scheduled exams on «my schedule») --------------

export const EXAM_ID = '0193c000-0000-7000-8000-00000000f001'

/** An API-121 item: a manual midterm of the same class on Wednesday 2026-11-11, 09:00 in Riyadh, 90 minutes, not published yet. */
export function makeCalendarExam(overrides: Partial<MyExamItem> = {}): MyExamItem {
  return {
    id: EXAM_ID,
    title: { ar: 'اختبار منتصف الفصل', en: 'Midterm exam' },
    description: null,
    type: 'midterm',
    status: 'scheduled',
    delivery: 'manual',
    scheduledAt: '2026-11-11T06:00:00.000Z',
    durationMinutes: 90,
    timeZone: 'Asia/Riyadh',
    maxScore: 50,
    passScore: 25,
    publishedAt: null,
    lesson: null,
    class: CLASS,
    relation: 'self',
    student: { id: STUDENT_ID, fullName: 'سارة الطالبة', displayName: null },
    result: null,
    online: null,
    ...overrides,
  }
}

export function makeCalendarExams(items: MyExamItem[] = [], nextCursor: string | null = null): MyExamList {
  return { items, nextCursor }
}

// ---- J-F08 (weekly calendar) ----------------------------------------------

/** The GET /api/academy body with its weekly-schedule settings (API-035 since MOD-02-T03). */
export function makeTimetableAcademy(scheduling: { weekStartsOn?: number | null; workingDays?: number[] | null } = {}, timezone = 'Asia/Riyadh') {
  return { ...makeAcademy({ timezone }), settings: { scheduling: { weekStartsOn: scheduling.weekStartsOn ?? null, workingDays: scheduling.workingDays ?? null } } }
}

/** The Istanbul branch as API-080 returns it (a whole `BranchDto` of api/branches.ts — J-F18), offered by the branch filter. */
export function makeBranchOption(overrides: Partial<Branch> = {}): Branch {
  return makeBranch({ id: BRANCH_ID, code: 'IST', name: { ar: 'فرع إسطنبول', en: 'Istanbul branch' }, address: null, phone: null, timezone: null, isMain: false, isActive: true, ...overrides })
}
