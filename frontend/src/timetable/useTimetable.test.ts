import { act, renderHook, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { ApiError } from '../api/client'
import { jsonResponse, mockFetch } from '../test/http'
import {
  EXAM_ID,
  LESSON_ID,
  SLOT_ID,
  makeAcademySchedule,
  makeCalendarExam,
  makeCalendarExams,
  makeCalendarLesson,
  makeCalendarLessons,
  makeMyItem,
  makeMySchedule,
  makeSlot,
} from '../test/timetable'
import { EXAM_ENTRY_PREFIX } from './timetable.exams'
import { requestKey, useTimetable } from './useTimetable'

/** «My lessons» (J-F65) and «my exams» (CH-0402): the two lists a date of «my schedule» reads beside API-091. */
const isLessons = (raw: string) => ['/api/me/lessons', '/api/me/exams'].includes(new URL(raw, 'http://localhost').pathname)
const noLessons = () => jsonResponse(200, makeCalendarLessons())

/** Records the timetable readings; «my lessons» and «my exams» answer nothing unless a test says otherwise. */
function record(handler: (url: URL) => Response | Promise<Response>) {
  const calls: string[] = []
  mockFetch((raw) => {
    if (isLessons(raw)) return noLessons()
    const url = new URL(raw, 'http://localhost')
    calls.push(`${url.pathname}${url.search}`)
    return handler(url)
  })
  return calls
}

/** A response the test sends when it chooses (the TS lib is ES2023: no `Promise.withResolvers`). */
function deferred() {
  let resolve: (response: Response) => void = () => {}
  const promise = new Promise<Response>((settle) => {
    resolve = settle
  })
  return { promise, resolve }
}

const SUNDAY = '2026-11-08'
const MONDAY = '2026-11-09'
const TUESDAY = '2026-11-10'
const minePath = (on: string) => `/api/me/schedule?on=${on}`

describe('useTimetable', () => {
  it('reads the academy schedule once per shown date with that date, its weekday and the filters', async () => {
    const calls = record((url) =>
      jsonResponse(200, makeAcademySchedule(url.searchParams.get('weekday') === '0' ? [makeSlot(), makeSlot({ id: 'early', startTime: '08:00', endTime: '09:00' })] : [], url.searchParams.get('on')!)),
    )
    const dates = [SUNDAY, MONDAY]
    const { result } = renderHook(() => useTimetable('academy', { roomId: 'r-1', branchId: 'none' }, dates, true))
    await waitFor(() => expect(result.current.pending.size).toBe(0))
    expect(calls).toEqual([`/api/schedule?on=${SUNDAY}&branchId=none&roomId=r-1&weekday=0`, `/api/schedule?on=${MONDAY}&branchId=none&roomId=r-1&weekday=1`])
    expect(result.current.byDate.get(SUNDAY)!.map((entry) => entry.id)).toEqual(['early', SLOT_ID])
    expect(result.current.byDate.get(MONDAY)).toEqual([])
    expect(result.current.failed).toBe(false)
  })

  it('asks nothing for a date that the weekday filter excludes', async () => {
    const calls = record((url) => jsonResponse(200, makeAcademySchedule([], url.searchParams.get('on')!)))
    const dates = [SUNDAY, MONDAY]
    const { result } = renderHook(() => useTimetable('academy', { weekday: 1 }, dates, true))
    await waitFor(() => expect(result.current.pending.size).toBe(0))
    expect(calls).toEqual([`/api/schedule?on=${MONDAY}&weekday=1`])
    expect(result.current.byDate.get(SUNDAY)).toEqual([])
  })

  it('reads «my schedule» once per date, keeps that weekday’s slots and folds the relations of one slot into one entry', async () => {
    const calls = record((url) =>
      jsonResponse(
        200,
        makeMySchedule(
          [
            makeMyItem({ relation: 'self' }),
            makeMyItem({ relation: 'child', student: { id: 'k-1', fullName: 'أحمد', displayName: null } }),
            makeMyItem({ id: 'tuesday', weekday: 2, relation: 'teacher', student: null }),
          ],
          url.searchParams.get('on')!,
        ),
      ),
    )
    const dates = [SUNDAY, MONDAY]
    const { result } = renderHook(() => useTimetable('mine', { roomId: 'ignored' }, dates, true))
    await waitFor(() => expect(result.current.pending.size).toBe(0))
    expect(calls).toEqual([`/api/me/schedule?on=${SUNDAY}`, `/api/me/schedule?on=${MONDAY}`])
    const sunday = result.current.byDate.get(SUNDAY)!
    expect(sunday).toHaveLength(1)
    expect(sunday[0]!.relations.map((relation) => relation.relation)).toEqual(['self', 'child'])
    expect(result.current.byDate.get(MONDAY)).toEqual([])
  })

  it('never calls the server while disabled, keeps answers, reports a failure and reads again on reload', async () => {
    let failing = true
    const calls = record((url) =>
      failing
        ? jsonResponse(403, { statusCode: 403, code: 'permission_denied', message: 'Missing permission', missing: ['schedule.manage', 'classes.manage'] })
        : jsonResponse(200, makeAcademySchedule([makeSlot()], url.searchParams.get('on')!)),
    )
    const dates = [SUNDAY]
    const { result, rerender } = renderHook(({ enabled }) => useTimetable('academy', {}, dates, enabled), { initialProps: { enabled: false } })
    expect(result.current.pending.size).toBe(0)
    expect(calls).toHaveLength(0)

    rerender({ enabled: true })
    await waitFor(() => expect(result.current.failed).toBe(true))
    expect(result.current.error).toBeInstanceOf(ApiError)
    expect((result.current.error as ApiError).status).toBe(403)
    rerender({ enabled: true })
    expect(calls).toHaveLength(1)

    failing = false
    act(() => result.current.reload())
    // The failure is forgotten at once; the date is pending until the new answer lands.
    expect(result.current.failed).toBe(false)
    expect(result.current.pending.has(SUNDAY)).toBe(true)
    await waitFor(() => expect(result.current.byDate.get(SUNDAY)).toHaveLength(1))
    expect(result.current.pending.size).toBe(0)
    expect(calls).toHaveLength(2)
  })

  it('keys every request by the path it asks for, so the same request is never sent twice', () => {
    expect(requestKey('mine', { roomId: 'r' }, SUNDAY)).toBe(`mine|/api/me/schedule?on=${SUNDAY}`)
    expect(requestKey('academy', { roomId: 'r' }, SUNDAY)).toBe(`academy|/api/schedule?on=${SUNDAY}&roomId=r&weekday=0`)
    expect(requestKey('academy', {}, SUNDAY)).not.toBe(requestKey('academy', {}, MONDAY))
    expect(requestKey('academy', { roomId: 'r' }, SUNDAY)).not.toBe(requestKey('academy', { classId: 'r' }, SUNDAY))
    // A weekday filter naming the date's own weekday asks exactly the unfiltered request; another weekday asks nothing.
    expect(requestKey('academy', { weekday: 0 }, SUNDAY)).toBe(requestKey('academy', {}, SUNDAY))
    expect(requestKey('academy', { weekday: 1, roomId: 'r' }, SUNDAY)).toBe(`academy|skip|${SUNDAY}`)
  })

  it('does not ask again when a weekday filter names a date already read', async () => {
    const calls = record((url) => jsonResponse(200, makeAcademySchedule([], url.searchParams.get('on')!)))
    const dates = [SUNDAY, MONDAY]
    const { result, rerender } = renderHook(({ weekday }) => useTimetable('academy', { weekday }, dates, true), { initialProps: { weekday: undefined as number | undefined } })
    await waitFor(() => expect(result.current.pending.size).toBe(0))
    rerender({ weekday: 0 })
    expect(result.current.pending.size).toBe(0)
    expect(calls).toEqual([`/api/schedule?on=${SUNDAY}&weekday=0`, `/api/schedule?on=${MONDAY}&weekday=1`])
  })

  // ---- J-F18: the owner's notes 3 and 6 on PR #46 ----------------------------

  it('pins each date the moment its answer arrives — a slow date never holds the others back — and asks every date once', async () => {
    const slowSunday = deferred()
    const calls = record((url) => (url.searchParams.get('on') === SUNDAY ? slowSunday.promise : jsonResponse(200, makeAcademySchedule([], url.searchParams.get('on')!))))
    const dates = [SUNDAY, MONDAY, TUESDAY]
    const { result } = renderHook(() => useTimetable('academy', {}, dates, true))

    // Monday and Tuesday are shown while Sunday is still on its way.
    await waitFor(() => expect([...result.current.pending]).toEqual([SUNDAY]))
    expect(result.current.byDate.get(MONDAY)).toEqual([])
    expect(result.current.byDate.get(TUESDAY)).toEqual([])
    expect(result.current.byDate.has(SUNDAY)).toBe(false)

    slowSunday.resolve(jsonResponse(200, makeAcademySchedule([makeSlot()], SUNDAY)))
    await waitFor(() => expect(result.current.pending.size).toBe(0))
    expect(result.current.byDate.get(SUNDAY)!.map((entry) => entry.id)).toEqual([SLOT_ID])
    // The answers landing one by one never aborted or repeated a running request.
    expect(calls).toEqual([SUNDAY, MONDAY, TUESDAY].map((on, weekday) => `/api/schedule?on=${on}&weekday=${weekday}`))
  })

  it('aborts the requests new inputs no longer ask and keeps running the ones they still ask, so nothing is sent twice', async () => {
    const calls: string[] = []
    const answers = new Map<string, ReturnType<typeof deferred>>()
    const signals = new Map<string, AbortSignal | null | undefined>()
    mockFetch((raw, init) => {
      if (isLessons(raw)) return noLessons()
      const on = new URL(raw, 'http://localhost').searchParams.get('on')!
      calls.push(on)
      signals.set(on, init?.signal)
      const answer = deferred()
      answers.set(on, answer)
      return answer.promise
    })
    const { result, rerender } = renderHook(({ dates }) => useTimetable('mine', {}, dates, true), { initialProps: { dates: [SUNDAY, MONDAY] } })
    await waitFor(() => expect(calls).toEqual([SUNDAY, MONDAY]))

    // Another set of dates that still shows Sunday (like the upcoming days when the week moves).
    rerender({ dates: [SUNDAY, TUESDAY] })
    await waitFor(() => expect(calls).toEqual([SUNDAY, MONDAY, TUESDAY]))
    expect(signals.get(MONDAY)?.aborted).toBe(true)
    expect(signals.get(SUNDAY)?.aborted).toBe(false)

    answers.get(SUNDAY)!.resolve(jsonResponse(200, makeMySchedule([makeMyItem()], SUNDAY)))
    answers.get(TUESDAY)!.resolve(jsonResponse(200, makeMySchedule([], TUESDAY)))
    await waitFor(() => expect(result.current.pending.size).toBe(0))
    expect(result.current.byDate.get(SUNDAY)).toHaveLength(1)
    expect(result.current.byDate.get(TUESDAY)).toEqual([])
    expect(calls).toEqual([SUNDAY, MONDAY, TUESDAY])
  })

  it('asks a failed date again once the inputs change — and only then, never in a loop', async () => {
    let failing = true
    const calls = record((url) =>
      failing && url.searchParams.get('on') === SUNDAY
        ? jsonResponse(503, { statusCode: 503, message: 'Service Unavailable' })
        : jsonResponse(200, makeMySchedule([makeMyItem()], url.searchParams.get('on')!)),
    )
    const { result, rerender } = renderHook(({ dates }) => useTimetable('mine', {}, dates, true), { initialProps: { dates: [SUNDAY] } })
    await waitFor(() => expect(result.current.failed).toBe(true))
    expect((result.current.error as ApiError).status).toBe(503)
    // Same inputs: the failure stays, nothing is asked again.
    rerender({ dates: [SUNDAY] })
    expect(result.current.failed).toBe(true)
    expect(calls).toEqual([minePath(SUNDAY)])

    // New inputs that still show Sunday: the failure is forgotten in the same render and Sunday is asked again.
    failing = false
    rerender({ dates: [SUNDAY, MONDAY] })
    expect(result.current.failed).toBe(false)
    expect(result.current.pending.has(SUNDAY)).toBe(true)
    await waitFor(() => expect(result.current.pending.size).toBe(0))
    expect(result.current.byDate.get(SUNDAY)).toHaveLength(1)
    expect(calls).toEqual([minePath(SUNDAY), minePath(SUNDAY), minePath(MONDAY)])
  })

  // ---- J-F65 (KI-064): the learner's real lessons -----------------------------

  it('adds the caller’s lessons to a date of «my schedule», through every page of API-101', async () => {
    const TUESDAY_LESSON = makeCalendarLesson()
    const second = makeCalendarLesson({ id: 'second', startsAt: '2026-11-10T11:00:00.000Z', endsAt: '2026-11-10T12:00:00.000Z' })
    const lessonCalls: URL[] = []
    mockFetch((raw) => {
      const url = new URL(raw, 'http://localhost')
      if (url.pathname === '/api/me/schedule') return jsonResponse(200, makeMySchedule([], url.searchParams.get('on')!))
      if (url.pathname === '/api/me/exams') return jsonResponse(200, makeCalendarExams())
      lessonCalls.push(url)
      return jsonResponse(200, url.searchParams.get('cursor') ? makeCalendarLessons([second]) : makeCalendarLessons([TUESDAY_LESSON], 'next-page'))
    })
    const dates = [TUESDAY]
    const { result } = renderHook(() => useTimetable('mine', {}, dates, true))
    await waitFor(() => expect(result.current.pending.size).toBe(0))
    expect(result.current.byDate.get(TUESDAY)!.map((entry) => entry.id)).toEqual([LESSON_ID, 'second'])
    expect(lessonCalls.map((url) => url.searchParams.get('cursor'))).toEqual([null, 'next-page'])
    expect(lessonCalls[0]!.searchParams.get('from')).toBe('2026-11-09T10:00:00.000Z')
    expect(lessonCalls[0]!.searchParams.get('to')).toBe('2026-11-11T12:00:00.000Z')
  })

  it('fails the date when the lessons cannot be read: an empty day is never a guess', async () => {
    mockFetch((raw) => {
      const url = new URL(raw, 'http://localhost')
      if (url.pathname === '/api/me/schedule') return jsonResponse(200, makeMySchedule([], url.searchParams.get('on')!))
      if (url.pathname === '/api/me/exams') return jsonResponse(200, makeCalendarExams())
      return jsonResponse(500, { statusCode: 500, message: 'Internal server error' })
    })
    const dates = [TUESDAY]
    const { result } = renderHook(() => useTimetable('mine', {}, dates, true))
    await waitFor(() => expect(result.current.failed).toBe(true))
    expect(result.current.byDate.has(TUESDAY)).toBe(false)
  })

  // ---- CH-0402: the learner's scheduled exams ----------------------------------

  it('adds the caller’s exams to a date of «my schedule» in the lessons’ window, through every page of API-121', async () => {
    const WEDNESDAY = '2026-11-11'
    const second = makeCalendarExam({ id: 'second', scheduledAt: '2026-11-11T10:00:00.000Z', durationMinutes: null })
    // An exam of the window that starts on another day in its zone (Thursday 01:00 in Riyadh) is not Wednesday's.
    const nextDay = makeCalendarExam({ id: 'next-day', scheduledAt: '2026-11-11T22:00:00.000Z' })
    const examCalls: URL[] = []
    mockFetch((raw) => {
      const url = new URL(raw, 'http://localhost')
      if (url.pathname === '/api/me/schedule') return jsonResponse(200, makeMySchedule([], url.searchParams.get('on')!))
      if (url.pathname === '/api/me/lessons') return jsonResponse(200, makeCalendarLessons())
      examCalls.push(url)
      return jsonResponse(200, url.searchParams.get('cursor') ? makeCalendarExams([second, nextDay]) : makeCalendarExams([makeCalendarExam()], 'next-page'))
    })
    const dates = [WEDNESDAY]
    const { result } = renderHook(() => useTimetable('mine', {}, dates, true))
    await waitFor(() => expect(result.current.pending.size).toBe(0))
    const entries = result.current.byDate.get(WEDNESDAY)!
    expect(entries.map((entry) => entry.id)).toEqual([`${EXAM_ENTRY_PREFIX}${EXAM_ID}`, `${EXAM_ENTRY_PREFIX}second`])
    expect(entries[0]).toMatchObject({ startTime: '09:00', endTime: '10:30', timeZone: 'Asia/Riyadh' })
    expect(entries[1]!.exam).toMatchObject({ id: 'second', durationMinutes: null })
    expect(examCalls.map((url) => url.searchParams.get('cursor'))).toEqual([null, 'next-page'])
    expect(examCalls[0]!.searchParams.get('from')).toBe('2026-11-10T10:00:00.000Z')
    expect(examCalls[0]!.searchParams.get('to')).toBe('2026-11-12T12:00:00.000Z')
    expect(examCalls[0]!.searchParams.get('order')).toBe('asc')
  })

  it('fails the date when the exams cannot be read, and a reload asks the schedule, the lessons and the exams again', async () => {
    let failing = true
    const paths: string[] = []
    mockFetch((raw) => {
      const url = new URL(raw, 'http://localhost')
      paths.push(url.pathname)
      if (url.pathname === '/api/me/schedule') return jsonResponse(200, makeMySchedule([], url.searchParams.get('on')!))
      if (url.pathname === '/api/me/lessons') return jsonResponse(200, makeCalendarLessons())
      if (failing) return jsonResponse(500, { statusCode: 500, message: 'Internal server error' })
      return jsonResponse(200, makeCalendarExams([makeCalendarExam({ scheduledAt: '2026-11-10T06:00:00.000Z' })]))
    })
    const dates = [TUESDAY]
    const { result } = renderHook(() => useTimetable('mine', {}, dates, true))
    await waitFor(() => expect(result.current.failed).toBe(true))
    expect(result.current.byDate.has(TUESDAY)).toBe(false)

    failing = false
    act(() => result.current.reload())
    await waitFor(() => expect(result.current.byDate.get(TUESDAY)).toHaveLength(1))
    expect(result.current.byDate.get(TUESDAY)![0]!.exam?.id).toBe(EXAM_ID)
    expect([...paths].sort()).toEqual(['/api/me/exams', '/api/me/exams', '/api/me/lessons', '/api/me/lessons', '/api/me/schedule', '/api/me/schedule'])
  })

  it('never reads the lessons or the exams for the academy schedule', async () => {
    const paths: string[] = []
    mockFetch((raw) => {
      const url = new URL(raw, 'http://localhost')
      paths.push(url.pathname)
      return jsonResponse(200, makeAcademySchedule([], url.searchParams.get('on')!))
    })
    const dates = [TUESDAY]
    const { result } = renderHook(() => useTimetable('academy', {}, dates, true))
    await waitFor(() => expect(result.current.pending.size).toBe(0))
    expect(paths).toEqual(['/api/schedule'])
  })

  // ---- J-F22: the owner's note 1 on PR #65 ------------------------------------

  it('asks a date that keeps failing exactly once more when the inputs change — then keeps the failure, never in a loop', async () => {
    const calls = record((url) =>
      url.searchParams.get('on') === SUNDAY
        ? jsonResponse(503, { statusCode: 503, message: 'Service Unavailable' })
        : jsonResponse(200, makeMySchedule([makeMyItem({ weekday: 1 })], url.searchParams.get('on')!)),
    )
    const { result, rerender } = renderHook(({ dates }) => useTimetable('mine', {}, dates, true), { initialProps: { dates: [SUNDAY] } })
    await waitFor(() => expect(result.current.failed).toBe(true))

    // New inputs that still show Sunday: asked again once — and it fails again.
    rerender({ dates: [SUNDAY, MONDAY] })
    expect(result.current.failed).toBe(false)
    await waitFor(() => expect(result.current.failed).toBe(true))
    await waitFor(() => expect(result.current.pending.size).toBe(0))
    expect(result.current.byDate.get(MONDAY)).toHaveLength(1)

    // Renders and time pass under the same inputs: nothing is asked again.
    rerender({ dates: [SUNDAY, MONDAY] })
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50))
    })
    expect(result.current.failed).toBe(true)
    expect((result.current.error as ApiError).status).toBe(503)
    expect(calls).toEqual([minePath(SUNDAY), minePath(SUNDAY), minePath(MONDAY)])
  })

  // ---- CH-0297: the «upcoming» panel showed another date's failure ------------

  it('names the dates that failed, so a view of some of the dates reports only its own failures', async () => {
    record((url) =>
      url.searchParams.get('on') === MONDAY
        ? jsonResponse(500, { statusCode: 500, message: 'Internal server error' })
        : jsonResponse(200, makeMySchedule([makeMyItem()], url.searchParams.get('on')!)),
    )
    const dates = [SUNDAY, MONDAY, TUESDAY]
    const { result } = renderHook(() => useTimetable('mine', {}, dates, true))
    await waitFor(() => expect(result.current.pending.size).toBe(0))
    expect([...result.current.failedDates.keys()]).toEqual([MONDAY])
    // Each failed date carries its own failure (KI-120: the grid's alert words a failure of its own dates).
    expect((result.current.failedDates.get(MONDAY) as ApiError).status).toBe(500)
    expect(result.current.failed).toBe(true)
    expect((result.current.error as ApiError).status).toBe(500)
    expect(result.current.byDate.get(SUNDAY)).toHaveLength(1)
    expect(result.current.byDate.get(TUESDAY)).toEqual([])

    // A reload forgets the failure with the rest; Monday, asked again, fails again.
    act(() => result.current.reload())
    expect(result.current.failedDates.size).toBe(0)
    await waitFor(() => expect([...result.current.failedDates.keys()]).toEqual([MONDAY]))
  })

  it('aborts a request still running on reload, asks again and ignores the late answer of the old one', async () => {
    const calls: string[] = []
    const answers: Array<ReturnType<typeof deferred>> = []
    const signals: Array<AbortSignal | null | undefined> = []
    mockFetch((raw, init) => {
      if (isLessons(raw)) return noLessons()
      calls.push(new URL(raw, 'http://localhost').searchParams.get('on')!)
      signals.push(init?.signal)
      const answer = deferred()
      answers.push(answer)
      return answer.promise
    })
    const dates = [SUNDAY]
    const { result } = renderHook(() => useTimetable('mine', {}, dates, true))
    await waitFor(() => expect(calls).toEqual([SUNDAY]))

    // The reload belongs to a new round: the running request of the old round is aborted and Sunday asked again.
    act(() => result.current.reload())
    await waitFor(() => expect(calls).toEqual([SUNDAY, SUNDAY]))
    expect(signals[0]?.aborted).toBe(true)
    expect(signals[1]?.aborted).toBe(false)

    // The new answer is shown; the old one, landing late, changes nothing.
    answers[1]!.resolve(jsonResponse(200, makeMySchedule([makeMyItem()], SUNDAY)))
    await waitFor(() => expect(result.current.byDate.get(SUNDAY)).toHaveLength(1))
    answers[0]!.resolve(jsonResponse(200, makeMySchedule([makeMyItem(), makeMyItem({ id: 'stale', startTime: '12:00', endTime: '13:00' })], SUNDAY)))
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50))
    })
    expect(result.current.byDate.get(SUNDAY)).toHaveLength(1)
    expect(result.current.pending.size).toBe(0)
    expect(calls).toEqual([SUNDAY, SUNDAY])
  })
})
