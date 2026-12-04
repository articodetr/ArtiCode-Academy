// The curriculum editor ↔ API-227 body (MOD-20, roadmap §4q — D-R130/D-R135), as
// pure rules unit-tested in curriculum.plan.test.ts. The editor holds a draft:
// the levels in order, each with its lessons in order, and the lessons outside
// every level (the trailing group). The PUT body is the COMPLETE structure — a
// level or lesson with an `id` is kept, without one it is created, a missing
// one is deleted; positions are the order of the body. An existing level or
// lesson keeps a Turkish text the editor does not show. The unchanged
// structure is never sent: the server would write nothing anyway. LRN-T06: a
// new lesson starts as an unpublished draft (D-R144) — «publish level» and
// «publish all» only switch the draft's flags, the usual ONE PUT sends them —
// and a level may open some days after its class starts (`releaseAfterDays`,
// D-R145), part of the body and of the dirty check like its texts.
// TSK-091 (local): a level may hold units («الوحدات»), each with its own lessons; a
// level's `lessons` are its direct lessons (before its units). A lesson's group is
// a level key, a unit key or `LOOSE_GROUP`; moving a lesson between units is a
// move between groups. Removing a unit keeps its lessons: they go to the end of
// its level's direct lessons (the save deletes nothing a teacher did not remove).
import type { Curriculum, CurriculumInput, CurriculumItem, CurriculumItemInput, CurriculumSection, CurriculumSectionInput, CurriculumUnit, CurriculumUnitInput } from '../api/curriculum'
import {
  CURRICULUM_ITEMS_MAX,
  CURRICULUM_SECTIONS_MAX,
  CURRICULUM_TEXT_MAX,
  CURRICULUM_UNITS_MAX,
  CURRICULUM_UNITS_PER_SECTION_MAX,
  LESSON_MINUTES_MAX,
  RELEASE_AFTER_DAYS_MAX,
} from '../api/curriculum'
import type { LocalizedLabel } from '../api/users'
import { englishWithoutArabic, localizedOf, sameLabel } from '../courses/courses.form'

/** The key of the trailing group of lessons outside every level. */
export const LOOSE_GROUP = 'loose'

export interface LessonDraft {
  /** Stable client key: the id of a saved lesson, else a generated one. */
  key: string
  /** Present for a lesson the server already holds. */
  id?: string
  titleAr: string
  titleEn: string
  descriptionAr: string
  descriptionEn: string
  estimatedMinutes: number | null
  isRequired: boolean
  isPublished: boolean
}

export interface LevelDraft {
  key: string
  id?: string
  titleAr: string
  titleEn: string
  descriptionAr: string
  descriptionEn: string
  /** Days after the class's start day before learners may open the level (D-R145); null = at once. */
  releaseAfterDays: number | null
  /** The level's direct lessons (shown and learnt before its units). */
  lessons: LessonDraft[]
  /** TSK-091 (local): the level's units in order. */
  units: UnitDraft[]
}

/** TSK-091 (local): a unit of a level, with its lessons in order. */
export interface UnitDraft {
  key: string
  id?: string
  titleAr: string
  titleEn: string
  descriptionAr: string
  descriptionEn: string
  lessons: LessonDraft[]
}

export interface CurriculumDraft {
  levels: LevelDraft[]
  /** The lessons outside every level, in order. */
  loose: LessonDraft[]
}

export type LessonPatch = Partial<Omit<LessonDraft, 'key' | 'id'>>
export type LevelPatch = Partial<Omit<LevelDraft, 'key' | 'id' | 'lessons' | 'units'>>
export type UnitPatch = Partial<Omit<UnitDraft, 'key' | 'id' | 'lessons'>>

// --- From the server -------------------------------------------------------

export function lessonDraftOf(item: CurriculumItem): LessonDraft {
  return {
    key: item.id,
    id: item.id,
    titleAr: item.title.ar,
    titleEn: item.title.en ?? '',
    descriptionAr: item.description?.ar ?? '',
    descriptionEn: item.description?.en ?? '',
    estimatedMinutes: item.estimatedMinutes,
    isRequired: item.isRequired,
    isPublished: item.isPublished,
  }
}

