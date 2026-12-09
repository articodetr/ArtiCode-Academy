import { describe, expect, it } from 'vitest'
import type { Role } from '../auth/roles'
import { NAV_GROUPS, NAV_ITEMS, canAccess, hiddenByOffering, navFor, navGroupsFor, navLabelKey, showsEntry, teachesOnly } from './navigation'
import type { NavViewer } from './navigation'

/** The MOD-03/MOD-04/MOD-05/MOD-06/MOD-07/MOD-08/MOD-09/MOD-10/MOD-14 keys the seeded system roles hold (backend/src/authorization/system-roles.ts). */
const SEEDED: Readonly<Record<Role, string[]>> = {
  admin: [
    'users.read',
    'users.read_contact',
    'roles.manage',
    'audit.read',
    'academy.settings.read',
    'academy.settings.manage',
    'courses.read',
    'courses.manage',
    'classes.read',
    'classes.manage',
    'classes.teachers.assign',
    'schedule.read',
    'schedule.manage',
    'lessons.read',
    'lessons.manage',
    'assignments.read',
    'assignments.manage',
    'assignments.grade',
    'exams.read',
    'exams.manage',
    'exams.grade',
    'certificates.read_all',
    'certificates.issue',
    'certificates.revoke',
    // MOD-11 / MOD-13: the payments and reports entries gate by these keys.
    'fee_plans.manage',
    'invoices.read_all',
    'invoices.manage',
    'payments.record',
    'payments.refund',
    'reports.attendance.view',
    'reports.academic.view',
    'reports.financial.view',
  ],
  // Staff hold no assignments.* and no exams.* key (matrix 7.2); they issue certificates (MOD-10).
  staff: ['users.read', 'users.read_contact', 'users.create', 'users.update', 'guardians.link', 'courses.read', 'classes.read', 'classes.manage', 'schedule.read', 'lessons.read', 'certificates.issue', 'invoices.manage', 'payments.record', 'fee_plans.manage', 'reports.attendance.view', 'reports.financial.view'],
  // Teachers hold no certificates.* key (roadmap §4h.10.3), and no assignments.* key since 2026-11-26 (they no longer
  // manage assignments — MOD-08); they keep the exams and the question banks (MOD-09 phase 2).
  teacher: ['users.read', 'courses.read', 'classes.read', 'lessons.read', 'lessons.manage', 'schedule.read', 'exams.read', 'exams.manage', 'exams.grade', 'questions.manage'],
  student: ['courses.read', 'assignments.read', 'assignments.submit', 'schedule.read', 'lessons.read', 'exams.read', 'exams.take', 'certificates.read_own', 'invoices.read_own'],
  guardian: ['courses.read', 'assignments.read', 'grades.read_linked', 'schedule.read', 'attendance.read', 'exams.read', 'certificates.read_linked', 'invoices.read_linked'],
}

/** Server role keys of the UI roles (backend/src/authorization/system-roles.ts). */
const ROLE_KEYS: Readonly<Record<Role, string>> = { admin: 'academy_admin', staff: 'staff', teacher: 'teacher', student: 'student', guardian: 'guardian' }

function viewer(role: Role | null, permissions: string[] = role ? SEEDED[role] : [], roles: string[] = role ? [ROLE_KEYS[role]] : []): NavViewer {
  return { role, roles, permissions }
}

function keysFor(user: NavViewer): string[] {
  return navFor(user).map((item) => item.key)
}

