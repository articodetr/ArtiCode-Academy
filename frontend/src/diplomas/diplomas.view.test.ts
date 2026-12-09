import { describe, expect, it } from 'vitest'
import { ApiError } from '../api/client'
import { makeDiplomaDetail } from '../test/diplomas'
import { diplomaFailureKey, diplomaPhotoOf, isDiplomaGone, mayOpenDiplomas, moveCourse, planDiplomaPatch, progressPercent, sameOrder, studyPath, transcriptPath } from './diplomas.view'

const apiError = (status: number, code?: string) => new ApiError(status, 'x', code ? { code } : undefined)

describe('diplomas.view (TSK-098)', () => {
  it('opens the office page to any of the three keys', () => {
    expect(mayOpenDiplomas((key) => key === 'enrollments.manage')).toBe(true)
    expect(mayOpenDiplomas((key) => key === 'classes.manage')).toBe(true)
    expect(mayOpenDiplomas((key) => key === 'courses.read')).toBe(false)
  })

  it('names a known code, a refusal, a server failure and a network failure', () => {
    expect(diplomaFailureKey(apiError(409, 'payment_required'))).toBe('diplomas.errors.payment_required')
    expect(diplomaFailureKey(apiError(403))).toBe('diplomas.errors.permission_denied')
    expect(diplomaFailureKey(apiError(500, 'boom'))).toBe('diplomas.errors.server')
    expect(diplomaFailureKey(new TypeError('offline'))).toBe('diplomas.errors.network')
    expect(isDiplomaGone(apiError(404))).toBe(true)
    expect(isDiplomaGone(apiError(409))).toBe(false)
  })

  it('moves a course one place and keeps the list at an edge', () => {
    expect(moveCourse(['a', 'b', 'c'], 1, -1)).toEqual(['b', 'a', 'c'])
    expect(moveCourse(['a', 'b', 'c'], 2, 1)).toEqual(['a', 'b', 'c'])
    expect(sameOrder(['a', 'b'], ['a', 'b'])).toBe(true)
    expect(sameOrder(['a', 'b'], ['b', 'a'])).toBe(false)
  })

  it('computes the progress bar, the study path and the transcript path', () => {
    expect(progressPercent(1, 3)).toBe(33)
    expect(progressPercent(0, 0)).toBe(0)
    expect(studyPath('c 1', 'k')).toBe('/learn/c%201')
    expect(studyPath('c1', null)).toBeNull()
    expect(transcriptPath('e1')).toBe('/diploma-transcript/e1')
  })

  it('sends the smallest PATCH and nothing when nothing changed', () => {
    const diploma = makeDiplomaDetail({ description: { ar: 'وصف' } })
    const same = { name: diploma.name.ar, description: 'وصف', sequential: true }
    expect(planDiplomaPatch(diploma, same, false)).toBeNull()
    expect(planDiplomaPatch(diploma, { ...same, sequential: false, description: ' ' }, false)).toEqual({ sequential: false, description: null })
    // The fee plan travels only for a holder of fee_plans.manage.
    expect(planDiplomaPatch(diploma, { ...same, feePlanId: 'p1' }, false)).toBeNull()
    expect(planDiplomaPatch(diploma, { ...same, feePlanId: 'p1' }, true)).toEqual({ enrollmentFeePlanId: 'p1' })
  })

  it('takes the diploma’s own photo, else the first photo of its courses, else none', () => {
    const course = (coverImageUrl: string | null) => ({ coverImageUrl })
    expect(diplomaPhotoOf({ coverImageUrl: 'https://img.example/d.jpg', courses: [course('https://img.example/c.jpg')] })).toBe('https://img.example/d.jpg')
    expect(diplomaPhotoOf({ coverImageUrl: null, courses: [course(null), course('https://img.example/c2.jpg')] })).toBe('https://img.example/c2.jpg')
    // An address the page may not load (javascript:) is never used.
    expect(diplomaPhotoOf({ coverImageUrl: 'javascript:alert(1)', courses: [course(null)] })).toBeNull()
    expect(diplomaPhotoOf({ coverImageUrl: null, courses: [] })).toBeNull()
  })
})