/** TSK-091: a unit of a level as the editor holds it, with the level's lessons that name it. */
export function unitDraftOf(unit: CurriculumUnit, items: readonly CurriculumItem[]): UnitDraft {
  return {
    key: unit.id,
    id: unit.id,
    titleAr: unit.title.ar,
    titleEn: unit.title.en ?? '',
    descriptionAr: unit.description?.ar ?? '',
    descriptionEn: unit.description?.en ?? '',
    lessons: items.filter((item) => item.unitId === unit.id).map(lessonDraftOf),
  }
}

/** The level's direct lessons: no unit, or a unit the level does not list (shown directly, as the server orders them). */
export function directItemsOf(section: CurriculumSection): CurriculumItem[] {
  const units = new Set((section.units ?? []).map((unit) => unit.id))
  return section.items.filter((item) => !item.unitId || !units.has(item.unitId))
}

export function levelDraftOf(section: CurriculumSection): LevelDraft {
  return {
    key: section.id,
    id: section.id,
    titleAr: section.title?.ar ?? '',
    titleEn: section.title?.en ?? '',
    descriptionAr: section.description?.ar ?? '',
    descriptionEn: section.description?.en ?? '',
    releaseAfterDays: section.releaseAfterDays ?? null,
    lessons: directItemsOf(section).map(lessonDraftOf),
    units: (section.units ?? []).map((unit) => unitDraftOf(unit, section.items)),
  }
}

export function curriculumDraftOf(curriculum: Curriculum): CurriculumDraft {
  return { levels: curriculum.sections.map(levelDraftOf), loose: curriculum.looseItems.map(lessonDraftOf) }
}

/** Every lesson of the curriculum in learning order (levels in order, then the loose lessons). */
export function itemsOf(curriculum: Curriculum): CurriculumItem[] {
  return [...curriculum.sections.flatMap((section) => section.items), ...curriculum.looseItems]
}

/** The curriculum with one lesson replaced by the server's answer of API-228 (the structure is untouched). */
export function withItem(curriculum: Curriculum, item: CurriculumItem): Curriculum {
  const swap = (items: CurriculumItem[]) => items.map((current) => (current.id === item.id ? item : current))
  return { ...curriculum, sections: curriculum.sections.map((section) => ({ ...section, items: swap(section.items) })), looseItems: swap(curriculum.looseItems) }
}

// --- Editing the draft -----------------------------------------------------

let draftSequence = 0

/** A client key for a level or lesson the server does not hold yet (never sent). */
export function newDraftKey(): string {
  draftSequence += 1
  return `new-${draftSequence}`
}

/** A new lesson: required, and an unpublished draft until its author publishes it (D-R144 — learners never see a lesson half written). */
export function emptyLessonDraft(key: string): LessonDraft {
  return { key, titleAr: '', titleEn: '', descriptionAr: '', descriptionEn: '', estimatedMinutes: null, isRequired: true, isPublished: false }
}

/** A new level: open at once (no `releaseAfterDays`), without units. */
export function emptyLevelDraft(key: string): LevelDraft {
  return { key, titleAr: '', titleEn: '', descriptionAr: '', descriptionEn: '', releaseAfterDays: null, lessons: [], units: [] }
}

/** TSK-091: a new unit, without lessons. */
export function emptyUnitDraft(key: string): UnitDraft {
  return { key, titleAr: '', titleEn: '', descriptionAr: '', descriptionEn: '', lessons: [] }
}

/** Every lesson of a level in learning order: its direct lessons, then its units' lessons. */
export function levelLessons(level: LevelDraft): LessonDraft[] {
  return [...level.lessons, ...level.units.flatMap((unit) => unit.lessons)]
}

/** Every lesson of the draft in learning order. */
export function draftLessons(draft: CurriculumDraft): LessonDraft[] {
  return [...draft.levels.flatMap(levelLessons), ...draft.loose]
}

export function lessonCount(draft: CurriculumDraft): number {
  return draftLessons(draft).length
}

