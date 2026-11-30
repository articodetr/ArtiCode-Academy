import { describe, expect, it } from 'vitest'
import { ApiError } from '../api/client'
import { NOTIFICATION_CATEGORIES } from '../api/notifications'
import { ar } from '../i18n/ar'
import { buildAnnouncementInput, initialAnnouncementValues, textProblem } from './announcements.form'
import { describeNotificationsFailure } from './notifications.errors'
import { categoriesFor, notificationLink, planPreferencesSave, switchesOf } from './notifications.view'
import { makePreferences } from '../test/notifications'

describe('notifications rules', () => {
  it('follows only paths of this app', () => {
    expect(notificationLink({ link: '/my-invoices' })).toBe('/my-invoices')
    expect(notificationLink({ link: '//evil.example' })).toBeNull()
    expect(notificationLink({ link: 'https://evil.example' })).toBeNull()
    expect(notificationLink({})).toBeNull()
    // MOD-21: an older notification about a course's lessons opens «دوراتي»; one about the school opens «مدرستي».
    expect(notificationLink({ link: '/my-school' }, 'curriculum.lessons_published')).toBe('/my-classes')
    expect(notificationLink({ link: '/my-school' }, 'school.lessons_published')).toBe('/my-school')
    expect(notificationLink({ link: '/my-courses' }, 'curriculum.lessons_published')).toBe('/my-courses')
  })

  it('offers every category but «assignments» to a viewer whose only role key is teacher (2026-11-26)', () => {
    expect(categoriesFor(['teacher'])).toEqual(['lessons', 'exams', 'grades', 'finance', 'announcements', 'enrollments'])
    for (const roles of [['teacher', 'guardian'], ['teacher', 'student'], ['academy_admin', 'teacher'], ['student'], ['staff'], []]) {
      expect(categoriesFor(roles)).toEqual([...NOTIFICATION_CATEGORIES])
    }
  })

  it('plans one PUT of the seven switches (MOD-19 added enrollments) only when one changed', () => {
    const saved = switchesOf(makePreferences())
    expect(planPreferencesSave(saved, { ...saved })).toBeNull()
    expect(planPreferencesSave(saved, { ...saved, exams: false })).toHaveLength(7)
  })

  it('builds the academy audience in the server order and counts code points', () => {
    const input = buildAnnouncementInput({ ...initialAnnouncementValues(), kind: 'academy', roleKeys: ['staff', 'student'], title: ' t ', body: ' b ' })
    expect(input).toEqual({ audience: { kind: 'academy', roleKeys: ['student', 'staff'] }, title: 't', body: 'b', sendEmail: false })
    expect(textProblem('  ', 5)).toBe('required')
    expect(textProblem('❤️❤️❤️', 5)).toBe('max')
  })

  it('names the problems of audience_invalid and points at the field', () => {
    const error = new ApiError(400, 'bad', { code: 'audience_invalid', problems: ['role_keys_required'] })
    const failure = describeNotificationsFailure(error, (key) => (key.endsWith('role_keys_required') ? ar.notifications.errors.audienceProblems.role_keys_required : key))
    expect(failure).toEqual({ key: 'notifications.errors.audience_invalid', params: { list: 'لم يُختر دور' }, field: 'roleKeys' })
  })
})
