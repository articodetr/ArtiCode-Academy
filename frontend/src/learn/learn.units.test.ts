// TEST-391 (local, provisional — TSK-091): units in the learner's views — a level's lessons split by unit in the
// server's order, the unit counts an answer of API-234 carries, the «دوراتي»/«مدرستي» groups (a unit the filter
// empties is left out, the course numbering kept), the author's preview with the units that hold a shown lesson,
// and the unit's name with the feminine ordinal.
import { describe, expect, it } from 'vitest'
import type { Curriculum, CurriculumItem } from '../api/curriculum'
import type { LearningWorkspace, WorkspaceUnit } from '../api/learning'
import { hubGroupsOf } from './hub/hub.view'
import { makeCounts, makeProgress, makeWorkspace } from './learn.fixtures'
import { unitName } from './learn.format'
import { previewModelOf } from './learn.preview'
import { sectionUnitsOf, unitKeyOf, withItemProgress } from './learn.state'

const unit = (id: string, number: number, title: string, completed = 0): WorkspaceUnit => ({
  id,
  number,
  title: { ar: title },
  description: null,
  progress: makeCounts({ total: 1, required: 1, completed, completedRequired: completed, percent: completed ? 100 : 0 }),
})

/** Level 1: «i1» directly, then the unit «u1» with «i2»; level 2: the unit «u2» with «i3» (a PDF) and «i4». */
function workspaceWithUnits(): LearningWorkspace {
  const base = makeWorkspace()
  const [first, second] = base.sections
  return {
    ...base,
    sections: [
      { ...first!, items: [{ ...first!.items[0]!, unitId: null }, { ...first!.items[1]!, unitId: 'u1' }], units: [unit('u1', 1, 'قصار السور')] },
      {
        ...second!,
        items: second!.items.map((item) => ({ ...item, unitId: 'u2' })),
        units: [{ ...unit('u2', 1, 'أحكام التلاوة'), progress: makeCounts({ total: 2, required: 1 }) }],
      },
    ],
  }
}

describe('learner units (TSK-091)', () => {
  it('splits a level into its direct lessons and its units; a level without units has every lesson direct', () => {
    const workspace = workspaceWithUnits()
    const split = sectionUnitsOf(workspace.sections[0]!)
    expect(split.direct.map((item) => item.id)).toEqual(['i1'])
    expect(split.units.map((group) => [group.unit.id, group.items.map((item) => item.id)])).toEqual([['u1', ['i2']]])
    const plain = sectionUnitsOf(makeWorkspace().sections[0]!)
    expect(plain.direct.map((item) => item.id)).toEqual(['i1', 'i2'])
    expect(plain.units).toEqual([])
    // A lesson naming a unit its level does not list is shown directly.
    expect(sectionUnitsOf({ items: [{ ...workspace.sections[0]!.items[0]!, unitId: 'gone' }], units: [] }).direct).toHaveLength(1)
    expect(unitKeyOf('u1')).toBe('unit:u1')
  })

  it('takes the unit counts of a completion answer for the lesson’s unit only', () => {
    const workspace = workspaceWithUnits()
    const done = makeCounts({ total: 1, required: 1, completed: 1, completedRequired: 1, percent: 100, isComplete: true })
    const next = withItemProgress(workspace, 'i2', makeProgress({ state: 'completed' }), { unit: done })
    expect(next.sections[0]!.units![0]!.progress).toBe(done)
    expect(next.sections[1]!.units![0]!.progress).toBe(workspace.sections[1]!.units![0]!.progress)
    // An answer without unit counts leaves the units as they were.
    const plain = withItemProgress(workspace, 'i2', makeProgress({ state: 'completed' }), {})
    expect(plain.sections[0]!.units).toEqual(workspace.sections[0]!.units)
  })

  it('groups the panel rows by unit, numbered across the course, and leaves out a unit the filter empties', () => {
    const groups = hubGroupsOf(workspaceWithUnits(), 'all')
    expect(groups.map((group) => [group.direct.map((row) => row.number), group.units.map((entry) => [entry.unit.id, entry.rows.map((row) => row.number)])])).toEqual([
      [[1], [['u1', [2]]]],
      [[], [['u2', [3, 4]]]],
    ])
    const live = hubGroupsOf(workspaceWithUnits(), 'live')
    expect(live).toEqual([])
    const recorded = hubGroupsOf(workspaceWithUnits(), 'recorded')
    expect(recorded[0]!.units[0]!.rows.map((row) => row.item.id)).toEqual(['i2'])
  })

  it('shows the author’s preview with the units that hold a shown lesson, numbered as shown', () => {
    const lesson = (id: string, unitId: string | null, isPublished = true) =>
      ({ id, sortOrder: 0, title: { ar: id }, description: null, estimatedMinutes: 10, kind: 'text', content: null, resources: [], isRequired: true, isPublished, completionMode: 'manual', durationSeconds: 600, progressCount: 0, sessionCount: 0, updatedAt: '2026-12-04T10:00:00.000Z', unitId }) as CurriculumItem
    const curriculum: Curriculum = {
      courseId: 'c1',
      courseCode: 'QRN-1',
      canManage: true,
      sections: [
        {
          id: 's1',
          number: 1,
          sortOrder: 0,
          title: { ar: 'أساسيات تلاوة القرآن الكريم' },
          description: null,
          releaseAfterDays: null,
          items: [lesson('مقدمة', null), lesson('مسودة', 'u0', false), lesson('الفاتحة', 'u1'), lesson('الإخلاص', 'u1')],
          units: [
            { id: 'u0', number: 1, sortOrder: 0, title: { ar: 'وحدة مسودة' }, description: null },
            { id: 'u1', number: 2, sortOrder: 1, title: { ar: 'قصار السور' }, description: null },
          ],
        },
      ],
      looseItems: [],
    }
    const shown = previewModelOf(curriculum, { showDrafts: false }).workspace.sections[0]!
    expect(shown.units!.map((entry) => [entry.id, entry.number, entry.progress.total])).toEqual([['u1', 1, 2]])
    expect(shown.items.map((item) => [item.id, item.unitId])).toEqual([
      ['مقدمة', null],
      ['الفاتحة', 'u1'],
      ['الإخلاص', 'u1'],
    ])
    const withDrafts = previewModelOf(curriculum, { showDrafts: true }).workspace.sections[0]!
    expect(withDrafts.units!.map((entry) => [entry.id, entry.number])).toEqual([
      ['u0', 1],
      ['u1', 2],
    ])
  })

  it('names a unit «الوحدة الأولى: قصار السور» (feminine) and «Unit 1: …» in English', () => {
    const t = (key: string, options?: Record<string, unknown>) =>
      key === 'learn.unit.named' ? `الوحدة ${String(options?.ordinal)}: ${String(options?.title)}` : `الوحدة ${String(options?.ordinal)}`
    expect(unitName({ number: 1, title: { ar: 'قصار السور' } }, t, 'ar')).toBe('الوحدة الأولى: قصار السور')
    expect(unitName({ number: 11, title: null }, t, 'ar')).toBe('الوحدة الحادية عشرة')
    expect(unitName({ number: 2, title: null }, t, 'en')).toBe('الوحدة 2')
  })
})