export function unitCount(draft: CurriculumDraft): number {
  return draft.levels.reduce((sum, level) => sum + level.units.length, 0)
}

/** The group (`LOOSE_GROUP`, a level key or a unit key) that holds the lesson; null when no group does. */
export function groupOfLesson(draft: CurriculumDraft, lessonKey: string): string | null {
  if (draft.loose.some((lesson) => lesson.key === lessonKey)) return LOOSE_GROUP
  for (const level of draft.levels) {
    if (level.lessons.some((lesson) => lesson.key === lessonKey)) return level.key
    const unit = level.units.find((entry) => entry.lessons.some((lesson) => lesson.key === lessonKey))
    if (unit) return unit.key
  }
  return null
}

/** TSK-091: the level that holds a unit; null when none does. */
export function levelOfUnit(draft: CurriculumDraft, unitKey: string): LevelDraft | null {
  return draft.levels.find((level) => level.units.some((unit) => unit.key === unitKey)) ?? null
}

function lessonsOfGroup(draft: CurriculumDraft, groupKey: string): LessonDraft[] | null {
  if (groupKey === LOOSE_GROUP) return draft.loose
  for (const level of draft.levels) {
    if (level.key === groupKey) return level.lessons
    const unit = level.units.find((entry) => entry.key === groupKey)
    if (unit) return unit.lessons
  }
  return null
}

/** Applies `map` to every group's lessons: each level's direct lessons, each unit's, then the loose ones. */
function mapGroups(draft: CurriculumDraft, map: (lessons: LessonDraft[], groupKey: string, levelKey: string | null) => LessonDraft[]): CurriculumDraft {
  return {
    levels: draft.levels.map((level) => ({
      ...level,
      lessons: map(level.lessons, level.key, level.key),
      units: level.units.map((unit) => ({ ...unit, lessons: map(unit.lessons, unit.key, level.key) })),
    })),
    loose: map(draft.loose, LOOSE_GROUP, null),
  }
}

function moved<T>(list: readonly T[], from: number, to: number): T[] {
  if (from < 0 || to < 0 || from >= list.length || to >= list.length || from === to) return [...list]
  const next = [...list]
  const [entry] = next.splice(from, 1)
  next.splice(to, 0, entry!)
  return next
}

export function addLevel(draft: CurriculumDraft, key: string): CurriculumDraft {
  return { ...draft, levels: [...draft.levels, emptyLevelDraft(key)] }
}

export function updateLevel(draft: CurriculumDraft, levelKey: string, patch: LevelPatch): CurriculumDraft {
  return { ...draft, levels: draft.levels.map((level) => (level.key === levelKey ? { ...level, ...patch } : level)) }
}

/** Removes a level together with its lessons and units (the save deletes them). */
export function removeLevel(draft: CurriculumDraft, levelKey: string): CurriculumDraft {
  return { ...draft, levels: draft.levels.filter((level) => level.key !== levelKey) }
}

export function moveLevel(draft: CurriculumDraft, levelKey: string, delta: -1 | 1): CurriculumDraft {
  const index = draft.levels.findIndex((level) => level.key === levelKey)
  return { ...draft, levels: moved(draft.levels, index, index + delta) }
}

/** TSK-091: a new unit at the end of a level. */
export function addUnit(draft: CurriculumDraft, levelKey: string, key: string): CurriculumDraft {
  return { ...draft, levels: draft.levels.map((level) => (level.key === levelKey ? { ...level, units: [...level.units, emptyUnitDraft(key)] } : level)) }
}

export function updateUnit(draft: CurriculumDraft, unitKey: string, patch: UnitPatch): CurriculumDraft {
  return { ...draft, levels: draft.levels.map((level) => ({ ...level, units: level.units.map((unit) => (unit.key === unitKey ? { ...unit, ...patch } : unit)) })) }
}

/** TSK-091: removes a unit; its lessons stay in the level, at the end of its direct lessons. */
export function removeUnit(draft: CurriculumDraft, unitKey: string): CurriculumDraft {
  return {
    ...draft,
    levels: draft.levels.map((level) => {
      const unit = level.units.find((entry) => entry.key === unitKey)
      return unit ? { ...level, lessons: [...level.lessons, ...unit.lessons], units: level.units.filter((entry) => entry.key !== unitKey) } : level
    }),
  }
}