describe('NAV_ITEMS', () => {
  it('has unique keys and paths, and every entry is gated by exactly one of: permissions, server role keys, the role matrix', () => {
    const keys = NAV_ITEMS.map((item) => item.key)
    const paths = NAV_ITEMS.map((item) => item.path)
    expect(new Set(keys).size).toBe(keys.length)
    expect(new Set(paths).size).toBe(paths.length)
    for (const item of NAV_ITEMS) {
      expect([item.permissions, item.roleKeys, item.roles].filter(Boolean)).toHaveLength(1)
    }
  })

  it('gates «my classes» by the student/guardian server role keys since API-060 is ownership without a permission key (J-F04)', () => {
    const myClasses = NAV_ITEMS.find((item) => item.key === 'myClasses')!
    expect(myClasses.roleKeys).toEqual(['student', 'guardian'])
    expect(myClasses.path).toBe('/my-classes')
    expect(keysFor(viewer('student'))).toContain('myClasses')
    expect(keysFor(viewer('guardian'))).toContain('myClasses')
    // The server rule looks at the role keys, not the single UI role: a teacher who is also a guardian keeps the entry…
    expect(keysFor(viewer('teacher', SEEDED.teacher, ['teacher', 'guardian']))).toContain('myClasses')
    expect(canAccess(viewer('teacher', SEEDED.teacher, ['teacher', 'guardian']), 'myClasses')).toBe(true)
    // …and an admin, a teacher or a custom role without those keys gets no entry (the server would answer an empty list).
    expect(keysFor(viewer('admin'))).not.toContain('myClasses')
    expect(keysFor(viewer('teacher'))).not.toContain('myClasses')
    expect(canAccess(viewer(null, ['users.read'], ['auditor']), 'myClasses')).toBe(false)
    // Permissions never open it: the entry mirrors ownership, not a key.
    expect(canAccess(viewer(null, ['enrollments.read', 'enrollments.manage']), 'myClasses')).toBe(false)
  })

  it('gates the MOD-03 screens by the keys the server enforces', () => {
    const byKey = Object.fromEntries(NAV_ITEMS.map((item) => [item.key, item]))
    expect(byKey.users.permissions).toEqual(['users.read'])
    expect(byKey.roles.permissions).toEqual(['roles.manage'])
    expect(byKey.roles.path).toBe('/settings/roles')
    expect(byKey.audit.permissions).toEqual(['audit.read'])
    expect(byKey.audit.path).toBe('/audit-logs')
  })

  it('gates the settings screen by the academy settings keys since the general tab is real (MOD-02/MOD-14)', () => {
    const settings = NAV_ITEMS.find((item) => item.key === 'settings')!
    expect(settings.permissions).toEqual(['academy.settings.read', 'academy.settings.manage'])
    expect(keysFor(viewer(null, ['academy.settings.read']))).toEqual(['dashboard', 'settings'])
    expect(keysFor(viewer(null, ['academy.settings.manage']))).toEqual(['dashboard', 'settings', 'homepageImages', 'gradeSchemes'])
    expect(canAccess(viewer('admin', []), 'settings')).toBe(false)
  })

  it('gates the courses screen by courses.read since its API is real (MOD-04-T05) — any role holding it sees it', () => {
    const courses = NAV_ITEMS.find((item) => item.key === 'courses')!
    expect(courses.permissions).toEqual(['courses.read'])
    expect(keysFor(viewer(null, ['courses.read']))).toEqual(['dashboard', 'courses'])
    // courses.manage opens the diplomas (TSK-098).
    expect(keysFor(viewer(null, ['courses.manage']))).toEqual(['dashboard', 'diplomas'])
    expect(canAccess(viewer('student', []), 'courses')).toBe(false)
  })

  it('gates the schedule screen by schedule.read, schedule.manage or classes.manage since its API is real (J-F05, D-R27)', () => {
    const schedule = NAV_ITEMS.find((item) => item.key === 'schedule')!
    expect(schedule.permissions).toEqual(['schedule.read', 'schedule.manage', 'classes.manage'])
    expect(keysFor(viewer(null, ['schedule.read']))).toEqual(['dashboard', 'schedule'])
    // classes.manage also opens the school (MOD-21).
    expect(keysFor(viewer(null, ['classes.manage']))).toEqual(['dashboard', 'school', 'diplomas', 'schedule'])
    // schedule.manage also opens the rooms tab (J-F06).
    expect(keysFor(viewer(null, ['schedule.manage']))).toEqual(['dashboard', 'schedule', 'rooms'])
    expect(canAccess(viewer('student', []), 'schedule')).toBe(false)
  })

  it('gates the classes screen by classes.read alone since every read of /api/classes requires it (J-F01, PR #26 review) — students and guardians do not hold it', () => {
    const classes = NAV_ITEMS.find((item) => item.key === 'classes')!
    expect(classes.permissions).toEqual(['classes.read'])
    expect(classes.path).toBe('/classes')
    expect(canAccess(viewer(null, ['classes.read']), 'classes')).toBe(true)
    // A custom role holding classes.manage without classes.read would get 403 on the list — the route stays closed
    // (classes.manage does open the academy schedule — J-F05).
    // classes.manage also opens the school (MOD-21).
    expect(keysFor(viewer(null, ['classes.manage']))).toEqual(['dashboard', 'school', 'diplomas', 'schedule'])
    expect(keysFor(viewer(null, ['classes.manage', 'classes.teachers.assign']))).toEqual(['dashboard', 'school', 'diplomas', 'schedule'])
    expect(canAccess(viewer(null, ['classes.manage']), 'classes')).toBe(false)
    expect(keysFor(viewer(null, ['classes.teachers.assign']))).toEqual(['dashboard'])
    expect(canAccess(viewer('student'), 'classes')).toBe(false)
    expect(canAccess(viewer('guardian'), 'classes')).toBe(false)
  })

  it('keeps classes out of every menu but a teacher-only one (their «الدورات») while the /classes route still opens for a classes.read holder (PORTAL-04-ADMIN-SIMPLIFY)', () => {
    const classes = NAV_ITEMS.find((item) => item.key === 'classes')!
    expect(classes.inMenu).toBe('teacherOnly')
    const office = [
      viewer('admin'),
      viewer('staff'),
      viewer(null, ['classes.read']),
      viewer(null, ['classes.read', 'classes.manage', 'classes.teachers.assign'], ['registrar']),
      viewer('teacher', SEEDED.teacher, ['teacher', 'staff']),
    ]
    for (const user of office) {
      // The flat list (a learner's menu and the search's pages) and the grouped menu both leave it out…
      expect(keysFor(user)).not.toContain('classes')
      expect(navGroupsFor(user).flatMap((group) => group.items.map((item) => item.key))).not.toContain('classes')
      // …while the route's guard still answers by the entry's own key, for an address typed by hand.
      expect(canAccess(user, 'classes')).toBe(true)
    }
    expect(keysFor(viewer(null, ['classes.read']))).toEqual(['dashboard'])
    // A teacher-only viewer (also a guardian) keeps the entry: it is their «الدورات» since J-F71/J-F72.
    for (const user of [viewer('teacher'), viewer('teacher', SEEDED.teacher, ['teacher', 'guardian'])]) {
      expect(keysFor(user)).toContain('classes')
      expect(navGroupsFor(user).flatMap((group) => group.items.map((item) => item.key))).toContain('classes')
      expect(navLabelKey(classes, user)).toBe('nav.classesForTeacher')
    }
  })

  it('gates the branches screen (/settings/branches) by branches.manage alone — the one key the server enforces for writes (MOD-02-T06 screen)', () => {
    const branches = NAV_ITEMS.find((item) => item.key === 'branches')!
    expect(branches.permissions).toEqual(['branches.manage'])
    expect(branches.path).toBe('/settings/branches')
    expect(keysFor(viewer(null, ['branches.manage']))).toEqual(['dashboard', 'branches'])
    // The settings keys alone do not open the branches tab, and the role alone never does.
    expect(keysFor(viewer(null, ['academy.settings.manage']))).toEqual(['dashboard', 'settings', 'homepageImages', 'gradeSchemes'])
    expect(canAccess(viewer('admin', []), 'branches')).toBe(false)
    expect(canAccess(viewer('staff', ['branches.manage']), 'branches')).toBe(true)
  })

  it('gates the rooms tab (/settings/rooms) by schedule.manage alone — the key every write of /api/rooms requires (J-F06); reads need none, the screen is management', () => {
    const rooms = NAV_ITEMS.find((item) => item.key === 'rooms')!
    expect(rooms.permissions).toEqual(['schedule.manage'])
    expect(rooms.path).toBe('/settings/rooms')
    expect(rooms.module).toBe('MOD-07')
    // The schedule entry comes from J-F05 (schedule.read, schedule.manage or classes.manage).
    expect(keysFor(viewer(null, ['schedule.manage']))).toEqual(['dashboard', 'schedule', 'rooms'])
    expect(keysFor(viewer(null, ['schedule.read']))).toEqual(['dashboard', 'schedule'])
    // By seed only academy_admin holds the key; the role alone grants nothing.
    expect(canAccess(viewer('admin', []), 'rooms')).toBe(false)
    expect(canAccess(viewer('staff'), 'rooms')).toBe(false)
    expect(canAccess(viewer('teacher'), 'rooms')).toBe(false)
  })

  it('gates the grade schemes tab (/settings/grade-schemes) by academy.settings.manage alone — the key every write of /api/grade-schemes requires (J-F44); reads need none, the screen is management', () => {
    const gradeSchemes = NAV_ITEMS.find((item) => item.key === 'gradeSchemes')!
    expect(gradeSchemes.permissions).toEqual(['academy.settings.manage'])
    expect(gradeSchemes.path).toBe('/settings/grade-schemes')
    expect(gradeSchemes.module).toBe('MOD-09')
    // academy.settings.read opens the general tab only — not the schemes, which it could read but never write.
    expect(keysFor(viewer(null, ['academy.settings.read']))).toEqual(['dashboard', 'settings'])
    expect(canAccess(viewer(null, ['academy.settings.read']), 'gradeSchemes')).toBe(false)
    expect(canAccess(viewer(null, ['academy.settings.manage'], ['registrar']), 'gradeSchemes')).toBe(true)
    // By seed only academy_admin holds the key; the role alone grants nothing, and the grades keys do not open it.
    expect(canAccess(viewer('admin'), 'gradeSchemes')).toBe(true)
    expect(canAccess(viewer('admin', []), 'gradeSchemes')).toBe(false)
    expect(canAccess(viewer('teacher', [...SEEDED.teacher, 'grades.read_all', 'grades.manage']), 'gradeSchemes')).toBe(false)
    expect(canAccess(viewer('staff'), 'gradeSchemes')).toBe(false)
    expect(canAccess(viewer('student'), 'gradeSchemes')).toBe(false)
  })

  it('gates the homepage images tab (/settings/homepage-images) by academy.settings.manage alone — the key every route of /api/academy/homepage-images requires', () => {
    const homepageImages = NAV_ITEMS.find((item) => item.key === 'homepageImages')!
    expect(homepageImages.permissions).toEqual(['academy.settings.manage'])
    expect(homepageImages.path).toBe('/settings/homepage-images')
    expect(homepageImages.labelKey).toBe('nav.homepageImages')
    // academy.settings.read opens the general tab only: the pictures are management.
    expect(canAccess(viewer(null, ['academy.settings.read']), 'homepageImages')).toBe(false)
    expect(canAccess(viewer(null, ['academy.settings.manage'], ['registrar']), 'homepageImages')).toBe(true)
    // By seed only academy_admin holds the key; the role alone grants nothing.
    expect(canAccess(viewer('admin'), 'homepageImages')).toBe(true)
    expect(canAccess(viewer('admin', []), 'homepageImages')).toBe(false)
    expect(canAccess(viewer('staff'), 'homepageImages')).toBe(false)
    expect(canAccess(viewer('teacher'), 'homepageImages')).toBe(false)
    expect(canAccess(viewer('student'), 'homepageImages')).toBe(false)
    expect(canAccess(viewer('guardian'), 'homepageImages')).toBe(false)
    // The grouped menu shows it right after the settings entry, in the «system» section.
    expect(NAV_GROUPS.find((group) => group.key === 'system')?.items.slice(0, 2)).toEqual(['settings', 'homepageImages'])
  })

  it('gates the lessons screen by lessons.read alone since its API is real (J-F09) — lessons.manage only adds writes', () => {
    const lessons = NAV_ITEMS.find((item) => item.key === 'lessons')!
    expect(lessons.permissions).toEqual(['lessons.read'])
    expect(keysFor(viewer(null, ['lessons.read']))).toEqual(['dashboard', 'lessons'])
    // A custom role holding lessons.manage without lessons.read would get 403 on the list — the entry stays hidden.
    expect(keysFor(viewer(null, ['lessons.manage']))).toEqual(['dashboard'])
    // A learner-only viewer has «my lessons» instead (the staff list showed them nothing).
    expect(canAccess(viewer('student'), 'lessons')).toBe(false)
    expect(canAccess(viewer('guardian'), 'lessons')).toBe(false)
    expect(canAccess(viewer('admin', []), 'lessons')).toBe(false)
  })

  it('gates «my lessons» by the guardian server role key with the students excepted — API-101 is ownership without a permission key (J-F11; CH-0402)', () => {
    const myLessons = NAV_ITEMS.find((item) => item.key === 'myLessons')!
    expect(myLessons.roleKeys).toEqual(['guardian'])
    expect(myLessons.exceptRoleKeys).toEqual(['student'])
    expect(myLessons.path).toBe('/my-lessons')
    expect(myLessons.module).toBe('MOD-06')
    // CH-0402: «دروسي» left the student's interface — their lessons are in «مدرستي», «دوراتي» and the timetable…
    expect(canAccess(viewer('student'), 'myLessons')).toBe(false)
    expect(keysFor(viewer('student'))).not.toContain('myLessons')
    // …even for a student who is also a guardian, while a guardian keeps the one list of their children's lessons.
    expect(canAccess(viewer('student', [...SEEDED.student, ...SEEDED.guardian], ['student', 'guardian']), 'myLessons')).toBe(false)
    expect(canAccess(viewer('guardian'), 'myLessons')).toBe(true)
    expect(keysFor(viewer('guardian'))).toContain('myLessons')
    // A teacher gets neither: their lessons are inside each class's page since CH-0374…
    expect(keysFor(viewer('teacher'))).not.toContain('lessons')
    expect(keysFor(viewer('teacher'))).not.toContain('myLessons')
    // …and a teacher who is also a guardian gets «my lessons» for the children, still no «lessons».
    const teacherGuardian = keysFor(viewer('teacher', SEEDED.teacher, ['teacher', 'guardian']))
    expect(teacherGuardian).toContain('myLessons')
    expect(teacherGuardian).not.toContain('lessons')
    // Staff, an admin and a custom role without those keys get no entry (the server would answer an empty list).
    expect(canAccess(viewer('staff'), 'myLessons')).toBe(false)
    expect(canAccess(viewer('admin'), 'myLessons')).toBe(false)
    expect(canAccess(viewer(null, ['lessons.read'], ['auditor']), 'myLessons')).toBe(false)
    // Permissions never open it: the entry mirrors ownership, not a key.
    expect(canAccess(viewer(null, ['lessons.read', 'lessons.manage', 'attendance.read', 'attendance.record']), 'myLessons')).toBe(false)
    // A teacher who is also a student is excepted like any other student.
    expect(canAccess(viewer('teacher', [...SEEDED.teacher, ...SEEDED.student], ['teacher', 'student', 'guardian']), 'myLessons')).toBe(false)
  })

  it('honours `exceptRoleKeys` of a role-key-gated entry: any one of those keys hides it, whatever else the viewer holds (CH-0402)', () => {
    const myLessons = NAV_ITEMS.find((item) => item.key === 'myLessons')!
    // Only «my lessons» uses it today; every other role-key-gated entry is unchanged.
    expect(NAV_ITEMS.filter((item) => item.exceptRoleKeys).map((item) => item.key)).toEqual(['myLessons'])
    for (const roles of [['student'], ['student', 'guardian'], ['guardian', 'student', 'teacher'], ['academy_admin', 'guardian', 'student']]) {
      expect(canAccess(viewer(null, [], roles), 'myLessons')).toBe(false)
    }
    for (const roles of [['guardian'], ['guardian', 'teacher'], ['guardian', 'academy_admin']]) {
      expect(canAccess(viewer(null, [], roles), 'myLessons')).toBe(true)
    }
    expect(myLessons.roleKeys).not.toContain('student')
  })

  it('gates the assignments screen by assignments.read with the teachers and the learners excepted (J-F38; teachers since 2026-11-26) — the route follows the same rule', () => {
    const assignments = NAV_ITEMS.find((item) => item.key === 'assignments')!
    expect(assignments.permissions).toEqual(['assignments.read'])
    expect(assignments.exceptRoleKeysOnly).toEqual(['teacher', 'student', 'guardian'])
    expect(assignments.module).toBe('MOD-08')
    expect(keysFor(viewer(null, ['assignments.read']))).toEqual(['dashboard', 'assignments'])
    // A custom role holding assignments.manage without assignments.read would get 403 on the list — the entry stays hidden.
    expect(keysFor(viewer(null, ['assignments.manage']))).toEqual(['dashboard'])
    expect(canAccess(viewer('admin'), 'assignments')).toBe(true)
    // A teacher no longer manages assignments: the seed took the keys away, and even a teacher role that still held them
    // (a session from before the change, an edited role) gets no entry and the 403 page…
    expect(canAccess(viewer('teacher'), 'assignments')).toBe(false)
    expect(canAccess(viewer('teacher', [...SEEDED.teacher, 'assignments.read', 'assignments.manage', 'assignments.grade']), 'assignments')).toBe(false)
    // …nor does a teacher who is also a guardian or a student, who holds assignments.read through the learner role.
    expect(canAccess(viewer('teacher', [...SEEDED.teacher, ...SEEDED.guardian], ['teacher', 'guardian']), 'assignments')).toBe(false)
    expect(canAccess(viewer('teacher', [...SEEDED.teacher, ...SEEDED.student], ['teacher', 'student']), 'assignments')).toBe(false)
    // Students and guardians hold assignments.read by seed but teach no class (an empty list — D-R16, D-R40), so no entry and the 403 page…
    expect(canAccess(viewer('student'), 'assignments')).toBe(false)
    expect(canAccess(viewer('guardian'), 'assignments')).toBe(false)
    expect(canAccess(viewer('student', [...SEEDED.student, ...SEEDED.guardian], ['student', 'guardian']), 'assignments')).toBe(false)
    // …while any other role key keeps it: a teacher who is also an admin, or also staff holding the key, or a custom role.
    expect(canAccess(viewer('admin', [...SEEDED.admin, ...SEEDED.teacher], ['academy_admin', 'teacher']), 'assignments')).toBe(true)
    expect(canAccess(viewer('staff', [...SEEDED.teacher, ...SEEDED.staff, 'assignments.read'], ['teacher', 'staff']), 'assignments')).toBe(true)
    expect(canAccess(viewer(null, ['assignments.read'], ['auditor']), 'assignments')).toBe(true)
    // Staff hold no assignments.* key, and a role that lost the key loses the entry.
    expect(canAccess(viewer('staff'), 'assignments')).toBe(false)
    expect(canAccess(viewer('admin', []), 'assignments')).toBe(false)
  })

  it('gates «my assignments» by the student/guardian server role keys since API-112 is ownership without a permission key (J-F42, D-R40)', () => {
    const myAssignments = NAV_ITEMS.find((item) => item.key === 'myAssignments')!
    expect(myAssignments.roleKeys).toEqual(['student', 'guardian'])
    expect(myAssignments.path).toBe('/my-assignments')
    expect(myAssignments.module).toBe('MOD-08')
    expect(canAccess(viewer('student'), 'myAssignments')).toBe(true)
    // A guardian sees it too — to read the children's assignments (they hold no assignments.submit).
    expect(canAccess(viewer('guardian'), 'myAssignments')).toBe(true)
    // A teacher gets neither «assignments» (since 2026-11-26) nor «my assignments»…
    expect(keysFor(viewer('teacher'))).not.toContain('assignments')
    expect(keysFor(viewer('teacher'))).not.toContain('myAssignments')
    // …unless they also hold a learner role key: a teacher who is also a guardian keeps «my assignments» — the learner's page,
    // right after «my lessons» — and still no «assignments».
    const teacherGuardian = keysFor(viewer('teacher', [...SEEDED.teacher, ...SEEDED.guardian], ['teacher', 'guardian']))
    expect(teacherGuardian).not.toContain('assignments')
    expect(teacherGuardian.indexOf('myAssignments')).toBe(teacherGuardian.indexOf('myLessons') + 1)
    expect(canAccess(viewer('teacher', [...SEEDED.teacher, ...SEEDED.student], ['teacher', 'student']), 'myAssignments')).toBe(true)
    // Staff, an admin and a custom role without those keys get no entry (the server would answer an empty list).
    expect(canAccess(viewer('staff'), 'myAssignments')).toBe(false)
    expect(canAccess(viewer('admin'), 'myAssignments')).toBe(false)
    expect(canAccess(viewer(null, ['assignments.read'], ['auditor']), 'myAssignments')).toBe(false)
    // Permissions never open it, not even the submit key: the entry mirrors ownership.
    expect(canAccess(viewer(null, ['assignments.read', 'assignments.submit', 'assignments.grade']), 'myAssignments')).toBe(false)
  })

  it('gates the exams screen by exams.read with the learners and — since CH-0374, inside each class — the teachers excepted (J-F45); the route follows the same rule', () => {
    const exams = NAV_ITEMS.find((item) => item.key === 'exams')!
    expect(exams.permissions).toEqual(['exams.read'])
    expect(exams.exceptRoleKeysOnly).toEqual(['teacher', 'student', 'guardian'])
    expect(exams.roles).toBeUndefined()
    expect(exams.module).toBe('MOD-09')
    expect(keysFor(viewer(null, ['exams.read']))).toEqual(['dashboard', 'exams'])
    // A custom role holding exams.manage or exams.grade without exams.read would get 403 on the list — the entry stays hidden.
    expect(keysFor(viewer(null, ['exams.manage', 'exams.grade']))).toEqual(['dashboard'])
    expect(canAccess(viewer('admin'), 'exams')).toBe(true)
    // CH-0374: a teacher-only viewer manages exams inside each class's page — no academy-wide list.
    expect(canAccess(viewer('teacher'), 'exams')).toBe(false)
    // Students and guardians hold exams.read by seed but teach no class (an empty list — D-R16, D-R48), so no entry and the 403 page…
    expect(canAccess(viewer('student'), 'exams')).toBe(false)
    expect(canAccess(viewer('guardian'), 'exams')).toBe(false)
    expect(canAccess(viewer('student', [...SEEDED.student, ...SEEDED.guardian], ['student', 'guardian']), 'exams')).toBe(false)
    // …and a teacher who is also a guardian neither (CH-0374), while any other role key keeps it: a teacher who is also staff, or a custom role holding the key.
    expect(canAccess(viewer('teacher', [...SEEDED.teacher, ...SEEDED.guardian], ['teacher', 'guardian']), 'exams')).toBe(false)
    expect(canAccess(viewer('teacher', [...SEEDED.teacher, ...SEEDED.staff], ['teacher', 'staff']), 'exams')).toBe(true)
    expect(canAccess(viewer(null, ['exams.read'], ['auditor']), 'exams')).toBe(true)
    // Staff hold no exams.* key, and an admin whose role lost the key loses the entry (the role matrix no longer decides).
    expect(canAccess(viewer('staff'), 'exams')).toBe(false)
    expect(canAccess(viewer('admin', []), 'exams')).toBe(false)
  })

  it('gates «my exams» and «my grades» by the student/guardian server role keys, right after «my assignments» (J-F50, API-121/API-129, D-R48)', () => {
    const myExams = NAV_ITEMS.find((item) => item.key === 'myExams')!
    const myGrades = NAV_ITEMS.find((item) => item.key === 'myGrades')!
    expect(myExams.roleKeys).toEqual(['student', 'guardian'])
    expect(myExams.path).toBe('/my-exams')
    expect(myExams.module).toBe('MOD-09')
    expect(myGrades.roleKeys).toEqual(['student', 'guardian'])
    expect(myGrades.path).toBe('/my-grades')
    expect(myGrades.module).toBe('MOD-09')
    const keys = NAV_ITEMS.map((item) => item.key)
    expect(keys.slice(keys.indexOf('myAssignments'), keys.indexOf('myAssignments') + 3)).toEqual(['myAssignments', 'myExams', 'myGrades'])
    for (const key of ['myExams', 'myGrades']) {
      expect(canAccess(viewer('student'), key)).toBe(true)
      expect(canAccess(viewer('guardian'), key)).toBe(true)
      // A teacher who is also a guardian keeps them; a teacher, staff, an admin or a custom role alone get no entry.
      expect(canAccess(viewer('teacher', [...SEEDED.teacher, ...SEEDED.guardian], ['teacher', 'guardian']), key)).toBe(true)
      expect(canAccess(viewer('teacher'), key)).toBe(false)
      expect(canAccess(viewer('staff'), key)).toBe(false)
      expect(canAccess(viewer('admin'), key)).toBe(false)
      // Permissions never open them — not even the grades keys «my grades» needs on top of the ownership (the server's 403 is
      // worded by the page for a learner role that lost both).
      expect(canAccess(viewer(null, ['exams.read', 'exams.take', 'grades.read_own', 'grades.read_linked', 'grades.read_all'], ['auditor']), key)).toBe(false)
    }
    // A learner role that lost both grades keys still reaches «my grades»: the entry follows the role keys, the page words the refusal.
    expect(canAccess(viewer('student', ['courses.read'], ['student']), 'myGrades')).toBe(true)
  })

  it('gates the certificates screen by certificates.read_all or certificates.issue and «my certificates» by the learner role keys (J-F51, D-R57)', () => {
    const certificates = NAV_ITEMS.find((item) => item.key === 'certificates')!
    expect(certificates.permissions).toEqual(['certificates.read_all', 'certificates.issue'])
    expect(certificates.exceptRoleKeysOnly).toBeUndefined()
    expect(certificates.module).toBe('MOD-10')
    // Either key opens the list (staff issue without read_all); revoke alone, or a learner key, does not.
    expect(keysFor(viewer(null, ['certificates.read_all']))).toEqual(['dashboard', 'certificates'])
    expect(keysFor(viewer(null, ['certificates.issue']))).toEqual(['dashboard', 'certificates'])
    expect(keysFor(viewer(null, ['certificates.revoke', 'certificates.read_own']))).toEqual(['dashboard'])
    expect(canAccess(viewer('staff'), 'certificates')).toBe(true)
    expect(canAccess(viewer('teacher'), 'certificates')).toBe(false)
    expect(canAccess(viewer('student'), 'certificates')).toBe(false)

    const mine = NAV_ITEMS.find((item) => item.key === 'myCertificates')!
    expect(mine.roleKeys).toEqual(['student', 'guardian'])
    expect(mine.path).toBe('/my-certificates')
    expect(mine.module).toBe('MOD-10')
    expect(NAV_ITEMS.indexOf(mine)).toBe(NAV_ITEMS.findIndex((item) => item.key === 'myGrades') + 1)
    expect(canAccess(viewer('student'), 'myCertificates')).toBe(true)
    expect(canAccess(viewer('guardian'), 'myCertificates')).toBe(true)
    expect(canAccess(viewer('teacher', [...SEEDED.teacher, ...SEEDED.guardian], ['teacher', 'guardian']), 'myCertificates')).toBe(true)
    // The keys never open it — ownership decides (an admin holding every certificates key reads them on /certificates).
    expect(canAccess(viewer('admin'), 'myCertificates')).toBe(false)
    expect(canAccess(viewer(null, ['certificates.read_own', 'certificates.read_linked']), 'myCertificates')).toBe(false)
  })
})

