import { describe, expect, it } from 'vitest'
import { EXAM_ID, STUDENT_ID, makeCalendarExam, makeCalendarLesson, makeMyItem } from '../test/timetable'
import { EXAM_ENTRY_PREFIX, EXAM_FALLBACK_MINUTES, examEntriesOn, examStartOnly, mergeExams } from './timetable.exams'
import { lessonEntriesOn, mergeLessons } from './timetable.lessons'
import { entriesOfMine, entriesOn, upcomingOccurrences } from './timetable.model'

const WEDNESDAY = '2026-11-11'

describe('examEntriesOn', () => {
  it('makes an exam an entry on its own date, from its start for its duration, in its zone', () => {
    const [entry] = examEntriesOn([makeCalendarExam()], WEDNESDAY)
    expect(entry).toMatchObject({
      id: `${EXAM_ENTRY_PREFIX}${EXAM_ID}`,
      weekday: 3,
      startTime: '09:00',
      endTime: '10:30',
      startMinutes: 540,
      endMinutes: 630,
      timeZone: 'Asia/Riyadh',
      effectiveFrom: WEDNESDAY,
      effectiveTo: WEDNESDAY,
      room: null,
      teacher: null,
    })
    expect(entry!.class.code).toBe('PY-101-A')
    expect(entry!.lesson).toBeUndefined()
    expect(entry!.exam).toEqual({
      id: EXAM_ID,
      title: { ar: 'اختبار منتصف الفصل', en: 'Midterm exam' },
      type: 'midterm',
      status: 'scheduled',
      delivery: 'manual',
      startsAt: '2026-11-11T06:00:00.000Z',
      endsAt: '2026-11-11T07:30:00.000Z',
      durationMinutes: 90,
      closesAt: null,
    })
  })

  it('gives an exam without a duration the fallback length on the grid and keeps its duration unknown', () => {
    const [entry] = examEntriesOn([makeCalendarExam({ durationMinutes: null })], WEDNESDAY)
    expect(entry).toMatchObject({ startTime: '09:00', endTime: '10:00', endMinutes: 540 + EXAM_FALLBACK_MINUTES })
    expect(entry!.exam!.durationMinutes).toBeNull()
  })

  it('places an exam on the day it starts in its own zone, not the UTC day, and never an undated one', () => {
    // 22:30Z on Tuesday is 01:30 on Wednesday in Riyadh.
    const late = makeCalendarExam({ scheduledAt: '2026-11-10T22:30:00.000Z' })
    expect(examEntriesOn([late], WEDNESDAY).map((entry) => entry.startTime)).toEqual(['01:30'])
    expect(examEntriesOn([late], '2026-11-10')).toEqual([])
    expect(examEntriesOn([makeCalendarExam({ scheduledAt: null })], WEDNESDAY)).toEqual([])
  })

  it('folds one exam of two children into one entry naming both, as lessons do', () => {
    const other = { id: 'k-2', fullName: 'أحمد', displayName: null }
    const entries = examEntriesOn([makeCalendarExam({ relation: 'child' }), makeCalendarExam({ relation: 'child', student: other })], WEDNESDAY)
    expect(entries).toHaveLength(1)
    expect(entries[0]!.relations).toEqual([
      { relation: 'child', student: { id: STUDENT_ID, fullName: 'سارة الطالبة', displayName: null } },
      { relation: 'child', student: other },
    ])
  })

  it('keeps an online exam’s window end', () => {
    const online = makeCalendarExam({
      delivery: 'online',
      durationMinutes: 30,
      online: {
        closesAt: '2026-11-11T09:00:00.000Z',
        attemptsAllowed: 1,
        attemptsUsed: 0,
        questionCount: 5,
        resultsRelease: 'on_publish',
        revealAnswers: false,
        canStart: false,
        blocker: 'not_open_yet',
        inProgress: null,
        attempts: [],
        serverNow: '2026-11-11T05:00:00.000Z',
      },
    })
    const [entry] = examEntriesOn([online], WEDNESDAY)
    expect(entry).toMatchObject({ startTime: '09:00', endTime: '09:30' })
    expect(entry!.exam).toMatchObject({ delivery: 'online', closesAt: '2026-11-11T09:00:00.000Z' })
    // Its window outlasts one attempt, so its card and details show the start alone (the details name the closing).
    expect(examStartOnly(entry!.exam)).toBe(true)
  })

  it('shows a timed manual exam as a range and an exam without a duration by its start', () => {
    expect(examStartOnly(examEntriesOn([makeCalendarExam()], WEDNESDAY)[0]!.exam)).toBe(false)
    expect(examStartOnly(examEntriesOn([makeCalendarExam({ durationMinutes: null })], WEDNESDAY)[0]!.exam)).toBe(true)
    expect(examStartOnly(undefined)).toBe(false)
  })
})

describe('mergeExams', () => {
  it('sets an exam beside the weekly slot and the lesson of the same class, never in place of either, in time order', () => {
    const slot = entriesOn(entriesOfMine([makeMyItem({ weekday: 3, startTime: '09:00', endTime: '10:30' })]), WEDNESDAY)
    const lesson = lessonEntriesOn([makeCalendarLesson({ startsAt: '2026-11-11T05:00:00.000Z', endsAt: '2026-11-11T06:00:00.000Z' })], WEDNESDAY)
    const merged = mergeExams(mergeLessons(slot, lesson, WEDNESDAY), examEntriesOn([makeCalendarExam()], WEDNESDAY))
    expect(merged.map((entry) => (entry.exam ? 'exam' : entry.lesson ? 'lesson' : 'slot'))).toEqual(['lesson', 'slot', 'exam'])
  })
})

describe('upcomingOccurrences with exams', () => {
  const now = Date.parse('2026-11-11T05:00:00.000Z')
  const upcomingOf = (status: 'scheduled' | 'published') => upcomingOccurrences(new Map([[WEDNESDAY, examEntriesOn([makeCalendarExam({ status })], WEDNESDAY)]]), [WEDNESDAY], now, 5)

  it('lists a scheduled exam by its own instants', () => {
    expect(upcomingOf('scheduled').map((occurrence) => [occurrence.startsAt, occurrence.endsAt])).toEqual([[Date.parse('2026-11-11T06:00:00.000Z'), Date.parse('2026-11-11T07:30:00.000Z')]])
  })

  it('leaves out an exam whose results are published', () => {
    expect(upcomingOf('published')).toEqual([])
  })
})
