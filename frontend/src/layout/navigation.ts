import { createElement } from 'react'
import type { ReactNode } from 'react'
import {
  ApartmentOutlined,
  AppstoreOutlined,
  AuditOutlined,
  BarChartOutlined,
  BellOutlined,
  BookOutlined,
  CompassOutlined,
  CalendarOutlined,
  CreditCardOutlined,
  DashboardOutlined,
  DeploymentUnitOutlined,
  EnvironmentOutlined,
  FileDoneOutlined,
  FileTextOutlined,
  FormOutlined,
  HomeOutlined,
  PercentageOutlined,
  PictureOutlined,
  PlayCircleOutlined,
  PlaySquareOutlined,
  QuestionCircleOutlined,
  ReadOutlined,
  SafetyCertificateOutlined,
  SafetyOutlined,
  ScheduleOutlined,
  SettingOutlined,
  SolutionOutlined,
  TeamOutlined,
  TrophyOutlined,
} from '@ant-design/icons'
import type { AcademyOffering } from '../api/academy'
import { ROLES } from '../auth/roles'
import type { Role } from '../auth/roles'

/** What the navigation needs to know about the signed-in user (a subset of `AuthUser`). */
export interface NavViewer {
  /** UI role derived from the server roles; null when none of them is known (custom roles only). */
  role: Role | null
  /** Server role keys the user holds (e.g. `student`, `guardian`), for the entries gated by `roleKeys`. */
  roles: readonly string[]
  /** Permission keys granted through the roles (ADR-023). */
  permissions: readonly string[]
  /**
   * UX-02 (D-R214): what the academy offers — `school` leaves the «الدورات» group out of the menu, `courses` the
   * «المدرسة» group; absent or `both` = everything. It only arranges the menu (`navFor()`, `showsEntry()`): the
   * route guard (`canAccess()`) ignores it, so a page of the hidden side still opens by its address.
   */
  offering?: AcademyOffering
}

interface NavItemBase {
  key: string
  path: string
  labelKey: string
  /** The name a teacher-only viewer reads instead of `labelKey` (`teachesOnly()` — J-F72); the menu and the search use `navLabelKey()`. */
  teacherLabelKey?: string
  icon: ReactNode
  /** Documentation module this screen belongs to. */
  module: string
  /**
   * `'teacherOnly'` keeps the screen out of every menu (the grouped one and the learners' flat one) and out of the
   * search's pages for every viewer but a teacher-only one (`teachesOnly()`), while `canAccess()` — the route's guard —
   * still answers for it: for the others the page opens by its address only.
   */
  inMenu?: 'teacherOnly'
}

/**
 * A screen whose module has no server contract yet: shown by the role matrix of
 * docs §7.2 (`'everyone'` = every signed-in user, even one without a known role).
 */
interface RoleGatedItem extends NavItemBase {
  roles: readonly Role[] | 'everyone'
  permissions?: undefined
  roleKeys?: undefined
  exceptRoleKeysOnly?: undefined
  exceptRoleKeys?: undefined
}

/**
 * A screen with a real API (MOD-03-T15): shown to a holder of ANY of these
 * permission keys, whatever the role — the same keys the server enforces, so the
 * role matrix neither hides a screen the server serves nor shows one it refuses.
 */
interface PermissionGatedItem extends NavItemBase {
  permissions: readonly string[]
  /**
   * Hidden from a viewer every one of whose server role keys is in this list,
   * whatever the permissions (J-F38): learners hold `assignments.read` (and
   * `exams.read` — J-F45) by seed but are assigned to no class, so API-102 (and
   * API-113) answer them an empty list (D-R16, D-R40, D-R48) — their own work
   * comes through ownership instead. A viewer holding any other role key (a
   * teacher who is also a guardian) keeps the entry. The users page excepts
   * teachers too (J-F70), so do the courses page (J-F71) and, since teachers
   * no longer manage assignments (2026-11-26), the assignments page.
   */
  exceptRoleKeysOnly?: readonly string[]
  roles?: undefined
  roleKeys?: undefined
  exceptRoleKeys?: undefined
}