/** TSK-091: up or down inside its level. */
export function moveUnit(draft: CurriculumDraft, unitKey: string, delta: -1 | 1): CurriculumDraft {
  return {
    ...draft,
    levels: draft.levels.map((level) => {
      const index = level.units.findIndex((unit) => unit.key === unitKey)
      return index < 0 ? level : { ...level, units: moved(level.units, index, index + delta) }
    }),
  }
}

export function addLesson(draft: CurriculumDraft, groupKey: string, key: string): CurriculumDraft {
  return mapGroups(draft, (lessons, group) => (group === groupKey ? [...lessons, emptyLessonDraft(key)] : lessons))
}

export function updateLesson(draft: CurriculumDraft, lessonKey: string, patch: LessonPatch): CurriculumDraft {
  return mapGroups(draft, (lessons) => lessons.map((lesson) => (lesson.key === lessonKey ? { ...lesson, ...patch } : lesson)))
}

export function removeLesson(draft: CurriculumDraft, lessonKey: string): CurriculumDraft {
  return mapGroups(draft, (lessons) => lessons.filter((lesson) => lesson.key !== lessonKey))
}

/** The lessons of the draft that are not published yet (a level's, or every lesson when `levelKey` is absent). */
export function unpublishedCount(draft: CurriculumDraft, levelKey?: string): number {
  const level = levelKey === undefined ? undefined : draft.levels.find((entry) => entry.key === levelKey)
  const lessons = levelKey === undefined ? draftLessons(draft) : level ? levelLessons(level) : []
  return lessons.filter((lesson) => !lesson.isPublished).length
}

/** «نشر المستوى»: every lesson of the level published — in the draft only, the save sends it (D-R144). */
export function publishLevel(draft: CurriculumDraft, levelKey: string): CurriculumDraft {
  if (unpublishedCount(draft, levelKey) === 0) return draft
  return mapGroups(draft, (lessons, _group, level) => (level === levelKey ? lessons.map((lesson) => (lesson.isPublished ? lesson : { ...lesson, isPublished: true })) : lessons))
}

/** «نشر الكل»: every lesson of the curriculum published, the ones outside the levels too — in the draft only (D-R144). */
export function publishAll(draft: CurriculumDraft): CurriculumDraft {
  if (unpublishedCount(draft) === 0) return draft
  return mapGroups(draft, (lessons) => lessons.map((lesson) => (lesson.isPublished ? lesson : { ...lesson, isPublished: true })))
}

/** Up or down inside its own group. */
export function moveLesson(draft: CurriculumDraft, lessonKey: string, delta: -1 | 1): CurriculumDraft {
  return mapGroups(draft, (lessons) => {
    const index = lessons.findIndex((lesson) => lesson.key === lessonKey)
    return index < 0 ? lessons : moved(lessons, index, index + delta)
  })
}

/** To the end of another group (a level key, a unit key or `LOOSE_GROUP`); the same group or an unknown one changes nothing. */
export function moveLessonTo(draft: CurriculumDraft, lessonKey: string, groupKey: string): CurriculumDraft {
  const from = groupOfLesson(draft, lessonKey)
  const exists = lessonsOfGroup(draft, groupKey) !== null
  if (from === null || from === groupKey || !exists) return draft
  const lesson = lessonsOfGroup(draft, from)!.find((entry) => entry.key === lessonKey)!
  return mapGroups(draft, (lessons, group) => {
    if (group === from) return lessons.filter((entry) => entry.key !== lessonKey)
    if (group === groupKey) return [...lessons, lesson]
    return lessons
  })
}

/**
 * Puts back the lessons the server refused to delete (409 lesson_has_progress — learners have progress on them):
 * each at its saved position in its saved level when that level is still in the draft, else outside every level.
 * A lesson still in the draft, or unknown to the saved curriculum, is left alone.
 */
