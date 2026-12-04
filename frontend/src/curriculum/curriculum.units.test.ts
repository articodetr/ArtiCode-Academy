// TEST-391 (local, provisional — TSK-091): units inside the levels, in the curriculum editor's pure rules — the draft
// of API-226 split into a level's direct lessons and its units, the unit edits (add, rename, move, remove keeping the
// lessons in the level), lessons moved into and out of a unit, the API-227 body with `units`, the dirty check and
// the local checks. A level without units drafts and saves exactly as before (no `units` key in its body).
import { describe, expect, it } from 'vitest'
import type { Curriculum } from '../api/curriculum'
import { CURRICULUM_UNITS_PER_SECTION_MAX } from '../api/curriculum'
import { ITEM_IDS, SECTION_IDS, makeCurriculum, makeCurriculumItem, makeCurriculumSection } from '../test/curriculum'
import { unitName } from './curriculum.format'
import {
  LOOSE_GROUP,
  addLesson,
  addUnit,
  buildCurriculumInput,
  curriculumDraftOf,
  curriculumHasChanges,
  curriculumProblems,
  draftLessons,
  groupOfLesson,
  lessonCount,
  moveLessonTo,
  moveUnit,
  planCurriculumSave,
  problemKey,
  publishLevel,
  removeUnit,
  unitCount,
  unpublishedCount,
  updateLesson,
  updateUnit,
} from './curriculum.plan'

const UNIT_IDS = ['0194a000-0000-7000-8000-00000000c001', '0194a000-0000-7000-8000-00000000c002'] as const
const keysOf = (lessons: { key: string }[]) => lessons.map((lesson) => lesson.key)

/** «أساسيات تلاوة القرآن الكريم»: «مقدمة» directly in the level, then «قصار السور» (الفاتحة، الإخلاص) and «أحكام التلاوة» (empty). */
function quranCurriculum(): Curriculum {
  return makeCurriculum({
    sections: [
      makeCurriculumSection({
        title: { ar: 'أساسيات تلاوة القرآن الكريم' },
        items: [
          makeCurriculumItem({ id: ITEM_IDS[0], sortOrder: 0, title: { ar: 'مقدمة' }, unitId: null }),
          makeCurriculumItem({ id: ITEM_IDS[1], sortOrder: 1, title: { ar: 'سورة الفاتحة' }, unitId: UNIT_IDS[0] }),
          makeCurriculumItem({ id: ITEM_IDS[2], sortOrder: 2, title: { ar: 'سورة الإخلاص' }, unitId: UNIT_IDS[0], isPublished: false }),
        ],
        units: [
          { id: UNIT_IDS[0], number: 1, sortOrder: 0, title: { ar: 'قصار السور' }, description: null },
          { id: UNIT_IDS[1], number: 2, sortOrder: 1, title: { ar: 'أحكام التلاوة' }, description: { ar: 'النون الساكنة' } },
        ],
      }),
    ],
    looseItems: [makeCurriculumItem({ id: ITEM_IDS[3], sortOrder: 3, title: { ar: 'مراجعة' }, unitId: null })],
  })
}