/**
 * A screen served by ownership, without a permission key (J-F04 — «my classes»,
 * API-060; J-F11 — «my lessons», API-101; J-F42 — «my assignments», API-112): shown to a user holding ANY of these server role keys — the rule the
 * server applies (`seesChildren()` looks at the `guardian` key, a student's
 * enrollments follow the `student` role), not the single UI role, so a teacher
 * who is also a guardian still sees it.
 */
interface RoleKeyGatedItem extends NavItemBase {
  roleKeys: readonly string[]
  /**
   * Hidden from a viewer who holds ANY of these server role keys, whatever else they hold (CH-0402): «my lessons» is a
   * guardian's page, and a guardian who also studies finds their own lessons in «مدرستي», «دوراتي» and the timetable.
   */
  exceptRoleKeys?: readonly string[]
  roles?: undefined
  permissions?: undefined
  exceptRoleKeysOnly?: undefined
}

export type NavItem = RoleGatedItem | PermissionGatedItem | RoleKeyGatedItem

/** Every known UI role (not a user without one). */
const KNOWN_ROLES: readonly Role[] = ROLES

export const NAV_ITEMS: readonly NavItem[] = [
  // The landing page of every signed-in user (and the exit of the 403 page).
  { key: 'dashboard', path: '/', labelKey: 'nav.dashboard', icon: createElement(DashboardOutlined), roles: 'everyone', module: 'MOD-FE-01' },
  // J-F70 (Jallal's request, 2026-11-26): the users page is the office's — a teacher holds `users.read` by seed (the reduced
  // projection, which other screens read) but has no use for the page, so a viewer whose role keys are only teacher and/or
  // learner keys gets no entry, no route (403), no search group and no «add» card; any other role key keeps it.
  { key: 'users', path: '/users', labelKey: 'nav.users', icon: createElement(TeamOutlined), permissions: ['users.read'], exceptRoleKeysOnly: ['teacher', 'student', 'guardian'], module: 'MOD-03' },
  { key: 'roles', path: '/settings/roles', labelKey: 'nav.roles', icon: createElement(SafetyOutlined), permissions: ['roles.manage'], module: 'MOD-03' },
  // MOD-04-T05 (CH-0047): gated by the key the server enforces (ADR-042 pattern) — staff see it too. J-F71 (Jallal's request,
  // 2026-11-26): «الدورات والمستويات» is the office's catalog screen — a teacher reads the published courses there with
  // `courses.read` but has no use for the page (their classes, lessons and exams have their own), so the teachers are
  // excepted like the learners; the key stays theirs on the server (API-226 and the lesson forms read with it).
  { key: 'courses', path: '/courses', labelKey: 'nav.courses', icon: createElement(BookOutlined), permissions: ['courses.read'], exceptRoleKeysOnly: ['teacher', 'student', 'guardian'], module: 'MOD-04' },
  // MOD-05 (J-F01): the classes API is real — gated by the one key every read of `/api/classes` requires
  // (`classes.read` at controller level; `classes.manage` only adds writes, so alone it would get a 403 on the list —
  // owner review of PR #26). A teacher (classes.read) sees only assigned classes (D-R16). J-F72 (Jallal's request,
  // 2026-11-26): a teacher-only viewer, who has no «الدورات والمستويات» since J-F71, reads this entry as «الدورات».
  // PORTAL-04-ADMIN-SIMPLIFY (2026-11-26): classes are an internal mechanism, not a section of the admin interface (a
  // course opens for subscription through its automatic general class — courses/courses.openEnrollment.ts; teachers are
  // assigned and students enrolled from the course drawer): the entry stays in the menu of a teacher-only viewer alone
  // (their «الدورات»), and for everyone else the route opens by its address only, behind this same gate.
  { key: 'classes', path: '/classes', labelKey: 'nav.classes', teacherLabelKey: 'nav.classesForTeacher', icon: createElement(AppstoreOutlined), permissions: ['classes.read'], inMenu: 'teacherOnly', module: 'MOD-05' },
  // MOD-21: the school — grades → sections → subjects → teachers and students. Every route of /api/school needs
  // `classes.manage` (admins and staff by seed; no teacher or learner holds it); the students, the teachers and the
  // results add their own keys, which the pages read.
  { key: 'school', path: '/school', labelKey: 'nav.school', icon: createElement(ApartmentOutlined), permissions: ['classes.manage'], module: 'MOD-21' },
  // MOD-21: «موادي الدراسية» — the school subjects the caller teaches, by ownership (GET /api/me/school/teaching).
  { key: 'mySubjects', path: '/my-subjects', labelKey: 'nav.mySubjects', icon: createElement(BookOutlined), roleKeys: ['teacher'], module: 'MOD-21' },
  // MOD-21: «مدرستي» — a student's own section and its subjects, by ownership (GET /api/me/school); «دوراتي» keeps the courses.
  { key: 'mySchool', path: '/my-school', labelKey: 'nav.mySchool', icon: createElement(ApartmentOutlined), roleKeys: ['student', 'guardian'], module: 'MOD-21' },
  // MOD-05 (J-F04): «my classes» (API-060) needs no permission key — ownership; shown to whoever holds the
  // `student` or `guardian` server role, as the server reads them (an admin or a teacher alone gets an empty list).
  { key: 'myClasses', path: '/my-classes', labelKey: 'nav.myClasses', icon: createElement(ReadOutlined), roleKeys: ['student', 'guardian'], module: 'MOD-05' },
  // MOD-19 (roadmap §4p): «explore courses» (API-219/220 read with `courses.read`, every seeded role holds it) and «my courses»
  // (API-060 + API-222, ownership) for the learners — the server role keys, like «my classes»; enrolling oneself needs
  // `enrollments.self_enroll` and the `student` role, which the page reads from the server's `selfService`.
  { key: 'catalog', path: '/catalog', labelKey: 'nav.catalog', icon: createElement(CompassOutlined), roleKeys: ['student', 'guardian'], module: 'MOD-19' },
  // TSK-098 (roadmap §4x): «الدبلومات» for the office — any of the three keys its tabs act with (diplomas, batches,
  // students); «دبلوماتي» for the learners by the server role keys, like «دوراتي».
  { key: 'diplomas', path: '/diplomas', labelKey: 'nav.diplomas', icon: createElement(DeploymentUnitOutlined), permissions: ['courses.manage', 'classes.manage', 'enrollments.manage'], module: 'TSK-098' },
  // «استكشف الدبلومات» — the diplomas' own catalog, apart from the courses' (a diploma is a series, not a course).
  { key: 'exploreDiplomas', path: '/catalog/diplomas', labelKey: 'nav.exploreDiplomas', icon: createElement(CompassOutlined), roleKeys: ['student', 'guardian'], module: 'TSK-098' },
  { key: 'myDiplomas', path: '/my-diplomas', labelKey: 'nav.myDiplomas', icon: createElement(DeploymentUnitOutlined), roleKeys: ['student', 'guardian'], module: 'TSK-098' },
  // MOD-19: the office's requests (API-224/225) — the one key every read requires; teachers hold it not (seed).
  { key: 'enrollmentRequests', path: '/enrollment-requests', labelKey: 'nav.enrollmentRequests', icon: createElement(SolutionOutlined), permissions: ['enrollments.manage'], module: 'MOD-19' },
  // MOD-07 (J-F05): the schedule API is real — «my schedule» needs `schedule.read` (every seeded role holds it) and the
  // academy view `schedule.manage` or `classes.manage` (D-R27); any of the three shows the entry (ADR-042 pattern).
  { key: 'schedule', path: '/schedule', labelKey: 'nav.schedule', icon: createElement(CalendarOutlined), permissions: ['schedule.read', 'schedule.manage', 'classes.manage'], module: 'MOD-07' },
  // CH-0370: «طلابي» — the students of the classes the teacher teaches (API-301/302), read only; for the `teacher` role key.
  { key: 'myStudents', path: '/my-students', labelKey: 'nav.myStudents', icon: createElement(TeamOutlined), roleKeys: ['teacher'], module: 'MOD-05' },
  // CH-0374: a teacher-only viewer (`teacher`, also with `guardian`) has no «الدروس», «الواجبات» or «الاختبارات» entry —
  // they manage them inside each class's page (/classes/:classId); an admin keeps the three academy-wide lists.
  // MOD-06 (J-F09): the lessons API is real — gated by the one key every read of `/api/lessons` requires (`lessons.read` at
  // controller level; `lessons.manage` only adds writes). Staff gain the entry (the seed grants them lessons.read); a student
  // holds it too but is assigned to no class, so the server would answer an empty list there — learner-only viewers are
  // excepted (`exceptRoleKeysOnly`); their own lessons are in «مدرستي», «دوراتي» and the timetable, a guardian's
  // children's in «my lessons» (CH-0402).
  { key: 'lessons', path: '/lessons', labelKey: 'nav.lessons', icon: createElement(PlayCircleOutlined), permissions: ['lessons.read'], exceptRoleKeysOnly: ['teacher', 'student', 'guardian'], module: 'MOD-06' },
  // MOD-06 (J-F11): «my lessons» (API-101) needs no permission key — ownership, the API-060 rule. CH-0402: «دروسي» left
  // the student's interface — a student's lessons live in «مدرستي» per subject, in «دوراتي» per course and in «الجدول
  // الزمني» by date, so the same lesson is never looked for in two places. A guardian keeps the page: it is the one list
  // of their children's lessons (a teacher who is also a guardian keeps it too). A viewer holding the `student` key gets
  // no entry, even when also a guardian; for them the router turns /my-lessons into a resolver (StudentLessonsRedirect)
  // that opens a class's content — the address the lesson notifications name. A teacher or an admin alone gets no entry.
  { key: 'myLessons', path: '/my-lessons', labelKey: 'nav.myLessons', icon: createElement(PlaySquareOutlined), roleKeys: ['guardian'], exceptRoleKeys: ['student'], module: 'MOD-06' },
  // MOD-08 (J-F38): the assignments API is real — gated by the one key every read of `/api/assignments` requires
  // (`assignments.read` at controller level; `assignments.manage` only adds writes), with the learners excepted (roadmap
  // §4g T06): students and guardians hold the key by seed but are assigned to no class, so the list would stay empty —
  // their own assignments come with «my assignments» (API-112, MOD-08-T04). Staff hold no assignments.* key (matrix 7.2).
  // Teachers no longer manage assignments (2026-11-26 — the seeded `teacher` role lost assignments.read|manage|grade): a
  // viewer whose role keys are only teacher and/or learner keys gets no entry, no route (403), no search group and no
  // «review submissions» action — a teacher who is also a guardian holds assignments.read through the guardian role and
  // is excepted all the same, like the users page (J-F70); any other role key (staff, an admin, a custom role) keeps it.
  {
    key: 'assignments',
    path: '/assignments',
    labelKey: 'nav.assignments',
    icon: createElement(FileTextOutlined),
    permissions: ['assignments.read'],
    exceptRoleKeysOnly: ['teacher', 'student', 'guardian'],
    module: 'MOD-08',
  },
  // MOD-08 (J-F42): «my assignments» (API-112) needs no permission key — ownership, the API-060 rule (D-R40); shown to whoever
  // holds the `student` or `guardian` server role, like «my lessons» (a teacher who is also a guardian keeps it — as a
  // learner's page; a teacher or an admin alone gets no entry — the server would answer an empty list). Submitting from the
  // page needs `assignments.submit` on top (the student's seed key); a guardian reads and never submits.
  { key: 'myAssignments', path: '/my-assignments', labelKey: 'nav.myAssignments', icon: createElement(FileDoneOutlined), roleKeys: ['student', 'guardian'], module: 'MOD-08' },
  // MOD-09 (J-F50): «my exams» (API-121) needs no permission key — ownership, the API-060 rule (D-R48, as «my assignments»);
  // «my grades» (API-129) adds the keys of matrix 7.2 to the same ownership (grades.read_own for one's own enrollments,
  // grades.read_linked for the children's) and answers 403 to a caller holding neither. Both follow the `student` and
  // `guardian` server role keys like the other learner pages (a teacher who is also a guardian keeps them; a teacher or an
  // admin alone gets no entry); a learner role that lost both grades keys still reaches «my grades», which words the refusal.
  { key: 'myExams', path: '/my-exams', labelKey: 'nav.myExams', icon: createElement(ScheduleOutlined), roleKeys: ['student', 'guardian'], module: 'MOD-09' },
  { key: 'myGrades', path: '/my-grades', labelKey: 'nav.myGrades', icon: createElement(TrophyOutlined), roleKeys: ['student', 'guardian'], module: 'MOD-09' },
  // MOD-10 (J-F51): «my certificates» (API-135) — ownership with the 7.2 keys (`certificates.read_own` for one's own,
  // `certificates.read_linked` with the guardian role for a child's — D-R57); shown to whoever holds the `student` or
  // `guardian` server role key, like «my assignments» (MOD-12 notifications link here). A learner whose role lost both
  // keys reaches the page and gets the server's 403 message.
  { key: 'myCertificates', path: '/my-certificates', labelKey: 'nav.myCertificates', icon: createElement(TrophyOutlined), roleKeys: ['student', 'guardian'], module: 'MOD-10' },
  // MOD-09 (J-F45): the exams API is real — gated by the one key every read of `/api/exams` requires (`exams.read` at
  // controller level; `exams.manage` and `exams.grade` only add writes), with the learners excepted (the teachers keep it):
  // students and guardians hold the key by seed but are assigned to no class, so the list would stay empty — their own exams
  // come with «my exams» (API-121, a later part of MOD-09-T08). Staff hold no exams.* key (matrix 7.2).
  {
    key: 'exams',
    path: '/exams',
    labelKey: 'nav.exams',
    icon: createElement(FormOutlined),
    permissions: ['exams.read'],
    exceptRoleKeysOnly: ['teacher', 'student', 'guardian'],
    module: 'MOD-09',
  },
  // MOD-09 phase 2 (roadmap §4r): the question banks (API-260..API-269) — every route needs `questions.manage`, which the
  // seed gives teachers and admins and no learner; the server decides which banks each of them sees (D-R162).
  { key: 'questionBanks', path: '/question-banks', labelKey: 'nav.questionBanks', icon: createElement(QuestionCircleOutlined), permissions: ['questions.manage'], module: 'MOD-09' },
  // MOD-10 (J-F51): the certificates API is real — the list, the details and a class's preview open with
  // `certificates.read_all` OR `certificates.issue` (D-R57: staff issue without read_all), so either key shows the entry.
  // No learner holds either by seed (they read theirs in «my certificates»), so nobody is excepted; teachers hold none.
  { key: 'certificates', path: '/certificates', labelKey: 'nav.certificates', icon: createElement(SafetyCertificateOutlined), permissions: ['certificates.read_all', 'certificates.issue'], module: 'MOD-10' },
  { key: 'payments', path: '/payments', labelKey: 'nav.payments', icon: createElement(CreditCardOutlined), permissions: ['invoices.read_all', 'invoices.manage', 'payments.record', 'invoices.read_own', 'invoices.read_linked'], module: 'MOD-11' },
  { key: 'notifications', path: '/notifications', labelKey: 'nav.notifications', icon: createElement(BellOutlined), roles: KNOWN_ROLES, module: 'MOD-12' },
  { key: 'reports', path: '/reports', labelKey: 'nav.reports', icon: createElement(BarChartOutlined), permissions: ['reports.attendance.view', 'reports.academic.view', 'reports.financial.view'], module: 'MOD-13' },
  { key: 'audit', path: '/audit-logs', labelKey: 'nav.audit', icon: createElement(AuditOutlined), permissions: ['audit.read'], module: 'MOD-03' },
  // MOD-02/MOD-14 minimum (CH-0036): the general tab is real, so the entry moved from the role matrix to the
  // catalog keys (either one shows it; saving needs `manage`). By default only academy_admin holds them — no visible change.
  { key: 'settings', path: '/settings', labelKey: 'nav.settings', icon: createElement(SettingOutlined), permissions: ['academy.settings.read', 'academy.settings.manage'], module: 'MOD-14' },
  // Homepage images: the tab of the settings that replaces the four pictures of /home lives under
  // /settings/homepage-images behind the one key every route of /api/academy/homepage-images requires
  // (`academy.settings.manage`; by seed only academy_admin holds it) — management only, like the grade schemes.
  { key: 'homepageImages', path: '/settings/homepage-images', labelKey: 'nav.homepageImages', icon: createElement(PictureOutlined), permissions: ['academy.settings.manage'], module: 'MOD-14' },
  // MOD-02-T06 screen: the branches tab of the settings lives under /settings/branches behind the one key the server enforces for writes.
  { key: 'branches', path: '/settings/branches', labelKey: 'nav.branches', icon: createElement(EnvironmentOutlined), permissions: ['branches.manage'], module: 'MOD-02' },
  // J-F06 (MOD-07-T02 screen): the rooms tab of the settings lives under /settings/rooms behind the one key the server
  // enforces for writes (`schedule.manage` — reads need no key, D-R27; by seed only academy_admin holds it).
  { key: 'rooms', path: '/settings/rooms', labelKey: 'nav.rooms', icon: createElement(HomeOutlined), permissions: ['schedule.manage'], module: 'MOD-07' },
  // J-F44 (MOD-09-T08 part a): the grade schemes tab of the settings lives under /settings/grade-schemes behind the one key
  // every write of /api/grade-schemes requires (`academy.settings.manage` — reads need none, D-R46; by seed only academy_admin
  // holds it). The `settings` entry above opens with `academy.settings.read` too; this one is management only.
  {
    key: 'gradeSchemes',
    path: '/settings/grade-schemes',
    labelKey: 'nav.gradeSchemes',
    icon: createElement(PercentageOutlined),
    permissions: ['academy.settings.manage'],
    module: 'MOD-09',
  },
]

