// TEST-246 (unit part) — MOD-20 curriculum replacement planning (API-227,
// D-R130/D-R135) — no database. TEST-260 (LRN-T06): a level's
// `releaseAfterDays` (D-R145) and the newly published lessons (D-R146).
import { learningOrderOf, newlyPublishedCount, planCurriculumReplacement, unitOrderOf } from './curriculum.changes.js';
import type { ExistingItem, ExistingSection, ExistingUnit, RequestedCurriculum, RequestedItem, RequestedSection, RequestedUnit } from './curriculum.changes.js';

const section = (id: string, sortOrder: number, title: string | null = null): ExistingSection => ({
  id,
  sortOrder,
  title: title === null ? null : { ar: title },
  description: null,
  releaseAfterDays: null,
});
const item = (id: string, sectionId: string | null, sortOrder: number, unitId: string | null = null): ExistingItem => ({
  id,
  sectionId,
  unitId,
  sortOrder,
  title: { ar: id },
  description: null,
  estimatedMinutes: null,
  isRequired: true,
  isPublished: true,
});
const keepItem = (existing: ExistingItem, overrides: Partial<RequestedItem> = {}): RequestedItem => ({
  id: existing.id,
  title: existing.title,
  description: existing.description,
  estimatedMinutes: existing.estimatedMinutes,
  isRequired: existing.isRequired,
  isPublished: existing.isPublished,
  ...overrides,
});
const keepSection = (existing: ExistingSection, items: RequestedItem[], overrides: Partial<RequestedSection> = {}): RequestedSection => ({
  id: existing.id,
  title: existing.title,
  description: existing.description,
  releaseAfterDays: existing.releaseAfterDays,
  items,
  ...overrides,
});
const newItem = (title: string, overrides: Partial<RequestedItem> = {}): RequestedItem => ({
  title: { ar: title },
  description: null,
  estimatedMinutes: null,
  isRequired: true,
  isPublished: true,
  ...overrides,
});

// Stored: level s1 (a, b), level s2 (c), loose d.
const s1 = section('s1', 0, 'أساسيات');
const s2 = section('s2', 1);
const a = item('a', 's1', 0);
const b = item('b', 's1', 1);
const c = item('c', 's2', 2);
const d = item('d', null, 3);
const stored = { sections: [s1, s2], items: [a, b, c, d] };
const same = (): RequestedCurriculum => ({ sections: [keepSection(s1, [keepItem(a), keepItem(b)]), keepSection(s2, [keepItem(c)])], looseItems: [keepItem(d)] });

function planOf(requested: RequestedCurriculum) {
  const plan = planCurriculumReplacement(stored.sections, stored.items, requested);
  if (!plan.ok) throw new Error('expected ok');
  return plan;
}