describe('curriculum units (TSK-091)', () => {
  it('drafts a level with units: its direct lessons, then each unit with its lessons; nothing to send while unchanged', () => {
    const saved = quranCurriculum()
    const draft = curriculumDraftOf(saved)
    const [level] = draft.levels
    expect(keysOf(level!.lessons)).toEqual([ITEM_IDS[0]])
    expect(level!.units.map((unit) => [unit.key, unit.titleAr, unit.descriptionAr, keysOf(unit.lessons)])).toEqual([
      [UNIT_IDS[0], 'قصار السور', '', [ITEM_IDS[1], ITEM_IDS[2]]],
      [UNIT_IDS[1], 'أحكام التلاوة', 'النون الساكنة', []],
    ])
    expect(keysOf(draftLessons(draft))).toEqual([ITEM_IDS[0], ITEM_IDS[1], ITEM_IDS[2], ITEM_IDS[3]])
    expect(lessonCount(draft)).toBe(4)
    expect(unitCount(draft)).toBe(2)
    expect(groupOfLesson(draft, ITEM_IDS[1])).toBe(UNIT_IDS[0])
    expect(planCurriculumSave(saved, draft)).toBeNull()
    expect(curriculumHasChanges(saved, draft)).toBe(false)
  })

  it('sends `units` only for a level that has some, each with its id, name, description and lessons', () => {
    const saved = quranCurriculum()
    expect(buildCurriculumInput(curriculumDraftOf(saved), saved).sections).toEqual([
      {
        id: SECTION_IDS[0],
        title: { ar: 'أساسيات تلاوة القرآن الكريم' },
        items: [{ id: ITEM_IDS[0], title: { ar: 'مقدمة' }, estimatedMinutes: 45, isRequired: true, isPublished: true }],
        units: [
          {
            id: UNIT_IDS[0],
            title: { ar: 'قصار السور' },
            items: [
              { id: ITEM_IDS[1], title: { ar: 'سورة الفاتحة' }, estimatedMinutes: 45, isRequired: true, isPublished: true },
              { id: ITEM_IDS[2], title: { ar: 'سورة الإخلاص' }, estimatedMinutes: 45, isRequired: true, isPublished: false },
            ],
          },
          { id: UNIT_IDS[1], title: { ar: 'أحكام التلاوة' }, description: { ar: 'النون الساكنة' }, items: [] },
        ],
      },
    ])
    // A level without units keeps the body it always had.
    const plain = makeCurriculum()
    expect(buildCurriculumInput(curriculumDraftOf(plain), plain).sections.every((section) => !('units' in section))).toBe(true)
  })

  it('adds a unit with a lesson, renames and reorders units, and moves lessons into and out of a unit', () => {
    const saved = quranCurriculum()
    let draft = addUnit(curriculumDraftOf(saved), SECTION_IDS[0], 'new-unit')
    draft = updateUnit(draft, 'new-unit', { titleAr: 'المراجعة' })
    draft = addLesson(draft, 'new-unit', 'new-lesson')
    draft = updateLesson(draft, 'new-lesson', { titleAr: 'مراجعة قصار السور' })
    draft = moveUnit(draft, UNIT_IDS[1], -1)
    draft = moveLessonTo(draft, ITEM_IDS[2], UNIT_IDS[1])
    draft = moveLessonTo(draft, ITEM_IDS[3], UNIT_IDS[0])
    draft = moveLessonTo(draft, ITEM_IDS[0], LOOSE_GROUP)
    const body = planCurriculumSave(saved, draft)
    expect(body).not.toBeNull()
    const [section] = body!.sections
    expect(section!.items.map((item) => item.title.ar)).toEqual([])
    expect(section!.units!.map((unit) => [unit.id, unit.title.ar, unit.items.map((item) => item.title.ar)])).toEqual([
      [UNIT_IDS[1], 'أحكام التلاوة', ['سورة الإخلاص']],
      [UNIT_IDS[0], 'قصار السور', ['سورة الفاتحة', 'مراجعة']],
      [undefined, 'المراجعة', ['مراجعة قصار السور']],
    ])
    expect(body!.looseItems!.map((item) => item.title.ar)).toEqual(['مقدمة'])
    expect(curriculumHasChanges(saved, draft)).toBe(true)
  })

  it('removes a unit and keeps its lessons in the level, after its direct lessons', () => {
    const saved = quranCurriculum()
    const draft = removeUnit(curriculumDraftOf(saved), UNIT_IDS[0])
    expect(keysOf(draft.levels[0]!.lessons)).toEqual([ITEM_IDS[0], ITEM_IDS[1], ITEM_IDS[2]])
    expect(draft.levels[0]!.units.map((unit) => unit.key)).toEqual([UNIT_IDS[1]])
    const body = planCurriculumSave(saved, draft)!
    expect(body.sections[0]!.items.map((item) => item.id)).toEqual([ITEM_IDS[0], ITEM_IDS[1], ITEM_IDS[2]])
    expect(body.sections[0]!.units!.map((unit) => unit.id)).toEqual([UNIT_IDS[1]])
  })

  it('publishes a level’s unit lessons with «نشر المستوى»', () => {
    const draft = curriculumDraftOf(quranCurriculum())
    expect(unpublishedCount(draft, SECTION_IDS[0])).toBe(1)
    const published = publishLevel(draft, SECTION_IDS[0])
    expect(unpublishedCount(published, SECTION_IDS[0])).toBe(0)
    expect(published.levels[0]!.units[0]!.lessons.every((lesson) => lesson.isPublished)).toBe(true)
  })

  it('refuses a unit without an Arabic name and a level over the unit limit, locally', () => {
    let draft = addUnit(curriculumDraftOf(quranCurriculum()), SECTION_IDS[0], 'unnamed')
    expect(curriculumProblems(draft).get(problemKey('unnamed', 'titleAr'))).toEqual({ key: 'curriculum.validation.unitTitleRequired' })
    for (let index = 0; index < CURRICULUM_UNITS_PER_SECTION_MAX; index += 1) draft = addUnit(draft, SECTION_IDS[0], `extra-${index}`)
    expect(curriculumProblems(draft).get(problemKey(SECTION_IDS[0], 'units'))).toEqual({ key: 'curriculum.unit.maxReached', params: { max: CURRICULUM_UNITS_PER_SECTION_MAX } })
  })

  it('names a unit by the feminine ordinal, with its name after a colon', () => {
    const t = (key: string, options?: Record<string, unknown>) =>
      key === 'curriculum.unit.name' ? `الوحدة ${String(options?.ordinal)}` : `${String(options?.name)}: ${String(options?.title)}`
    expect(unitName(t, 'ar', 1, { ar: 'قصار السور' })).toBe('الوحدة الأولى: قصار السور')
    expect(unitName(t, 'ar', 2, null)).toBe('الوحدة الثانية')
  })
})