/** True when the viewer holds at least one server role key and every one of them is in `keys`. */
function holdsOnly(viewer: NavViewer, keys: readonly string[]): boolean {
  return viewer.roles.length > 0 && viewer.roles.every((key) => keys.includes(key))
}

/**
 * Whether the viewer sees an entry: by permission when the entry names keys (unless every role key the viewer holds
 * is one the entry excepts), by server role keys when it names those (unless the viewer holds one it excepts), else
 * by the role matrix.
 */
export function sees(item: NavItem, viewer: NavViewer): boolean {
  if (item.permissions) {
    if (item.exceptRoleKeysOnly && holdsOnly(viewer, item.exceptRoleKeysOnly)) return false
    return item.permissions.some((key) => viewer.permissions.includes(key))
  }
  if (item.roleKeys) {
    if (item.exceptRoleKeys?.some((key) => viewer.roles.includes(key))) return false
    return item.roleKeys.some((key) => viewer.roles.includes(key))
  }
  if (item.roles === 'everyone') return true
  return viewer.role !== null && item.roles.includes(viewer.role)
}

/** The menu group an academy that offers only one side leaves out (UX-02, D-R214). */
const GROUP_HIDDEN_BY: Partial<Record<AcademyOffering, readonly NavGroupKey[]>> = { school: ['courses', 'diplomas'], courses: ['school'] }

