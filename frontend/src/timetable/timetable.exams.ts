// The learner's scheduled exams on «my schedule» (CH-0402), pure and unit-tested
// in timetable.exams.test.ts. «My lessons» left the student's interface, so the
// timetable is the one dated view of a learner's classes: besides the weekly
// slots (API-091) and the lessons (API-101, timetable.lessons.ts) it shows the
// exams of API-121 that take place on the shown date. Each exam becomes one
// entry on the day it starts in its own zone (D-R41), from `scheduledAt` for
// its `durationMinutes` (an online exam's attempt limit — its window opens at
// `scheduledAt`), one card per exam however many of the caller's children sit
// it, as lessons do. An undated exam never matches a date (the server does not
// even return it for a window). An exam never replaces a weekly slot or a
// lesson: it is its own card beside them.
import type { MyExamItem } from '../api/myExams'
import { calendarDateIn } from './timetable.dates'
import type { CalendarDate } from './timetable.dates'
import { datedTimes } from './timetable.lessons'
import { compareEntries } from './timetable.model'
import type { EntryExam, TimetableEntry } from './timetable.model'

/** The grid's length of an exam that names no duration; the card and the details then show its start alone. */
export const EXAM_FALLBACK_MINUTES = 60

/** An exam entry's id is the exam's id behind this prefix, so it never meets a lesson's or a slot's id in a list. */
export const EXAM_ENTRY_PREFIX = 'exam:'

function entryOfExam(item: MyExamItem, scheduledAt: string, date: CalendarDate): TimetableEntry {
  const minutes = item.durationMinutes ?? EXAM_FALLBACK_MINUTES
  const endsAt = new Date(Date.parse(scheduledAt) + minutes * 60_000).toISOString()
  return {
    id: `${EXAM_ENTRY_PREFIX}${item.id}`,
    ...datedTimes(scheduledAt, endsAt, item.timeZone, date),
    timeZone: item.timeZone,
    effectiveFrom: date,
    effectiveTo: date,
    class: item.class,
    // An exam names no room and no teacher: the card and the details leave both out rather than guess.
    room: null,
    teacher: null,
    relations: [],
    exam: {
      id: item.id,
      title: item.title,
      type: item.type,
      status: item.status,
      delivery: item.delivery,
      startsAt: scheduledAt,
      endsAt,
      durationMinutes: item.durationMinutes,
      closesAt: item.online?.closesAt ?? null,
    },
  }
}

/** One entry per exam that starts on `date` in its own zone, its relations (self / each child) in the server's order. */
export function examEntriesOn(items: readonly MyExamItem[], date: CalendarDate): TimetableEntry[] {
  const byExam = new Map<string, TimetableEntry>()
  for (const item of items) {
    const scheduledAt = item.scheduledAt
    if (scheduledAt === null || calendarDateIn(item.timeZone, Date.parse(scheduledAt)) !== date) continue
    let entry = byExam.get(item.id)
    if (!entry) {
      entry = entryOfExam(item, scheduledAt, date)
      byExam.set(item.id, entry)
    }
    if (!entry.relations.some((known) => known.relation === item.relation && known.student?.id === item.student.id)) {
      entry.relations.push({ relation: item.relation, student: item.student })
    }
  }
  return [...byExam.values()]
}

/**
 * Whether an exam shows its start alone: one that names no duration (its grid height is a placeholder), and an online
 * exam — its duration is one attempt's time limit while its window stays open until `closesAt` (the details name it),
 * so a start–end range would read as the window closing early.
 */
export function examStartOnly(exam: Pick<EntryExam, 'durationMinutes' | 'delivery'> | undefined): boolean {
  return exam !== undefined && (exam.durationMinutes === null || exam.delivery === 'online')
}

/** The day's cards with its exams beside them, in display order. */
export function mergeExams(entries: readonly TimetableEntry[], exams: readonly TimetableEntry[]): TimetableEntry[] {
  return [...entries, ...exams].sort(compareEntries)
}