export function restoreLessons(draft: CurriculumDraft, saved: Curriculum, itemIds: readonly string[]): CurriculumDraft {
  let next = draft
  for (const itemId of itemIds) {
    if (groupOfLesson(next, itemId) !== null) continue
    const section = saved.sections.find((entry) => entry.items.some((item) => item.id === itemId))
    const stored = section?.items.find((item) => item.id === itemId)
    const savedUnit = section && stored?.unitId ? (section.units ?? []).find((unit) => unit.id === stored.unitId) : undefined
    // The lesson's saved group: its unit, else its level's direct lessons, else the loose ones.
    const items = section ? (savedUnit ? section.items.filter((item) => item.unitId === savedUnit.id) : directItemsOf(section)) : saved.looseItems
    const index = items.findIndex((item) => item.id === itemId)
    if (index < 0) continue
    const lesson = lessonDraftOf(items[index]!)
    const level = section ? next.levels.find((entry) => entry.id === section.id) : undefined
    const unit = savedUnit ? next.levels.flatMap((entry) => entry.units).find((entry) => entry.id === savedUnit.id) : undefined
    const target = unit ? unit.key : level ? level.key : LOOSE_GROUP
    next = mapGroups(next, (lessons, group) => {
      if (group !== target) return lessons
      const copy = [...lessons]
      copy.splice(Math.min(index, copy.length), 0, lesson)
      return copy
    })
  }
  return next
}

// --- To the server ---------------------------------------------------------

/** One lesson of the body; only a filled description and a set estimate travel (absent = none). */
function lessonInputOf(draft: LessonDraft, previous: CurriculumItem | undefined): CurriculumItemInput {
  const item: CurriculumItemInput = {
    title: localizedOf(draft.titleAr, draft.titleEn, previous?.title.tr) ?? { ar: draft.titleAr.trim() },
    isRequired: draft.isRequired,
    isPublished: draft.isPublished,
  }
  if (draft.id) item.id = draft.id
  const description = localizedOf(draft.descriptionAr, draft.descriptionEn, previous?.description?.tr)
  if (description) item.description = description
  if (draft.estimatedMinutes !== null) item.estimatedMinutes = draft.estimatedMinutes
  return item
}

/** TSK-091: one unit of the body; only a filled description travels. A unit without an Arabic name keeps the stored one (the check refuses it first). */
function unitInputOf(draft: UnitDraft, previous: CurriculumUnit | undefined, items: ReadonlyMap<string, CurriculumItem>): CurriculumUnitInput {
  const unit: CurriculumUnitInput = {
    title: localizedOf(draft.titleAr, draft.titleEn, previous?.title.tr) ?? { ar: draft.titleAr.trim() },
    items: draft.lessons.map((lesson) => lessonInputOf(lesson, lesson.id ? items.get(lesson.id) : undefined)),
  }
  if (draft.id) unit.id = draft.id
  const description = localizedOf(draft.descriptionAr, draft.descriptionEn, previous?.description?.tr)
  if (description) unit.description = description
  return unit
}

/** One level of the body; only a filled title or description, a set `releaseAfterDays` and units travel (absent = none, open at once, no units). */
function levelInputOf(draft: LevelDraft, previous: CurriculumSection | undefined, items: ReadonlyMap<string, CurriculumItem>): CurriculumSectionInput {
  const level: CurriculumSectionInput = { items: draft.lessons.map((lesson) => lessonInputOf(lesson, lesson.id ? items.get(lesson.id) : undefined)) }
  if (draft.units.length > 0) {
    const units = new Map((previous?.units ?? []).map((unit) => [unit.id, unit]))
    level.units = draft.units.map((unit) => unitInputOf(unit, unit.id ? units.get(unit.id) : undefined, items))
  }
  if (draft.id) level.id = draft.id
  const title = localizedOf(draft.titleAr, draft.titleEn, previous?.title?.tr)
  if (title) level.title = title
  const description = localizedOf(draft.descriptionAr, draft.descriptionEn, previous?.description?.tr)
  if (description) level.description = description
  if (draft.releaseAfterDays !== null) level.releaseAfterDays = draft.releaseAfterDays
  return level
}