/** True when the academy's offering leaves this entry out of the menus, the search and the home pages. */
export function hiddenByOffering(navKey: string, offering: AcademyOffering | undefined): boolean {
  const hidden = offering ? (GROUP_HIDDEN_BY[offering] ?? []) : []
  return NAV_GROUPS.some((group) => hidden.includes(group.key) && group.items.includes(navKey))
}

/** The menu's entries for this viewer: those they may open, less the ones kept out of their menu (`inMenu`) or the academy's (UX-02). */
export function navFor(viewer: NavViewer): NavItem[] {
  return NAV_ITEMS.filter((item) => (item.inMenu !== 'teacherOnly' || teachesOnly(viewer)) && !hiddenByOffering(item.key, viewer.offering) && sees(item, viewer))
}

/** A shortcut to an entry (a dashboard card, a search group): the viewer may open it AND the academy offers its side. */
export function showsEntry(viewer: NavViewer, navKey: string): boolean {
  return !hiddenByOffering(navKey, viewer.offering) && canAccess(viewer, navKey)
}

/** The role keys of a teacher-only viewer: a teacher, possibly also a student or a guardian, and nothing else (J-F70..J-F72). */
const TEACHER_ONLY_ROLE_KEYS: readonly string[] = ['teacher', 'student', 'guardian']

