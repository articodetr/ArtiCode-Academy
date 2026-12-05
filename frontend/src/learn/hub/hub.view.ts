// Pure rules of the learner's courses (J-F64; since J-F67 shown on «دوراتي» — /my-classes — and since MOD-21 for a
// subject of «مدرستي», under its cards since CH-0403): which courses the learner studies, a course's counts, the lessons of a course as its panel
// shows them, and what a row offers. Every count and state is the server's (D-R133). Since CH-0402 «دروسي» is no
// longer a student's page, so the summary counts and the single list of every course's lessons it used are gone.
// Unit-tested in hub.view.test.ts.
import type { LearningWorkspace, MyLearningCourse, ProgressCounts, WorkspaceItem, WorkspaceSection, WorkspaceUnit } from '../../api/learning'
import { sectionUnitsOf } from '../learn.state'
import { byRecentActivity, isCourseDone } from '../../mySchool/mySchool.view'

export const HUB_FILTERS = ['all', 'live', 'recorded'] as const
export type HubFilter = (typeof HUB_FILTERS)[number]

/** The query parameters of the page. */
export const VIEW_PARAM = 'view'
export const SESSIONS_VIEW = 'sessions'
export const COURSE_PARAM = 'course'
export const LESSON_PARAM = 'lesson'

/** The address of «دروسي», which a guardian's learner home links to; a student's goes to the timetable (CH-0402). */
export const SESSIONS_PATH = `/my-lessons?${VIEW_PARAM}=${SESSIONS_VIEW}`

/** A course whose lessons a card of «فصولي» shows below the cards (`studyCourses()`): the learner's own, and one they can open. */
export function isStudyCourse(item: Pick<MyLearningCourse, 'relation' | 'canLearn'>): boolean {
  return item.relation === 'self' && item.canLearn
}

/**
 * The learner's own courses they can open, once each: the unfinished ones by latest activity, then the finished ones.
 * A child's course is a guardian's to follow, not to study (API-230 refuses it).
 */
export function studyCourses(items: readonly MyLearningCourse[]): MyLearningCourse[] {
  const seen = new Set<string>()
  const unique = items
    .filter(isStudyCourse)
    .sort(byRecentActivity)
    .filter((item) => {
      if (seen.has(item.course.id)) return false
      seen.add(item.course.id)
      return true
    })
  return [...unique.filter((item) => !isCourseDone(item)), ...unique.filter(isCourseDone)]
}

/** The course the address names when the learner studies it; none otherwise — «فصولي» shows a course only once chosen. */
export function chosenCourseOf(courses: readonly MyLearningCourse[], param: string | null): MyLearningCourse | null {
  return param ? (courses.find((item) => item.course.id === param) ?? null) : null
}

/** The counts of a course: the latest answer of this page when there is one, else API-229's. */
export function countsOf(item: MyLearningCourse, live: Readonly<Record<string, ProgressCounts>>): ProgressCounts {
  return live[item.course.id] ?? item.progress
}

export function matchesFilter(item: Pick<WorkspaceItem, 'kind'>, filter: HubFilter): boolean {
  if (filter === 'live') return item.kind === 'live'
  if (filter === 'recorded') return item.kind !== 'live'
  return true
}

export interface HubRow {
  item: WorkspaceItem
  /** The lesson's number in the whole course, whatever the filter shows. */
  number: number
}

export interface HubGroup {
  section: WorkspaceSection
  /** Every shown row of the level in learning order. */
  rows: HubRow[]
  /** TSK-091: the level's rows outside its units (all of them for a level without units). */
  direct: HubRow[]
  /** TSK-091: each unit with its shown rows; a unit the filter empties is left out. */
  units: { unit: WorkspaceUnit; rows: HubRow[] }[]
}

/** The lessons by level in learning order (TSK-091: each split by unit); a level the filter empties is left out. */
export function hubGroupsOf(workspace: LearningWorkspace, filter: HubFilter): HubGroup[] {
  let number = 0
  return workspace.sections
    .map((section) => {
      const rows = section.items.map((item) => ({ item, number: ++number })).filter((row) => matchesFilter(row.item, filter))
      const split = sectionUnitsOf(section)
      const direct = new Set(split.direct.map((item) => item.id))
      return {
        section,
        rows,
        direct: rows.filter((row) => direct.has(row.item.id)),
        units: split.units
          .map(({ unit }) => ({ unit, rows: rows.filter((row) => row.item.unitId === unit.id) }))
          .filter((group) => group.rows.length > 0),
      }
    })
    .filter((group) => group.rows.length > 0)
}

export type RowAction = 'play' | 'attend' | 'open'

/** What the row's main button says: a medium plays, a live lesson shows its sessions, anything else opens. */
export function rowActionOf(item: Pick<WorkspaceItem, 'kind'>): RowAction {
  if (item.kind === 'video' || item.kind === 'audio') return 'play'
  return item.kind === 'live' ? 'attend' : 'open'
}
