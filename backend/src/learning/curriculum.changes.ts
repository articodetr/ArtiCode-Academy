// Pure planning of a curriculum replacement (MOD-20 «My School», API-227 —
// roadmap §4q, D-R130/D-R135), unit-tested in curriculum.changes.spec.ts.
//
// `PUT /api/courses/:id/curriculum` sends the COMPLETE structure: the levels
// in order, each with its lessons in order, then the lessons outside every
// level. A level or lesson with an `id` keeps its row (updated when a value
// differs), one without an id is created, rows that are not listed are
// deleted. Every level's position becomes its index (0..n-1) and every
// lesson's position its index in the flattened learning order (the levels in
// order, then the loose lessons); a lesson's level becomes the level it is
// listed under (none for a loose lesson). A structure identical to the stored
// one writes nothing and records nothing.
//
// TSK-091 (local): a level may also hold units («الوحدات»), each with its
// lessons in order. The learning order inside a level is its direct lessons
// first, then its units in order, each with its lessons; so every lesson's
// position is its index in: for each level, the direct lessons then the units'
// lessons, then the loose lessons. A unit with an `id` keeps its row (it may
// move to another level), one without is created, units not listed are
// deleted — their lessons are whatever the request lists them under (a lesson
// that is not listed at all is deleted, as before). A request without `units`
// = a level without units.
//
// The lesson's kind, content and resources are not part of this plan
// (API-228 writes them); a new lesson starts as a `text` lesson without
// content. A level's `releaseAfterDays` (LRN-T06, D-R145) is one of its
// values: a changed value counts the level as `updated`.
import { sameLocalizedText } from '../authorization/localized-text.js';
import type { LocalizedText } from '../authorization/localized-text.js';
import type { CurriculumIdProblems } from './learning.errors.js';

export interface SectionValues {
  title: LocalizedText | null;
  description: LocalizedText | null;
  /** D-R145: the level opens N days after the learner's class starts; null = open from the start. */
  releaseAfterDays: number | null;
}

export interface ExistingSection extends SectionValues {
  id: string;
  sortOrder: number;
}

export interface ItemValues {
  title: LocalizedText;
  description: LocalizedText | null;
  estimatedMinutes: number | null;
  isRequired: boolean;
  isPublished: boolean;
}

export interface ExistingItem extends ItemValues {
  id: string;
  sectionId: string | null;
  /** TSK-091: the unit the lesson sits in; null = directly in its level (or loose). */
  unitId: string | null;
  sortOrder: number;
}

export interface UnitValues {
  title: LocalizedText;
  description: LocalizedText | null;
}

export interface ExistingUnit extends UnitValues {
  id: string;
  sectionId: string;
  sortOrder: number;
}

export interface RequestedItem extends ItemValues {
  id?: string;
}

export interface RequestedUnit extends UnitValues {
  id?: string;
  items: RequestedItem[];
}

export interface RequestedSection extends SectionValues {
  id?: string;
  /** The level's direct lessons (before its units). */
  items: RequestedItem[];
  /** TSK-091: the level's units in order; absent = none. */
  units?: RequestedUnit[];
}

export interface RequestedCurriculum {
  sections: RequestedSection[];
  looseItems: RequestedItem[];
}

/**
 * The level a lesson goes to: an existing level by id, a level this plan
 * creates (its index in `sections.create`), or none (a loose lesson).
 */
export type SectionTarget = { existingId: string } | { createIndex: number } | null;

/** TSK-091: the unit a lesson goes to — an existing unit, one this plan creates (its index in `units.create`), or none. */
export type UnitTarget = { existingId: string } | { createIndex: number } | null;

export interface UnitCreate extends UnitValues {
  sortOrder: number;
  section: Exclude<SectionTarget, null>;
}

export interface UnitUpdate extends Partial<UnitValues> {
  id: string;
  sortOrder?: number;
  /** Present only when the unit moves to another level. */
  section?: Exclude<SectionTarget, null>;
}

export interface SectionCreate extends SectionValues {
  sortOrder: number;
}

export interface SectionUpdate extends Partial<SectionValues> {
  id: string;
  sortOrder?: number;
}

export interface ItemCreate extends ItemValues {
  sortOrder: number;
  section: SectionTarget;
  unit: UnitTarget;
}

export interface ItemUpdate extends Partial<ItemValues> {
  id: string;
  sortOrder?: number;
  /** Present only when the lesson changes level. */
  section?: SectionTarget;
  /** Present only when the lesson changes unit. */
  unit?: UnitTarget;
}