describe('navFor', () => {
  it('shows a custom role holding users.read only the users page (plus the landing page) — AC1', () => {
    expect(keysFor(viewer(null, ['users.read']))).toEqual(['dashboard', 'users'])
  })

  it('shows a custom role each MOD-03 entry by its own key, whatever the role', () => {
    expect(keysFor(viewer(null, ['roles.manage']))).toEqual(['dashboard', 'roles'])
    expect(keysFor(viewer(null, ['audit.read']))).toEqual(['dashboard', 'audit'])
    expect(keysFor(viewer(null, []))).toEqual(['dashboard'])
  })

  it('ignores the role for permission-gated entries: an admin whose role lost users.read does not see the users (or courses, classes, lessons, assignments, exams, certificates, settings) page', () => {
    // Since J-F05 the schedule entry is permission-gated too (schedule.read / schedule.manage / classes.manage), since J-F09 the
    // lessons entry (lessons.read), since J-F38 the assignments entry (assignments.read), since J-F45 the exams entry (exams.read)
    // and since J-F51 the certificates entry (certificates.read_all / certificates.issue).
    expect(keysFor(viewer('admin', ['roles.manage']))).toEqual(['dashboard', 'roles', 'notifications'])
  })

  it('keeps the role matrix of the system roles for the screens without a server contract — AC3', () => {
    // academy.settings.manage also opens the homepage images tab, right after the settings, and the grade schemes tab (J-F44), right after the rooms tab.
    expect(keysFor(viewer('admin'))).toEqual(['dashboard', 'users', 'roles', 'courses', 'school', 'diplomas', 'schedule', 'lessons', 'assignments', 'exams', 'certificates', 'payments', 'notifications', 'reports', 'audit', 'settings', 'homepageImages', 'rooms', 'gradeSchemes'])
    // Staff gain the courses entry (MOD-04-T05) and the lessons entry (J-F09): the seed grants them courses.read and lessons.read;
    // and the certificates entry (J-F51): the seed grants them certificates.issue, which opens the list too (D-R57).
    // MOD-21: «الفصول الدراسية» follows classes.manage, which the seed grants admins and staff.
    expect(keysFor(viewer('staff'))).toEqual(['dashboard', 'users', 'courses', 'school', 'diplomas', 'schedule', 'lessons', 'certificates', 'payments', 'notifications', 'reports'])
    // Students and guardians gain «my classes» (J-F04) and «my lessons» (J-F11): ownership, by their server role keys.
    // Learner-only viewers lose the staff lessons entry (`exceptRoleKeysOnly`) although students hold lessons.read: the
    // lessons list showed them nothing — their own lessons are in «my lessons» (API-101), their classes in «my classes».
    // Both lose the assignments entry (J-F38): assignments.read is theirs by seed, but the learners are excepted — and gain
    // «my assignments» (J-F42, API-112) in its place, by their server role keys. Both lose the exams entry too (J-F45): exams.read
    // is theirs by seed, but the learners are excepted — and gain «my exams» (API-121) and «my grades» (API-129) right after
    // «my assignments» (J-F50), by their server role keys. Since J-F51 the certificates entry follows
    // certificates.read_all/issue, which no learner holds: both see «my certificates» (API-135) instead, right after «my grades».
    // MOD-19 (CH-0302): «explore courses» right after «my classes», by the same server role keys. MOD-21: «مدرستي» — the
    // student's own section — comes before «دوراتي», for the `student` key alone (a guardian is in no section).
    // CH-0402: «دروسي» is a guardian's page only — a student's lessons are in «مدرستي», «دوراتي» and the timetable.
    expect(keysFor(viewer('student'))).toEqual(['dashboard', 'mySchool', 'myClasses', 'catalog', 'exploreDiplomas', 'myDiplomas', 'schedule', 'myAssignments', 'myExams', 'myGrades', 'myCertificates', 'payments', 'notifications'])
    // CH-0442: a guardian follows their children's «مدرستي» too.
    expect(keysFor(viewer('guardian'))).toEqual(['dashboard', 'mySchool', 'myClasses', 'catalog', 'exploreDiplomas', 'myDiplomas', 'schedule', 'myLessons', 'myAssignments', 'myExams', 'myGrades', 'myCertificates', 'payments', 'notifications'])
  })

  it('opens the school to classes.manage, «موادي الدراسية» to the teacher key and «مدرستي» to the student and guardian keys (MOD-21, CH-0442)', () => {
    const byKey = Object.fromEntries(NAV_ITEMS.map((item) => [item.key, item]))
    expect(byKey.school.permissions).toEqual(['classes.manage'])
    expect(byKey.mySubjects.roleKeys).toEqual(['teacher'])
    expect(byKey.mySchool.roleKeys).toEqual(['student', 'guardian'])
    for (const user of [viewer('admin'), viewer('staff'), viewer(null, ['classes.manage'], ['registrar'])]) expect(canAccess(user, 'school')).toBe(true)
    // A teacher builds nothing: their subjects are theirs by assignment, and no permission opens that page or «مدرستي».
    for (const user of [viewer('teacher'), viewer('student'), viewer('guardian'), viewer(null, ['classes.read', 'enrollments.manage'])]) expect(canAccess(user, 'school')).toBe(false)
    expect(canAccess(viewer('teacher'), 'mySubjects')).toBe(true)
    expect(canAccess(viewer('admin'), 'mySubjects')).toBe(false)
    expect(canAccess(viewer('student'), 'mySchool')).toBe(true)
    expect(canAccess(viewer('guardian'), 'mySchool')).toBe(true)
    for (const user of [viewer('admin'), viewer('teacher')]) expect(canAccess(user, 'mySchool')).toBe(false)
  })

  it('opens the enrollment requests to holders of enrollments.manage only, and the catalog to the learner role keys (MOD-19)', () => {
    expect(canAccess(viewer('staff', ['enrollments.manage']), 'enrollmentRequests')).toBe(true)
    expect(canAccess(viewer(null, ['enrollments.manage']), 'enrollmentRequests')).toBe(true)
    // A teacher reads the roster (enrollments.read) but manages no request.
    expect(canAccess(viewer('teacher', ['enrollments.read']), 'enrollmentRequests')).toBe(false)
    expect(canAccess(viewer('student'), 'catalog')).toBe(true)
    expect(canAccess(viewer('student'), 'myClasses')).toBe(true)
    expect(canAccess(viewer('teacher'), 'catalog')).toBe(false)
    expect(canAccess(viewer('staff'), 'myClasses')).toBe(false)
  })

  it('hides the users page from a teacher although the seed grants teachers users.read (J-F70)', () => {
    expect(keysFor(viewer('teacher'))).toEqual(['dashboard', 'classes', 'mySubjects', 'schedule', 'myStudents', 'questionBanks', 'notifications'])
    expect(canAccess(viewer('teacher'), 'users')).toBe(false)
    // Only teacher and learner keys: a teacher who is also a guardian (or a student) gets no entry either…
    expect(canAccess(viewer('teacher', SEEDED.teacher, ['teacher', 'guardian']), 'users')).toBe(false)
    expect(canAccess(viewer('student', ['users.read']), 'users')).toBe(false)
    // …while any other role key keeps it: staff, an admin, a teacher who is also staff, a custom role.
    expect(canAccess(viewer('staff'), 'users')).toBe(true)
    expect(canAccess(viewer('admin'), 'users')).toBe(true)
    expect(canAccess(viewer('teacher', [...SEEDED.teacher, ...SEEDED.staff], ['teacher', 'staff']), 'users')).toBe(true)
    expect(canAccess(viewer(null, ['users.read'], ['auditor']), 'users')).toBe(true)
  })

  it('names «classes» «فصولي» for a teacher-only viewer and keeps «الفصول والمجموعات» for anyone else (J-F72)', () => {
    const classes = NAV_ITEMS.find((item) => item.key === 'classes')!
    expect(teachesOnly(viewer('teacher'))).toBe(true)
    expect(teachesOnly(viewer('teacher', SEEDED.teacher, ['teacher', 'guardian']))).toBe(true)
    expect(teachesOnly(viewer('teacher', [...SEEDED.teacher, ...SEEDED.staff], ['teacher', 'staff']))).toBe(false)
    expect(teachesOnly(viewer('student'))).toBe(false)
    expect(teachesOnly(viewer('admin'))).toBe(false)
    expect(navLabelKey(classes, viewer('teacher'))).toBe('nav.classesForTeacher')
    expect(navLabelKey(classes, viewer('staff'))).toBe('nav.classes')
    expect(navLabelKey(classes, viewer('admin'))).toBe('nav.classes')
    // An entry without a teacher name keeps its own for everyone.
    const lessons = NAV_ITEMS.find((item) => item.key === 'lessons')!
    expect(navLabelKey(lessons, viewer('teacher'))).toBe('nav.lessons')
  })

  it('hides «courses and levels» from a teacher although the seed grants teachers courses.read (J-F71)', () => {
    expect(canAccess(viewer('teacher'), 'courses')).toBe(false)
    // Only teacher and learner keys: a teacher who is also a guardian gets no entry either…
    expect(canAccess(viewer('teacher', SEEDED.teacher, ['teacher', 'guardian']), 'courses')).toBe(false)
    // …while any other role key keeps it: staff, an admin, a teacher who is also staff, a custom role holding the key.
    expect(canAccess(viewer('staff'), 'courses')).toBe(true)
    expect(canAccess(viewer('admin'), 'courses')).toBe(true)
    expect(canAccess(viewer('teacher', [...SEEDED.teacher, ...SEEDED.staff], ['teacher', 'staff']), 'courses')).toBe(true)
    expect(canAccess(viewer(null, ['courses.read'], ['catalog_editor']), 'courses')).toBe(true)
  })
})

