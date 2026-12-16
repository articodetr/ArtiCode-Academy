// CH-0458 (TEST-409) — the pure rules of the public diplomas: availability and the enroll state from the batches (the
// course rule), the card's pill key, the totals, the badges and the paths a visitor follows.
import { describe, expect, it } from 'vitest'
import { makePublicDiploma, makePublicDiplomaCourse } from '../test/publicDiplomas'
import {
  diplomaAvailabilityKey,
  diplomaAvailabilityOf,
  diplomaBadgesOf,
  diplomaEnrollStateOf,
  diplomaHoursOf,
  diplomaJoinPath,
  diplomaLessonsOf,
  publicDiplomaPath,
  visitorDiplomaRegisterPath,
  visitorDiplomaSignInPath,
} from './publicDiplomas.view'

const t = (key: string, options?: Record<string, unknown>) => (options && 'count' in options ? `${key}:${String(options.count)}` : key)

describe('publicDiplomas.view', () => {
  it('reads the batches as a course reads its classes', () => {
    expect(diplomaAvailabilityOf(makePublicDiploma())).toBe('available')
    expect(diplomaEnrollStateOf(makePublicDiploma())).toBe('enrollable')
    expect(diplomaAvailabilityOf(makePublicDiploma({ hasFreeSeat: false }))).toBe('full')
    expect(diplomaEnrollStateOf(makePublicDiploma({ hasFreeSeat: false }))).toBe('class_full')
    expect(diplomaAvailabilityOf(makePublicDiploma({ openBatches: 0, hasFreeSeat: false }))).toBe('closed')
    expect(diplomaEnrollStateOf(makePublicDiploma({ openBatches: 0, hasFreeSeat: false }))).toBe('not_open')
    // A paid diploma without a usable price never reads as free nor as open: the server folds the price into
    // `hasFreeSeat` (API-405, as API-236 does for a course), so its batch's free seat does not count.
    const unpriced = makePublicDiploma({ pricing: 'paid', price: null, hasFreeSeat: false })
    expect(diplomaAvailabilityOf(unpriced)).toBe('priceUnavailable')
    expect(diplomaEnrollStateOf(unpriced)).toBe('price_unavailable')
    expect(diplomaEnrollStateOf(makePublicDiploma({ pricing: 'paid', price: { amount: 500, currency: 'USD' } }))).toBe('enrollable')
  })

  it('words a card with no batch open as «قريبًا», the page as «لا دفعة مفتوحة»', () => {
    expect(diplomaAvailabilityKey('closed', true)).toBe('diplomas.public.card.comingSoon')
    expect(diplomaAvailabilityKey('closed', false)).toBe('diplomas.public.card.closed')
    expect(diplomaAvailabilityKey('available', true)).toBe('diplomas.public.card.available')
    expect(diplomaAvailabilityKey('full', false)).toBe('diplomas.public.card.full')
  })

  it('sums the lessons and the stated hours of the courses, and badges the diploma', () => {
    const diploma = makePublicDiploma()
    expect(diplomaLessonsOf(diploma)).toBe(10)
    expect(diplomaHoursOf(diploma)).toBe(22)
    expect(diplomaBadgesOf(diploma, t)).toEqual([
      { key: 'type', text: 'diplomas.public.card.type' },
      { key: 'subject', text: 'diplomas.coursesCount:2' },
      { key: 'duration', text: 'publicCatalog.card.hours:22' },
    ])
    // No course states its hours: no duration badge.
    const unknown = makePublicDiploma({ courses: [makePublicDiplomaCourse({ durationHours: null })] })
    expect(diplomaHoursOf(unknown)).toBe(0)
    expect(diplomaBadgesOf(unknown, t).map((badge) => badge.key)).toEqual(['type', 'subject'])
  })

  it('leads a visitor on to the signed-in diploma page through the sign-in or a new account', () => {
    expect(publicDiplomaPath('a/b')).toBe('/explore/diplomas/a%2Fb')
    expect(diplomaJoinPath('d1')).toBe('/catalog/diplomas/d1')
    expect(visitorDiplomaSignInPath('d1')).toBe(`/login?returnTo=${encodeURIComponent('/catalog/diplomas/d1')}`)
    expect(visitorDiplomaRegisterPath('d1')).toBe(`/register?returnTo=${encodeURIComponent('/catalog/diplomas/d1')}`)
  })
})