describe('curriculum replacement planning', () => {
  it('writes nothing for the stored structure, and nothing for two empty curricula', () => {
    const plan = planOf(same());
    expect(plan.changed).toBe(false);
    expect(plan.sections).toEqual({ create: [], update: [], remove: [] });
    expect(plan.items).toEqual({ create: [], update: [], remove: [] });
    expect(plan.counts).toEqual({
      sections: { added: 0, updated: 0, removed: 0 },
      units: { added: 0, updated: 0, removed: 0, moved: 0 },
      items: { added: 0, updated: 0, removed: 0, moved: 0 },
      reordered: false,
      totalSections: 2,
      totalUnits: 0,
      totalItems: 4,
    });
    expect(planCurriculumReplacement([], [], { sections: [], looseItems: [] })).toMatchObject({ ok: true, changed: false });
  });

  it('creates levels and lessons: a new lesson points at its new level by index, positions follow the flattened order', () => {
    const plan = planOf({
      sections: [
        keepSection(s1, [keepItem(a), keepItem(b)]),
        keepSection(s2, [keepItem(c)]),
        { title: { ar: 'جديد' }, description: null, releaseAfterDays: 14, items: [newItem('e'), keepItem(d)] },
      ],
      looseItems: [newItem('f', { isRequired: false })],
    });
    expect(plan.changed).toBe(true);
    expect(plan.sections.create).toEqual([{ title: { ar: 'جديد' }, description: null, releaseAfterDays: 14, sortOrder: 2 }]);
    expect(plan.items.create).toEqual([
      { ...newItem('e'), sortOrder: 3, section: { createIndex: 0 }, unit: null },
      { ...newItem('f', { isRequired: false }), sortOrder: 5, section: null, unit: null },
    ]);
    // d moves into the new level and one position down.
    expect(plan.items.update).toEqual([{ id: 'd', sortOrder: 4, section: { createIndex: 0 } }]);
    expect(plan.counts).toEqual({
      sections: { added: 1, updated: 0, removed: 0 },
      units: { added: 0, updated: 0, removed: 0, moved: 0 },
      items: { added: 2, updated: 0, removed: 0, moved: 1 },
      reordered: false,
      totalSections: 3,
      totalUnits: 0,
      totalItems: 6,
    });
  });

  it('swaps two levels: positions swap, the lessons follow their level, the order counts as reordered', () => {
    const plan = planOf({ sections: [keepSection(s2, [keepItem(c)]), keepSection(s1, [keepItem(a), keepItem(b)])], looseItems: [keepItem(d)] });
    expect(plan.sections.update).toEqual([
      { id: 's2', sortOrder: 0 },
      { id: 's1', sortOrder: 1 },
    ]);
    expect(plan.items.update).toEqual([
      { id: 'c', sortOrder: 0 },
      { id: 'a', sortOrder: 1 },
      { id: 'b', sortOrder: 2 },
    ]);
    expect(plan.counts).toMatchObject({ sections: { added: 0, updated: 0, removed: 0 }, items: { updated: 0, moved: 0 }, reordered: true });
  });

  it('moves a lesson between levels and out of every level; values and moves are counted apart', () => {
    const plan = planOf({
      sections: [keepSection(s1, [keepItem(a)]), keepSection(s2, [keepItem(b, { isPublished: false }), keepItem(c)])],
      looseItems: [keepItem(d, { estimatedMinutes: 30 })],
    });
    expect(plan.items.update).toEqual([
      { id: 'b', isPublished: false, section: { existingId: 's2' } },
      { id: 'd', estimatedMinutes: 30 },
    ]);
    expect(plan.counts.items).toEqual({ added: 0, updated: 2, removed: 0, moved: 1 });
    expect(plan.counts.reordered).toBe(false);

    const out = planOf({ sections: [keepSection(s1, [keepItem(a), keepItem(b)]), keepSection(s2, [])], looseItems: [keepItem(c), keepItem(d)] });
    expect(out.items.update).toEqual([{ id: 'c', section: null }]);
    expect(out.counts.items.moved).toBe(1);
  });

  it('deletes unlisted levels and lessons; a lesson of a deleted level may be kept elsewhere', () => {
    const plan = planOf({ sections: [keepSection(s1, [keepItem(a), keepItem(c)])], looseItems: [] });
    expect(plan.sections.remove).toEqual(['s2']);
    expect(plan.items.remove).toEqual(['b', 'd']);
    expect(plan.items.update).toEqual([{ id: 'c', sortOrder: 1, section: { existingId: 's1' } }]);
    expect(plan.counts).toEqual({
      sections: { added: 0, updated: 0, removed: 1 },
      units: { added: 0, updated: 0, removed: 0, moved: 0 },
      items: { added: 0, updated: 0, removed: 2, moved: 1 },
      reordered: false,
      totalSections: 1,
      totalUnits: 0,
      totalItems: 2,
    });
    expect(planOf({ sections: [], looseItems: [] })).toMatchObject({ sections: { remove: ['s1', 's2'] }, items: { remove: ['a', 'b', 'c', 'd'] } });
  });

  it('updates a level title and clears it; whole localized objects are compared', () => {
    const plan = planOf({
      sections: [keepSection(s1, [keepItem(a), keepItem(b)], { title: null, description: { ar: 'وصف' } }), keepSection(s2, [keepItem(c)], { title: { ar: 'م2', en: 'L2' } })],
      looseItems: [keepItem(d, { title: { ar: 'd', en: 'D' } })],
    });
    expect(plan.sections.update).toEqual([
      { id: 's1', title: null, description: { ar: 'وصف' } },
      { id: 's2', title: { ar: 'م2', en: 'L2' } },
    ]);
    expect(plan.items.update).toEqual([{ id: 'd', title: { ar: 'd', en: 'D' } }]);
    expect(plan.counts).toMatchObject({ sections: { updated: 2 }, items: { updated: 1, moved: 0 } });
  });

  it('a relative order change of the kept lessons inside a level counts as reordered', () => {
    const plan = planOf({ sections: [keepSection(s1, [keepItem(b), keepItem(a)]), keepSection(s2, [keepItem(c)])], looseItems: [keepItem(d)] });
    expect(plan.items.update).toEqual([
      { id: 'b', sortOrder: 0 },
      { id: 'a', sortOrder: 1 },
    ]);
    expect(plan.counts.reordered).toBe(true);
  });

  it('refuses unknown and repeated level and lesson ids, all reported at once', () => {
    const result = planCurriculumReplacement(stored.sections, stored.items, {
      sections: [keepSection(s1, [keepItem(a), keepItem(a)]), keepSection(s1, []), { id: 'zz', title: null, description: null, releaseAfterDays: null, items: [{ ...newItem('x'), id: 'yy' }] }],
      looseItems: [keepItem(d), keepItem(d)],
    });
    expect(result).toEqual({ ok: false, unknownSections: ['zz'], duplicateSections: ['s1'], unknownItems: ['yy'], duplicateItems: ['a', 'd'], unknownUnits: [], duplicateUnits: [] });
  });

  it('D-R145 — a changed releaseAfterDays counts the level as updated, also with a move; an identical value writes nothing', () => {
    const timed = { ...s2, releaseAfterDays: 7 };
    const stored2 = [s1, timed];
    const plan = planCurriculumReplacement(stored2, stored.items, {
      sections: [keepSection(s1, [keepItem(a), keepItem(b)], { releaseAfterDays: 0 }), keepSection(timed, [keepItem(c)], { releaseAfterDays: null })],
      looseItems: [keepItem(d)],
    });
    if (!plan.ok) throw new Error('expected ok');
    expect(plan.sections.update).toEqual([
      { id: 's1', releaseAfterDays: 0 },
      { id: 's2', releaseAfterDays: null },
    ]);
    expect(plan.counts.sections).toEqual({ added: 0, updated: 2, removed: 0 });
    expect(plan.items.update).toEqual([]);

    const unchanged = planCurriculumReplacement(stored2, stored.items, {
      sections: [keepSection(s1, [keepItem(a), keepItem(b)]), keepSection(timed, [keepItem(c)])],
      looseItems: [keepItem(d)],
    });
    expect(unchanged).toMatchObject({ ok: true, changed: false, sections: { update: [] } });

    // A swap that also changes the value: one update per level, the value counted once.
    const swapped = planCurriculumReplacement(stored2, stored.items, {
      sections: [keepSection(timed, [keepItem(c)], { releaseAfterDays: 30 }), keepSection(s1, [keepItem(a), keepItem(b)])],
      looseItems: [keepItem(d)],
    });
    if (!swapped.ok) throw new Error('expected ok');
    expect(swapped.sections.update).toEqual([
      { id: 's2', releaseAfterDays: 30, sortOrder: 0 },
      { id: 's1', sortOrder: 1 },
    ]);
    expect(swapped.counts).toMatchObject({ sections: { updated: 1 }, reordered: true });
  });

  it('D-R146 — newlyPublishedCount: lessons created published and kept lessons switched to published; nothing else', () => {
    const draft = { ...item('h', 's1', 4), isPublished: false };
    const withDraft = [...stored.items, draft];
    const planWith = (requested: RequestedCurriculum) => {
      const plan = planCurriculumReplacement(stored.sections, withDraft, requested);
      if (!plan.ok) throw new Error('expected ok');
      return plan;
    };
    const base = (hOverrides: Partial<RequestedItem> = {}, extra: RequestedItem[] = []) => ({
      sections: [keepSection(s1, [keepItem(a), keepItem(b), keepItem(draft, hOverrides), ...extra]), keepSection(s2, [keepItem(c)])],
      looseItems: [keepItem(d)],
    });
    expect(newlyPublishedCount(planWith(base()))).toBe(0);
    expect(newlyPublishedCount(planWith(base({ isPublished: true })))).toBe(1);
    expect(newlyPublishedCount(planWith(base({ isPublished: true }, [newItem('n1'), newItem('n2', { isPublished: false }), newItem('n3')])))).toBe(3);
    // Unpublishing, renaming or moving a published lesson publishes nothing.
    const quiet = planWith({
      sections: [keepSection(s1, [keepItem(a, { isPublished: false }), keepItem(draft)]), keepSection(s2, [keepItem(b, { title: { ar: 'b2' } }), keepItem(c)])],
      looseItems: [keepItem(d)],
    });
    expect(quiet.changed).toBe(true);
    expect(newlyPublishedCount(quiet)).toBe(0);
  });

  it('learningOrderOf: levels in order with their lessons by position, then the loose lessons and those of a missing level', () => {
    const shuffled = [item('x', 's2', 0), item('y', 's1', 1), item('z', null, 2), item('w', 'gone', 3), item('v', 's1', 4)];
    expect(learningOrderOf([s2, s1].map((s, i) => ({ ...s, sortOrder: 1 - i })), shuffled)).toEqual(['y', 'v', 'x', 'z', 'w']);
  });
});

