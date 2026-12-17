// The quick actions of the admin home (J-F59, the «Admin Dashboard Modern Redesign» spec): large cards that open an
// existing page, each shown only to a viewer the page itself would serve — the menu's own gate (`canAccess()` of
// layout/navigation.ts, the keys the server enforces) plus, for an action that creates, the key that shows that page's
// own «add» button (no «add» card for a read-only viewer). Every destination is an existing route; the creation links
// (`?create=`) open the existing creation forms (common/useCreateFromLink.ts). The server stays the boundary.
import {
  BookTwoTone,
  CalendarTwoTone,
  CarryOutTwoTone,
  ContactsTwoTone,
  CreditCardTwoTone,
  FileTextTwoTone,
  IdcardTwoTone,
  InteractionTwoTone,
  PlayCircleTwoTone,
  ReconciliationTwoTone,
  SafetyCertificateTwoTone,
} from '@ant-design/icons'
import { CREATE_COURSE, createLink } from '../../common/useCreateFromLink'
import { showsEntry } from '../../layout/navigation'
import type { NavViewer } from '../../layout/navigation'
import { paymentsViewOf } from '../../payments/payments.format'

export const QUICK_ACTION_KEYS = [
  'addStudent',
  'addTeacher',
  'createCourse',
  'assignTeacher',
  'lessons',
  'schedule',
  'enrollmentRequests',
  'assignments',
  'exams',
  'payments',
  'certificates',
] as const
export type QuickActionKey = (typeof QUICK_ACTION_KEYS)[number]

/** Every action icon is a two-tone antd icon, drawn in the identity's red over a pale red (admin.tones.ts). */
export type QuickActionIcon = typeof IdcardTwoTone

export interface QuickAction {
  key: QuickActionKey
  /** The page it opens (an existing route, with `?create=` for a creation form). */
  to: string
  icon: QuickActionIcon
}

type HasPermission = (key: string) => boolean

interface QuickActionRule extends QuickAction {
  allowed: (viewer: NavViewer, has: HasPermission) => boolean
}

const RULES: readonly QuickActionRule[] = [
  // /users needs users.read (the menu's gate); creating needs users.create — the page's add button (API-014).
  { key: 'addStudent', to: createLink('/users', 'student'), icon: IdcardTwoTone, allowed: (viewer, has) => showsEntry(viewer, 'users') && has('users.create') },
  { key: 'addTeacher', to: createLink('/users', 'teacher'), icon: ContactsTwoTone, allowed: (viewer, has) => showsEntry(viewer, 'users') && has('users.create') },
  // /courses needs courses.read; creating needs courses.manage (API-044).
  { key: 'createCourse', to: createLink('/courses', CREATE_COURSE), icon: BookTwoTone, allowed: (viewer, has) => showsEntry(viewer, 'courses') && has('courses.manage') },
  // No «classes» card since 2026-11-26: classes are an internal mechanism, not a section of the interface. A course's
  // teachers are assigned from its drawer on /courses (its teachers tab writes its classes' teachers — API-056, which
  // needs classes.teachers.assign, and the classes are read with classes.read).
  { key: 'assignTeacher', to: '/courses', icon: InteractionTwoTone, allowed: (viewer, has) => showsEntry(viewer, 'courses') && has('classes.teachers.assign') && has('classes.read') },
  { key: 'lessons', to: '/lessons', icon: PlayCircleTwoTone, allowed: (viewer) => showsEntry(viewer, 'lessons') },
  { key: 'schedule', to: '/schedule', icon: CalendarTwoTone, allowed: (viewer) => showsEntry(viewer, 'schedule') },
  { key: 'enrollmentRequests', to: '/enrollment-requests', icon: ReconciliationTwoTone, allowed: (viewer) => showsEntry(viewer, 'enrollmentRequests') },
  { key: 'assignments', to: '/assignments', icon: FileTextTwoTone, allowed: (viewer) => showsEntry(viewer, 'assignments') },
  { key: 'exams', to: '/exams', icon: CarryOutTwoTone, allowed: (viewer) => showsEntry(viewer, 'exams') },
  // The office view of /payments (an invoice read key); a learner's «my invoices» is not an admin action.
  { key: 'payments', to: '/payments', icon: CreditCardTwoTone, allowed: (viewer, has) => showsEntry(viewer, 'payments') && paymentsViewOf(has) === 'office' },
  { key: 'certificates', to: '/certificates', icon: SafetyCertificateTwoTone, allowed: (viewer) => showsEntry(viewer, 'certificates') },
]

/** The actions this viewer may use, in the spec's order. */
export function quickActionsFor(viewer: NavViewer, has: HasPermission): QuickAction[] {
  return RULES.filter((rule) => rule.allowed(viewer, has)).map(({ key, to, icon }) => ({ key, to, icon }))
}

/**
 * How many actions a phone shows before «show more» (the rest stay one tap away): three full rows of two — a full admin
 * has eleven, so «show more» opens five.
 */
export const PHONE_VISIBLE_ACTIONS = 6