/** The PUT body of the draft: every level in order with its lessons, then the loose lessons (always present, even empty). */
export function buildCurriculumInput(draft: CurriculumDraft, saved: Curriculum): CurriculumInput {
  const sections = new Map(saved.sections.map((section) => [section.id, section]))
  const items = new Map(itemsOf(saved).map((item) => [item.id, item]))
  return {
    sections: draft.levels.map((level) => levelInputOf(level, level.id ? sections.get(level.id) : undefined, items)),
    looseItems: draft.loose.map((lesson) => lessonInputOf(lesson, lesson.id ? items.get(lesson.id) : undefined)),
  }
}

function sameLessons(inputs: readonly CurriculumItemInput[], stored: readonly CurriculumItem[]): boolean {
  return (
    inputs.length === stored.length &&
    inputs.every((input, index) => {
      const item = stored[index]!
      return (
        input.id === item.id &&
        sameLabel(input.title, item.title) &&
        sameLabel(input.description ?? null, item.description) &&
        (input.estimatedMinutes ?? null) === item.estimatedMinutes &&
        input.isRequired === item.isRequired &&
        input.isPublished === item.isPublished
      )
    })
  )
}

/** TSK-091: the body's units against the stored ones (same units, order, names and lessons). */
function sameUnits(inputs: readonly CurriculumUnitInput[], stored: CurriculumSection): boolean {
  const units = stored.units ?? []
  return (
    inputs.length === units.length &&
    inputs.every((input, index) => {
      const unit = units[index]!
      return (
        input.id === unit.id &&
        sameLabel(input.title, unit.title) &&
        sameLabel(input.description ?? null, unit.description) &&
        sameLessons(
          input.items,
          stored.items.filter((item) => item.unitId === unit.id),
        )
      )
    })
  )
}

/** The PUT body, or null when the draft equals the stored curriculum (same levels, units, lessons, order and values). */
export function planCurriculumSave(saved: Curriculum, draft: CurriculumDraft): CurriculumInput | null {
  const input = buildCurriculumInput(draft, saved)
  const unchanged =
    input.sections.length === saved.sections.length &&
    input.sections.every((level, index) => {
      const stored = saved.sections[index]!
      return (
        level.id === stored.id &&
        sameLabel(level.title ?? null, stored.title) &&
        sameLabel(level.description ?? null, stored.description) &&
        (level.releaseAfterDays ?? null) === (stored.releaseAfterDays ?? null) &&
        sameLessons(level.items, directItemsOf(stored)) &&
        sameUnits(level.units ?? [], stored)
      )
    }) &&
    sameLessons(input.looseItems ?? [], saved.looseItems)
  return unchanged ? null : input
}

/**
 * Whether the editor holds unsaved work (the drawer's KI-054 rule): the structure differs from the stored one by
 * the comparison the save uses, or a text holds what the save would drop — an English text without its Arabic one.
 * A change changed back, or a level or lesson added and removed again, counts as no change.
 */
export function curriculumHasChanges(saved: Curriculum, draft: CurriculumDraft): boolean {
  const dropsEnglish = (entry: { titleAr: string; titleEn: string; descriptionAr: string; descriptionEn: string }) =>
    englishWithoutArabic(entry.titleAr, entry.titleEn) || englishWithoutArabic(entry.descriptionAr, entry.descriptionEn)
  const units = draft.levels.flatMap((level) => level.units)
  return draft.levels.some(dropsEnglish) || units.some(dropsEnglish) || draftLessons(draft).some(dropsEnglish) || planCurriculumSave(saved, draft) !== null
}

// --- Checks before the save ------------------------------------------------

/** One refused field: the i18n key of its message and its interpolation values. */
export interface DraftProblem {
  key: string
  params?: Record<string, number>
}

/** The field of a problem: `${draftKey}:${field}`. */
export const problemKey = (draftKey: string, field: string) => `${draftKey}:${field}`

/** The structure-wide problems (`CURRICULUM_PROBLEM`). */
export const CURRICULUM_PROBLEM = 'curriculum'