describe('canAccess', () => {
  it('answers by the same rule as the menu, and false for an unknown key', () => {
    expect(canAccess(viewer(null, ['users.read']), 'users')).toBe(true)
    expect(canAccess(viewer(null, ['users.read']), 'roles')).toBe(false)
    expect(canAccess(viewer(null, []), 'dashboard')).toBe(true)
    expect(canAccess(viewer('staff'), 'settings')).toBe(false)
    expect(canAccess(viewer('admin'), 'settings')).toBe(true)
    expect(canAccess(viewer('admin'), 'nope')).toBe(false)
  })
})

describe('NAV_GROUPS and navGroupsFor (the grouped side menu, 2026-11-22)', () => {
  it('puts every NAV_ITEMS key in exactly one section and names no other key (an entry kept out of some menus is left out by navFor(), not by the sections)', () => {
    const grouped = NAV_GROUPS.flatMap((group) => group.items)
    expect(new Set(grouped).size).toBe(grouped.length)
    expect([...grouped].sort()).toEqual(NAV_ITEMS.map((item) => item.key).sort())
  })

  it('lists the sections in the spec’s order, the landing page alone and without a heading', () => {
    // CH-0446: «المدرسة» and «الدورات» are two groups of their own, right after the academy's.
    expect(NAV_GROUPS.map((group) => group.key)).toEqual(['home', 'academy', 'school', 'courses', 'diplomas', 'mine', 'academics', 'assessment', 'finance', 'followUp', 'system'])
    expect(NAV_GROUPS[0]).toEqual({ key: 'home', labelKey: null, items: ['dashboard'] })
    for (const group of NAV_GROUPS.slice(1)) expect(group.labelKey).toBe(`nav.groups.${group.key}`)
  })

  it('arranges exactly the entries of navFor — never one more or one fewer — for every seeded role, a custom role and a teacher who is also a guardian', () => {
    const viewers = [
      viewer('admin'),
      viewer('staff'),
      viewer('teacher'),
      viewer('student'),
      viewer('guardian'),
      viewer(null, ['users.read', 'audit.read']),
      viewer(null, []),
      viewer('teacher', SEEDED.teacher, ['teacher', 'guardian']),
      viewer('admin', [...SEEDED.admin, 'enrollments.manage', 'branches.manage', 'academy.settings.manage'], ['academy_admin', 'student']),
    ]
    for (const user of viewers) {
      const groups = navGroupsFor(user)
      const arranged = groups.flatMap((group) => group.items.map((item) => item.key))
      expect([...arranged].sort()).toEqual(keysFor(user).sort())
      // A section the viewer sees nothing of is left out.
      for (const group of groups) expect(group.items.length).toBeGreaterThan(0)
    }
  })

  it('orders an admin’s menu by section, the entries in the section’s order', () => {
    const admin = viewer('admin', [...SEEDED.admin, 'enrollments.manage', 'branches.manage'])
    expect(navGroupsFor(admin).map((group) => [group.key, group.items.map((item) => item.key)])).toEqual([
      ['home', ['dashboard']],
      ['academy', ['users']],
      ['school', ['school']],
      ['courses', ['courses', 'enrollmentRequests', 'certificates']],
      ['diplomas', ['diplomas']],
      ['academics', ['lessons', 'schedule']],
      ['assessment', ['assignments', 'exams']],
      ['finance', ['payments']],
      ['followUp', ['reports', 'notifications']],
      ['system', ['settings', 'homepageImages', 'branches', 'rooms', 'gradeSchemes', 'roles', 'audit']],
    ])
  })

  it('leaves the assignments out of a teacher’s «evaluation» section — exams and question banks remain, without a gap — while a teacher who is also an admin keeps it (2026-11-26)', () => {
    const assessmentOf = (user: NavViewer) => navGroupsFor(user).find((group) => group.key === 'assessment')?.items.map((item) => item.key)
    // CH-0374: a teacher's exams are inside each class's page, so only the question banks stay in the section.
    expect(assessmentOf(viewer('teacher'))).toEqual(['questionBanks'])
    expect(assessmentOf(viewer('teacher', [...SEEDED.teacher, ...SEEDED.guardian], ['teacher', 'guardian']))).toEqual(['questionBanks'])
    expect(assessmentOf(viewer('admin', [...SEEDED.admin, ...SEEDED.teacher], ['academy_admin', 'teacher']))).toEqual(['assignments', 'exams', 'questionBanks'])
  })

  it('shows a teacher who is also a guardian the ownership pages under «my pages», and a custom role only its own sections', () => {
    const keysOf = (user: NavViewer) => navGroupsFor(user).map((group) => group.key)
    const teacherGuardian = navGroupsFor(viewer('teacher', SEEDED.teacher, ['teacher', 'guardian']))
    const itemsOf = (key: string) => teacherGuardian.find((group) => group.key === key)?.items.map((item) => item.key)
    // CH-0446: the school pages under «المدرسة», the course pages under «الدورات», the rest of their own pages under «my pages».
    expect(itemsOf('school')).toEqual(['mySubjects', 'mySchool'])
    expect(itemsOf('courses')).toEqual(['classes', 'myClasses', 'catalog', 'myCertificates'])
    expect(itemsOf('mine')).toEqual(['myAssignments', 'myExams', 'myGrades'])
    expect(itemsOf('academics')).toEqual(['myStudents', 'schedule', 'myLessons'])
    expect(keysOf(viewer('teacher'))).not.toContain('mine')
    expect(keysOf(viewer(null, ['audit.read']))).toEqual(['home', 'system'])
    expect(keysOf(viewer(null, []))).toEqual(['home'])
  })
})