export interface CurriculumCounts {
  sections: { added: number; updated: number; removed: number };
  /** TSK-091: `moved` = kept units now in another level. */
  units: { added: number; updated: number; removed: number; moved: number };
  /** `updated` = kept lessons whose values changed; `moved` = kept lessons now in another level (or in or out of the loose group). */
  items: { added: number; updated: number; removed: number; moved: number };
  /** True when the relative order of the kept levels, of the kept units, or of the kept lessons in learning order, changed. */
  reordered: boolean;
  totalSections: number;
  totalUnits: number;
  totalItems: number;
}

export type CurriculumPlan =
  | {
      ok: true;
      /** False when nothing differs (no write, no event). */
      changed: boolean;
      sections: { create: SectionCreate[]; update: SectionUpdate[]; remove: string[] };
      units: { create: UnitCreate[]; update: UnitUpdate[]; remove: string[] };
      items: { create: ItemCreate[]; update: ItemUpdate[]; remove: string[] };
      counts: CurriculumCounts;
    }
  | ({ ok: false } & CurriculumIdProblems);

function idProblems(existingIds: ReadonlySet<string>, requestedIds: readonly (string | undefined)[]): { unknown: string[]; duplicates: string[]; seen: Set<string> } {
  const seen = new Set<string>();
  const unknown = new Set<string>();
  const duplicates = new Set<string>();
  for (const id of requestedIds) {
    if (id === undefined) continue;
    if (seen.has(id)) duplicates.add(id);
    seen.add(id);
    if (!existingIds.has(id)) unknown.add(id);
  }
  return { unknown: [...unknown], duplicates: [...duplicates], seen };
}

function sameTarget(currentId: string | null, target: SectionTarget | UnitTarget): boolean {
  if (target === null) return currentId === null;
  return 'existingId' in target && target.existingId === currentId;
}

/** True when the kept ids appear in another relative order. */
function relativeOrderChanged(before: readonly string[], after: readonly string[]): boolean {
  const kept = new Set(after);
  const keptBefore = before.filter((id) => kept.has(id));
  return keptBefore.some((id, index) => after[index] !== id);
}