/** True for a viewer who teaches and holds no office role (staff, admin, a custom role) — the viewer J-F70..J-F72 serve. */
export function teachesOnly(viewer: Pick<NavViewer, 'roles'>): boolean {
  return viewer.roles.includes('teacher') && viewer.roles.every((key) => TEACHER_ONLY_ROLE_KEYS.includes(key))
}

/** The i18n key of an entry's name for this viewer: its `teacherLabelKey` for a teacher-only viewer, else `labelKey` (J-F72). */
export function navLabelKey(item: NavItem, viewer: Pick<NavViewer, 'roles'>): string {
  return item.teacherLabelKey && teachesOnly(viewer) ? item.teacherLabelKey : item.labelKey
}

/** The titled sections of the side menu («Admin Dashboard Modern Redesign», 2026-11-22). */
export type NavGroupKey = 'home' | 'academy' | 'school' | 'courses' | 'diplomas' | 'mine' | 'academics' | 'assessment' | 'finance' | 'followUp' | 'system'

interface NavGroupDefinition {
  key: NavGroupKey
  /** The section's heading (`nav.groups.*`); null for the landing page, which heads the menu on its own. */
  labelKey: string | null
  /** `NAV_ITEMS` keys, in the order the section shows them. */
  items: readonly string[]
}