describe('«طلابي» (CH-0370)', () => {
  it('shows «my students» to the teacher role key only', () => {
    expect(canAccess({ role: 'teacher', roles: ['teacher'], permissions: [] }, 'myStudents')).toBe(true)
    expect(canAccess({ role: 'admin', roles: ['academy_admin'], permissions: ['classes.manage', 'enrollments.read'] }, 'myStudents')).toBe(false)
    expect(canAccess({ role: 'student', roles: ['student'], permissions: [] }, 'myStudents')).toBe(false)
    expect(canAccess({ role: 'guardian', roles: ['guardian'], permissions: [] }, 'myStudents')).toBe(false)
  })
})

describe('UX-02 (D-R214) — what the academy offers arranges the menu', () => {
  const keysOf = (v: NavViewer) => navFor(v).map((item) => item.key)
  const courseKeys = NAV_GROUPS.find((group) => group.key === 'courses')!.items
  const schoolKeys = NAV_GROUPS.find((group) => group.key === 'school')!.items
  // TSK-098: the diplomas are built from courses, so a school-only academy hides them too.
  const diplomaKeys = NAV_GROUPS.find((group) => group.key === 'diplomas')!.items

  it('changes nothing when the academy offers both or has not said (null = both)', () => {
    const admin = viewer('admin')
    expect(keysOf({ ...admin, offering: 'both' })).toEqual(keysOf(admin))
    expect(keysOf({ ...admin, offering: undefined })).toEqual(keysOf(admin))
  })

  it('leaves the «الدورات» group out for a school-only academy, and the «المدرسة» group for a courses-only one — for every role', () => {
    for (const role of ['admin', 'teacher', 'student', 'guardian'] as const) {
      const base = viewer(role)
      const school = keysOf({ ...base, offering: 'school' })
      const courses = keysOf({ ...base, offering: 'courses' })
      expect(school.filter((key) => courseKeys.includes(key) || diplomaKeys.includes(key)), role).toEqual([])
      expect(courses.filter((key) => schoolKeys.includes(key)), role).toEqual([])
      // Everything else stays: only the other side's group goes.
      expect(school, role).toEqual(keysOf(base).filter((key) => !courseKeys.includes(key) && !diplomaKeys.includes(key)))
      expect(courses, role).toEqual(keysOf(base).filter((key) => !schoolKeys.includes(key)))
    }
    expect(navGroupsFor({ ...viewer('admin'), offering: 'school' }).map((group) => group.key)).not.toContain('courses')
    expect(navGroupsFor({ ...viewer('admin'), offering: 'courses' }).map((group) => group.key)).not.toContain('school')
  })

  it('keeps the pages open by their address (canAccess ignores it) while the shortcuts follow it (showsEntry)', () => {
    const admin = { ...viewer('admin'), offering: 'school' as const }
    expect(canAccess(admin, 'courses')).toBe(true)
    expect(showsEntry(admin, 'courses')).toBe(false)
    expect(showsEntry(admin, 'certificates')).toBe(false)
    expect(showsEntry(admin, 'payments')).toBe(true)
    expect(showsEntry(admin, 'school')).toBe(true)
    expect(showsEntry({ ...admin, offering: 'courses' }, 'school')).toBe(false)
    expect(hiddenByOffering('courses', undefined)).toBe(false)
  })
})