export function planCurriculumReplacement(
  existingSections: readonly ExistingSection[],
  existingItems: readonly ExistingItem[],
  requested: RequestedCurriculum,
  existingUnits: readonly ExistingUnit[] = [],
): CurriculumPlan {
  const sectionById = new Map(existingSections.map((section) => [section.id, section]));
  const unitById = new Map(existingUnits.map((unit) => [unit.id, unit]));
  const itemById = new Map(existingItems.map((item) => [item.id, item]));
  const unitsOf = (section: RequestedSection): RequestedUnit[] => section.units ?? [];
  const requestedUnits = requested.sections.flatMap(unitsOf);
  const requestedItems = [
    ...requested.sections.flatMap((section) => [...section.items, ...unitsOf(section).flatMap((unit) => unit.items)]),
    ...requested.looseItems,
  ];

  const sectionIds = idProblems(new Set(sectionById.keys()), requested.sections.map((section) => section.id));
  const unitIds = idProblems(new Set(unitById.keys()), requestedUnits.map((unit) => unit.id));
  const itemIds = idProblems(new Set(itemById.keys()), requestedItems.map((item) => item.id));
  const problems = [sectionIds, unitIds, itemIds].some((ids) => ids.unknown.length > 0 || ids.duplicates.length > 0);
  if (problems) {
    return {
      ok: false,
      unknownSections: sectionIds.unknown,
      duplicateSections: sectionIds.duplicates,
      unknownItems: itemIds.unknown,
      duplicateItems: itemIds.duplicates,
      unknownUnits: unitIds.unknown,
      duplicateUnits: unitIds.duplicates,
    };
  }

  // Levels: position = index.
  const sectionCreate: SectionCreate[] = [];
  const sectionUpdate: SectionUpdate[] = [];
  const targets: SectionTarget[] = [];
  let sectionsUpdated = 0;
  requested.sections.forEach((section, sortOrder) => {
    const values: SectionValues = { title: section.title, description: section.description, releaseAfterDays: section.releaseAfterDays };
    if (section.id === undefined) {
      targets.push({ createIndex: sectionCreate.length });
      sectionCreate.push({ ...values, sortOrder });
      return;
    }
    targets.push({ existingId: section.id });
    const current = sectionById.get(section.id)!;
    const change: SectionUpdate = { id: section.id };
    let valuesChanged = false;
    if (!sameLocalizedText(current.title, values.title)) {
      change.title = values.title;
      valuesChanged = true;
    }
    if (!sameLocalizedText(current.description, values.description)) {
      change.description = values.description;
      valuesChanged = true;
    }
    if (current.releaseAfterDays !== values.releaseAfterDays) {
      change.releaseAfterDays = values.releaseAfterDays;
      valuesChanged = true;
    }
    if (current.sortOrder !== sortOrder) change.sortOrder = sortOrder;
    if (valuesChanged) sectionsUpdated += 1;
    if (Object.keys(change).length > 1) sectionUpdate.push(change);
  });
  const sectionRemove = existingSections.filter((section) => !sectionIds.seen.has(section.id)).map((section) => section.id);

  // Units: position = index inside their level.
  const unitCreate: UnitCreate[] = [];
  const unitUpdate: UnitUpdate[] = [];
  let unitsUpdated = 0;
  let unitsMoved = 0;
  /** The unit target of each requested unit, by level index then unit index. */
  const unitTargets: UnitTarget[][] = requested.sections.map((section, sectionIndex) =>
    unitsOf(section).map((unit, sortOrder) => {
      const sectionTarget = targets[sectionIndex] as Exclude<SectionTarget, null>;
      const values: UnitValues = { title: unit.title, description: unit.description };
      if (unit.id === undefined) {
        unitCreate.push({ ...values, sortOrder, section: sectionTarget });
        return { createIndex: unitCreate.length - 1 };
      }
      const current = unitById.get(unit.id)!;
      const change: UnitUpdate = { id: unit.id };
      let valuesChanged = false;
      if (!sameLocalizedText(current.title, values.title)) {
        change.title = values.title;
        valuesChanged = true;
      }
      if (!sameLocalizedText(current.description, values.description)) {
        change.description = values.description;
        valuesChanged = true;
      }
      if (current.sortOrder !== sortOrder) change.sortOrder = sortOrder;
      if (!sameTarget(current.sectionId, sectionTarget)) {
        change.section = sectionTarget;
        unitsMoved += 1;
      }
      if (valuesChanged) unitsUpdated += 1;
      if (Object.keys(change).length > 1) unitUpdate.push(change);
      return { existingId: unit.id };
    }),
  );
  const unitRemove = existingUnits.filter((unit) => !unitIds.seen.has(unit.id)).map((unit) => unit.id);

  // Lessons: position = index in the flattened learning order (per level: its direct lessons, then its units' lessons).
  const placed: { item: RequestedItem; target: SectionTarget; unit: UnitTarget }[] = [
    ...requested.sections.flatMap((section, index) => [
      ...section.items.map((item) => ({ item, target: targets[index]!, unit: null })),
      ...unitsOf(section).flatMap((unit, unitIndex) => unit.items.map((item) => ({ item, target: targets[index]!, unit: unitTargets[index]![unitIndex]! }))),
    ]),
    ...requested.looseItems.map((item) => ({ item, target: null, unit: null })),
  ];
  const itemCreate: ItemCreate[] = [];
  const itemUpdate: ItemUpdate[] = [];
  let itemsUpdated = 0;
  let itemsMoved = 0;
  placed.forEach(({ item, target, unit }, sortOrder) => {
    const values: ItemValues = {
      title: item.title,
      description: item.description,
      estimatedMinutes: item.estimatedMinutes,
      isRequired: item.isRequired,
      isPublished: item.isPublished,
    };
    if (item.id === undefined) {
      itemCreate.push({ ...values, sortOrder, section: target, unit });
      return;
    }
    const current = itemById.get(item.id)!;
    const change: ItemUpdate = { id: item.id };
    let valuesChanged = false;
    if (!sameLocalizedText(current.title, values.title)) {
      change.title = values.title;
      valuesChanged = true;
    }
    if (!sameLocalizedText(current.description, values.description)) {
      change.description = values.description;
      valuesChanged = true;
    }
    if (current.estimatedMinutes !== values.estimatedMinutes) {
      change.estimatedMinutes = values.estimatedMinutes;
      valuesChanged = true;
    }
    if (current.isRequired !== values.isRequired) {
      change.isRequired = values.isRequired;
      valuesChanged = true;
    }
    if (current.isPublished !== values.isPublished) {
      change.isPublished = values.isPublished;
      valuesChanged = true;
    }
    if (current.sortOrder !== sortOrder) change.sortOrder = sortOrder;
    const levelChanged = !sameTarget(current.sectionId, target);
    // A unit created by this plan is never the stored one.
    const unitChanged = !sameTarget(current.unitId, unit);
    if (levelChanged) change.section = target;
    if (unitChanged) change.unit = unit;
    if (levelChanged || unitChanged) itemsMoved += 1;
    if (valuesChanged) itemsUpdated += 1;
    if (Object.keys(change).length > 1) itemUpdate.push(change);
  });
  const itemRemove = existingItems.filter((item) => !itemIds.seen.has(item.id)).map((item) => item.id);

  const sectionsBefore = [...existingSections].sort((a, b) => a.sortOrder - b.sortOrder).map((section) => section.id);
  const sectionsAfter = requested.sections.flatMap((section) => (section.id === undefined ? [] : [section.id]));
  const itemsBefore = learningOrderOf(existingSections, existingItems, existingUnits);
  const itemsAfter = placed.flatMap(({ item }) => (item.id === undefined ? [] : [item.id]));
  const unitsBefore = unitOrderOf(existingSections, existingUnits);
  const unitsAfter = requestedUnits.flatMap((unit) => (unit.id === undefined ? [] : [unit.id]));
  const reordered =
    relativeOrderChanged(sectionsBefore, sectionsAfter) || relativeOrderChanged(unitsBefore, unitsAfter) || relativeOrderChanged(itemsBefore, itemsAfter);

  const changed =
    sectionCreate.length > 0 ||
    sectionUpdate.length > 0 ||
    sectionRemove.length > 0 ||
    unitCreate.length > 0 ||
    unitUpdate.length > 0 ||
    unitRemove.length > 0 ||
    itemCreate.length > 0 ||
    itemUpdate.length > 0 ||
    itemRemove.length > 0;
  return {
    ok: true,
    changed,
    sections: { create: sectionCreate, update: sectionUpdate, remove: sectionRemove },
    units: { create: unitCreate, update: unitUpdate, remove: unitRemove },
    items: { create: itemCreate, update: itemUpdate, remove: itemRemove },
    counts: {
      sections: { added: sectionCreate.length, updated: sectionsUpdated, removed: sectionRemove.length },
      units: { added: unitCreate.length, updated: unitsUpdated, removed: unitRemove.length, moved: unitsMoved },
      items: { added: itemCreate.length, updated: itemsUpdated, removed: itemRemove.length, moved: itemsMoved },
      reordered,
      totalSections: requested.sections.length,
      totalUnits: requestedUnits.length,
      totalItems: placed.length,
    },
  };
}