// TEST-391 (local, provisional — TSK-091): units inside the levels.
describe('curriculum replacement planning — units (TSK-091)', () => {
  // Stored: level s1 with a direct lesson a and unit u1 (b, c); level s2 with unit u2 (d); no loose lesson.
  const unit = (id: string, sectionId: string, sortOrder: number, title = id): ExistingUnit => ({ id, sectionId, sortOrder, title: { ar: title }, description: null });
  const u1 = unit('u1', 's1', 0, 'قصار السور');
  const u2 = unit('u2', 's2', 0);
  const ua = item('a', 's1', 0);
  const ub = item('b', 's1', 1, 'u1');
  const uc = item('c', 's1', 2, 'u1');
  const ud = item('d', 's2', 3, 'u2');
  const keepUnit = (existing: ExistingUnit, items: RequestedItem[], overrides: Partial<RequestedUnit> = {}): RequestedUnit => ({
    id: existing.id,
    title: existing.title,
    description: existing.description,
    items,
    ...overrides,
  });
  const storedUnits = () => ({ sections: [s1, s2], items: [ua, ub, uc, ud], units: [u1, u2] });
  const plan = (requested: RequestedCurriculum) => {
    const stored = storedUnits();
    const result = planCurriculumReplacement(stored.sections, stored.items, requested, stored.units);
    if (!result.ok) throw new Error('expected ok');
    return result;
  };
  const sameWithUnits = (): RequestedCurriculum => ({
    sections: [
      { ...keepSection(s1, [keepItem(ua)]), units: [keepUnit(u1, [keepItem(ub), keepItem(uc)])] },
      { ...keepSection(s2, []), units: [keepUnit(u2, [keepItem(ud)])] },
    ],
    looseItems: [],
  });

  it('writes nothing for the stored structure with units', () => {
    const result = plan(sameWithUnits());
    expect(result.changed).toBe(false);
    expect(result.units).toEqual({ create: [], update: [], remove: [] });
    expect(result.counts.totalUnits).toBe(2);
  });

  it('creates a unit in a new level: the lessons point at it by index, positions = direct lessons first, then the units in order', () => {
    const result = plan({
      sections: [
        { ...keepSection(s1, [keepItem(ua)]), units: [keepUnit(u1, [keepItem(ub), keepItem(uc)])] },
        { ...keepSection(s2, []), units: [keepUnit(u2, [keepItem(ud)])] },
        { title: { ar: 'المستوى الثاني' }, description: null, releaseAfterDays: null, items: [newItem('intro')], units: [{ title: { ar: 'أحكام التلاوة' }, description: null, items: [newItem('n1'), newItem('n2')] }] },
      ],
      looseItems: [],
    });
    expect(result.units.create).toEqual([{ title: { ar: 'أحكام التلاوة' }, description: null, sortOrder: 0, section: { createIndex: 0 } }]);
    expect(result.items.create).toEqual([
      { ...newItem('intro'), sortOrder: 4, section: { createIndex: 0 }, unit: null },
      { ...newItem('n1'), sortOrder: 5, section: { createIndex: 0 }, unit: { createIndex: 0 } },
      { ...newItem('n2'), sortOrder: 6, section: { createIndex: 0 }, unit: { createIndex: 0 } },
    ]);
    expect(result.counts.units).toEqual({ added: 1, updated: 0, removed: 0, moved: 0 });
    expect(result.counts.totalUnits).toBe(3);
  });

  it('moves lessons between units and out of a unit, reorders units, renames and moves a unit to another level', () => {
    const result = plan({
      sections: [
        // c leaves u1 for the level itself (a direct lesson comes first); u2 moves into s1 before u1 and is renamed.
        { ...keepSection(s1, [keepItem(ua), keepItem(uc)]), units: [keepUnit(u2, [keepItem(ud)], { title: { ar: 'الوحدة المنقولة' } }), keepUnit(u1, [keepItem(ub)])] },
        { ...keepSection(s2, []), units: [] },
      ],
      looseItems: [],
    });
    expect(result.units.update).toEqual([
      { id: 'u2', title: { ar: 'الوحدة المنقولة' }, section: { existingId: 's1' } },
      { id: 'u1', sortOrder: 1 },
    ]);
    expect(result.units.remove).toEqual([]);
    expect(result.items.update).toEqual([
      { id: 'c', sortOrder: 1, unit: null },
      { id: 'd', sortOrder: 2, section: { existingId: 's1' } },
      { id: 'b', sortOrder: 3 },
    ]);
    expect(result.counts.units).toEqual({ added: 0, updated: 1, removed: 0, moved: 1 });
    expect(result.counts.items.moved).toBe(2);
    expect(result.counts.reordered).toBe(true);
  });

  it('a level sent without units drops them; their lessons go where the request lists them', () => {
    const result = plan({ sections: [keepSection(s1, [keepItem(ua), keepItem(ub), keepItem(uc)]), keepSection(s2, [keepItem(ud)])], looseItems: [] });
    expect(result.units.remove).toEqual(['u1', 'u2']);
    expect(result.items.update).toEqual([
      { id: 'b', unit: null },
      { id: 'c', unit: null },
      { id: 'd', unit: null },
    ]);
    expect(result.counts.units.removed).toBe(2);
  });

  it('refuses unknown and repeated unit ids beside the other problems', () => {
    const stored = storedUnits();
    const result = planCurriculumReplacement(
      stored.sections,
      stored.items,
      {
        sections: [
          { ...keepSection(s1, [keepItem(ua)]), units: [keepUnit(u1, [keepItem(ub)]), keepUnit(u1, [keepItem(uc)])] },
          { ...keepSection(s2, []), units: [{ ...keepUnit(u2, [keepItem(ud)]), id: 'ghost' }] },
        ],
        looseItems: [],
      },
      stored.units,
    );
    expect(result).toEqual({ ok: false, unknownSections: [], duplicateSections: [], unknownItems: [], duplicateItems: [], unknownUnits: ['ghost'], duplicateUnits: ['u1'] });
  });

  it('learningOrderOf puts a level’s direct lessons before its units and the units in order, whatever the stored positions', () => {
    // Positions out of step (written by the flat syllabus API-049, which knows no units).
    const shuffled = [item('x', 's1', 0, 'u2b'), item('y', 's1', 1, 'u1b'), item('z', 's1', 2), item('w', 's2', 3)];
    const units = [unit('u1b', 's1', 0), unit('u2b', 's1', 1)];
    expect(learningOrderOf([s1, s2], shuffled, units)).toEqual(['z', 'y', 'x', 'w']);
    expect(unitOrderOf([s2, s1].map((sec, index) => ({ ...sec, sortOrder: index })), [unit('p', 's1', 0), unit('q', 's2', 1), unit('r', 's2', 0)])).toEqual(['r', 'q', 'p']);
  });
});