/** What the server would refuse, by field — mirrors of the DTO rules (Arabic first, lengths, minutes, a level's days, the counts). */
export function curriculumProblems(draft: CurriculumDraft): Map<string, DraftProblem> {
  const problems = new Map<string, DraftProblem>()
  const text = (draftKey: string, field: string, value: string) => {
    if (value.trim().length > CURRICULUM_TEXT_MAX) problems.set(problemKey(draftKey, field), { key: 'curriculum.validation.maxLength', params: { max: CURRICULUM_TEXT_MAX } })
  }
  const arabicFirst = (draftKey: string, field: string, ar: string, en: string) => {
    if (englishWithoutArabic(ar, en)) problems.set(problemKey(draftKey, field), { key: 'curriculum.validation.arabicFirst' })
  }
  const checkTexts = (entry: LevelDraft | UnitDraft | LessonDraft) => {
    for (const field of ['titleAr', 'titleEn', 'descriptionAr', 'descriptionEn'] as const) text(entry.key, field, entry[field])
    arabicFirst(entry.key, 'titleEn', entry.titleAr, entry.titleEn)
    arabicFirst(entry.key, 'descriptionEn', entry.descriptionAr, entry.descriptionEn)
  }
  const checkLesson = (lesson: LessonDraft) => {
    checkTexts(lesson)
    if (!lesson.titleAr.trim()) problems.set(problemKey(lesson.key, 'titleAr'), { key: 'curriculum.validation.titleArRequired' })
    const minutes = lesson.estimatedMinutes
    if (minutes !== null && (!Number.isInteger(minutes) || minutes < 1 || minutes > LESSON_MINUTES_MAX)) {
      problems.set(problemKey(lesson.key, 'estimatedMinutes'), { key: 'curriculum.validation.minutes', params: { max: LESSON_MINUTES_MAX } })
    }
  }
  for (const level of draft.levels) {
    checkTexts(level)
    const days = level.releaseAfterDays
    if (days !== null && (!Number.isInteger(days) || days < 0 || days > RELEASE_AFTER_DAYS_MAX)) {
      problems.set(problemKey(level.key, 'releaseAfterDays'), { key: 'curriculum.validation.releaseDays', params: { max: RELEASE_AFTER_DAYS_MAX } })
    }
    level.lessons.forEach(checkLesson)
    for (const unit of level.units) {
      checkTexts(unit)
      // A unit is named (the server's title is required): «قصار السور».
      if (!unit.titleAr.trim()) problems.set(problemKey(unit.key, 'titleAr'), { key: 'curriculum.validation.unitTitleRequired' })
      unit.lessons.forEach(checkLesson)
    }
    if (level.units.length > CURRICULUM_UNITS_PER_SECTION_MAX) problems.set(problemKey(level.key, 'units'), { key: 'curriculum.unit.maxReached', params: { max: CURRICULUM_UNITS_PER_SECTION_MAX } })
  }
  draft.loose.forEach(checkLesson)
  if (draft.levels.length > CURRICULUM_SECTIONS_MAX) problems.set(CURRICULUM_PROBLEM, { key: 'curriculum.level.maxReached', params: { max: CURRICULUM_SECTIONS_MAX } })
  else if (lessonCount(draft) > CURRICULUM_ITEMS_MAX) problems.set(CURRICULUM_PROBLEM, { key: 'curriculum.lesson.maxReached', params: { max: CURRICULUM_ITEMS_MAX } })
  else if (unitCount(draft) > CURRICULUM_UNITS_MAX) problems.set(CURRICULUM_PROBLEM, { key: 'curriculum.unit.totalMaxReached', params: { max: CURRICULUM_UNITS_MAX } })
  return problems
}

/** TSK-091: a unit's name as typed (for its heading while editing); null without an Arabic name. */
export function draftUnitTitle(unit: UnitDraft): LocalizedLabel | null {
  return localizedOf(unit.titleAr, unit.titleEn)
}

/** A level's title as typed (for its heading while editing): Arabic required for it to count, as the save does. */
export function draftLevelTitle(level: LevelDraft): LocalizedLabel | null {
  return localizedOf(level.titleAr, level.titleEn)
}