/**
 * How many lessons this plan makes newly published (LRN-T06, D-R146): the
 * lessons it creates published, and the kept lessons it switches from
 * unpublished to published (an update carries `isPublished` only when the
 * flag changes). Editing or moving a lesson that was already published does
 * not count.
 */
export function newlyPublishedCount(plan: { items: { create: readonly ItemCreate[]; update: readonly ItemUpdate[] } }): number {
  return plan.items.create.filter((item) => item.isPublished).length + plan.items.update.filter((change) => change.isPublished === true).length;
}

/**
 * The stored lessons in learning order: the levels in order, each with its
 * direct lessons by position then its units' lessons (units in order, TSK-091),
 * then the lessons outside every level (or in a level that no longer exists) —
 * the order of buildCurriculum() in learning.curriculum.ts.
 */
export function learningOrderOf(
  sections: readonly ExistingSection[],
  items: readonly Pick<ExistingItem, 'id' | 'sectionId' | 'unitId' | 'sortOrder'>[],
  units: readonly ExistingUnit[] = [],
): string[] {
  const order = [...sections].sort((a, b) => a.sortOrder - b.sortOrder).map((section) => section.id);
  const known = new Set(order);
  const unitRank = new Map(units.map((unit) => [unit.id, unit]));
  const sorted = [...items].sort((a, b) => a.sortOrder - b.sortOrder);
  const rankOf = (item: Pick<ExistingItem, 'sectionId' | 'unitId'>): number => {
    const unit = item.unitId === null ? undefined : unitRank.get(item.unitId);
    return unit && unit.sectionId === item.sectionId ? unit.sortOrder : -1;
  };
  const grouped = order.flatMap((sectionId) =>
    sorted
      .filter((item) => item.sectionId === sectionId)
      .map((item, index) => ({ item, index, rank: rankOf(item) }))
      .sort((a, b) => a.rank - b.rank || a.index - b.index)
      .map(({ item }) => item.id),
  );
  const loose = sorted.filter((item) => item.sectionId === null || !known.has(item.sectionId)).map((item) => item.id);
  return [...grouped, ...loose];
}

/** The stored units in order: by their level's position, then their own. */
export function unitOrderOf(sections: readonly ExistingSection[], units: readonly ExistingUnit[]): string[] {
  const rank = new Map(sections.map((section) => [section.id, section.sortOrder]));
  return [...units]
    .sort((a, b) => (rank.get(a.sectionId) ?? Number.MAX_SAFE_INTEGER) - (rank.get(b.sectionId) ?? Number.MAX_SAFE_INTEGER) || a.sortOrder - b.sortOrder)
    .map((unit) => unit.id);
}