/**
 * Where each entry sits in the grouped menu: every `NAV_ITEMS` key in exactly one
 * section (navigation.test.ts). The sections only arrange what `navFor()` lets through — they never show or hide an entry. «My pages» holds the
 * ownership pages, which only a teacher or an admin who is also a student or a guardian sees beside the staff ones; a
 * learner-only viewer keeps the flat menu (AppLayout).
 */
export const NAV_GROUPS: readonly NavGroupDefinition[] = [
  { key: 'home', labelKey: null, items: ['dashboard'] },
  { key: 'academy', labelKey: 'nav.groups.academy', items: ['users'] },
  // CH-0446 (Muhammad Geabel, 2026-12-06): the school and the training courses are two separate groups for every role —
  // the office's «الفصول الدراسية» / the teacher's «موادي الدراسية» / the learner's «مدرستي» under «المدرسة», and the
  // courses, their requests, classes and certificates (school subjects issue none) under «الدورات».
  { key: 'school', labelKey: 'nav.groups.school', items: ['school', 'mySubjects', 'mySchool'] },
  { key: 'courses', labelKey: 'nav.groups.courses', items: ['courses', 'enrollmentRequests', 'classes', 'myClasses', 'catalog', 'certificates', 'myCertificates'] },
  // TSK-098: the diplomas — the third side beside the school and the courses (a courses-only academy keeps them).
  { key: 'diplomas', labelKey: 'nav.groups.diplomas', items: ['diplomas', 'exploreDiplomas', 'myDiplomas'] },
  { key: 'mine', labelKey: 'nav.groups.mine', items: ['myAssignments', 'myExams', 'myGrades'] },
  // A guardian's «حصص أبنائي» sits by the timetable: both are about when.
  { key: 'academics', labelKey: 'nav.groups.academics', items: ['myStudents', 'lessons', 'schedule', 'myLessons'] },
  { key: 'assessment', labelKey: 'nav.groups.assessment', items: ['assignments', 'exams', 'questionBanks'] },
  { key: 'finance', labelKey: 'nav.groups.finance', items: ['payments'] },
  { key: 'followUp', labelKey: 'nav.groups.followUp', items: ['reports', 'notifications'] },
  { key: 'system', labelKey: 'nav.groups.system', items: ['settings', 'homepageImages', 'branches', 'rooms', 'gradeSchemes', 'roles', 'audit'] },
]

export interface NavGroup {
  key: NavGroupKey
  labelKey: string | null
  /** The section's entries the viewer sees, never empty. */
  items: NavItem[]
}

/** The viewer's entries (exactly those of `navFor()`) arranged by section; a section with none of them is left out. */
export function navGroupsFor(viewer: NavViewer): NavGroup[] {
  const visible = new Map(navFor(viewer).map((item) => [item.key, item]))
  return NAV_GROUPS.map((group) => ({
    key: group.key,
    labelKey: group.labelKey,
    items: group.items.flatMap((key) => {
      const item = visible.get(key)
      return item ? [item] : []
    }),
  })).filter((group) => group.items.length > 0)
}

/**
 * UI-level gate behind `RequireAccess` (not a security boundary — the server enforces permissions). It answers for an
 * entry kept out of the viewer's menu too (`inMenu`), so that page still opens by its address.
 */
export function canAccess(viewer: NavViewer, navKey: string): boolean {
  const item = NAV_ITEMS.find((entry) => entry.key === navKey)
  return item ? sees(item, viewer) : false
}
