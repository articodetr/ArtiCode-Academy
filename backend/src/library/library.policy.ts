// MOD-22 — the pure rules of the curriculum library (unit-tested in library.policy.spec.ts): the book's review
// states, the plans of its links and of a lesson's books, and the name matching that pre-selects where a catalog
// book goes. No database here.
import { CATALOG_GRADE_NAMES, CATALOG_SUBJECT_NAMES } from './library.catalog.js';
import type { CatalogBook, CatalogSubjectKey } from './library.catalog.js';

/** Managing the library is part of managing the school (MOD-21 uses the same key) — no new permission key (D-R186). */
export { MANAGE_SCHOOL_PERMISSION as MANAGE_LIBRARY_PERMISSION } from '../school/school.policy.js';

export const BOOK_LINKS_MAX = 100;
export const LESSON_BOOKS_MAX = 10;
export const BOOK_PAGES_MAX = 5000;
/** TSK-090 (local): the longest instructions of a lesson's book part (the column is VARCHAR(1000)). */
export const LESSON_BOOK_INSTRUCTIONS_MAX = 1000;
export const BOOK_PARTS_MAX = 20;
export const BOOK_TEXT_MAX = 2000;
export const BOOKS_LIST_MAX = 500;

// ---------------------------------------------------------------------------
// The review states (D-R183)
// ---------------------------------------------------------------------------

export type BookStatus = 'draft' | 'published' | 'archived';
export type BookAction = 'publish' | 'unpublish' | 'archive' | 'restore';
export const BOOK_ACTIONS: readonly BookAction[] = ['publish', 'unpublish', 'archive', 'restore'];

const TRANSITIONS: Readonly<Record<BookStatus, Partial<Record<BookAction, BookStatus>>>> = {
  draft: { publish: 'published', archive: 'archived' },
  published: { unpublish: 'draft', archive: 'archived' },
  archived: { restore: 'draft' },
};

/** The state an action leads to, or null when it does not apply. */
export function nextBookStatus(from: BookStatus, action: BookAction): BookStatus | null {
  return TRANSITIONS[from][action] ?? null;
}

/** The actions that apply in a state, in a stable order. */
export function allowedBookActions(from: BookStatus): BookAction[] {
  return BOOK_ACTIONS.filter((action) => TRANSITIONS[from][action] !== undefined);
}

/** What a book lacks to be published: a place to open it (its file or at least its source page). */
export function publishProblems(book: { fileUrl: string | null; sourceUrl: string | null }): string[] {
  return book.fileUrl === null && book.sourceUrl === null ? ['fileUrl'] : [];
}

// ---------------------------------------------------------------------------
// Links (D-R182)
// ---------------------------------------------------------------------------

export interface BookLinkTarget {
  subjectId: string;
  gradeId: string;
  /** null = every section of the grade. */
  sectionId: string | null;
}

export function linkKey(link: BookLinkTarget): string {
  return `${link.subjectId}|${link.gradeId}|${link.sectionId ?? '*'}`;
}

/** The targets named more than once in a request (by key), in their first order. */
export function duplicateLinks(links: readonly BookLinkTarget[]): BookLinkTarget[] {
  const seen = new Set<string>();
  const out = new Map<string, BookLinkTarget>();
  for (const link of links) {
    const key = linkKey(link);
    if (seen.has(key)) out.set(key, link);
    seen.add(key);
  }
  return [...out.values()];
}

/** The smallest change from the stored links to the requested ones: what to add and which stored rows to remove. */
export function planLinks<T extends BookLinkTarget & { id: string }>(current: readonly T[], requested: readonly BookLinkTarget[]): { add: BookLinkTarget[]; remove: T[] } {
  const wanted = new Map(requested.map((link) => [linkKey(link), link]));
  const stored = new Map(current.map((link) => [linkKey(link), link]));
  return {
    add: [...wanted].filter(([key]) => !stored.has(key)).map(([, link]) => link),
    remove: [...stored].filter(([key]) => !wanted.has(key)).map(([, link]) => link),
  };
}

/**
 * True when a link serves a section of a grade: the same subject and grade, and either every section of the grade or
 * this very section. The books a school subject offers are the published books one of whose links serves it.
 */
export function linkServes(link: BookLinkTarget, target: { subjectId: string; gradeId: string; sectionId: string }): boolean {
  return link.subjectId === target.subjectId && link.gradeId === target.gradeId && (link.sectionId === null || link.sectionId === target.sectionId);
}

// ---------------------------------------------------------------------------
// A lesson's books (D-R185)
// ---------------------------------------------------------------------------

export interface LessonBookRef {
  bookId: string;
  unit: string | null;
  pageFrom: number | null;
  pageTo: number | null;
  visibleToLearners: boolean;
  /** TSK-090 (local): the teacher's instructions for reading this part; null = none. */
  instructions: string | null;
}

/** The problems of a requested list, each with its index (`[i] pageTo`), before any book is read. */
export function lessonBookProblems(refs: readonly LessonBookRef[]): string[] {
  const problems: string[] = [];
  if (refs.length > LESSON_BOOKS_MAX) problems.push(`at most ${LESSON_BOOKS_MAX} books`);
  refs.forEach((ref, index) => {
    if (ref.pageTo !== null && ref.pageFrom === null) problems.push(`[${index}] pageTo needs pageFrom`);
    if (ref.pageTo !== null && ref.pageFrom !== null && ref.pageTo < ref.pageFrom) problems.push(`[${index}] pageTo before pageFrom`);
  });
  return problems;
}

/** The refs whose pages lie beyond the book's known page count (a book without a count accepts any page). */
export function pagesBeyond(refs: readonly LessonBookRef[], pageCountOf: ReadonlyMap<string, number | null>): Array<{ index: number; bookId: string; pageCount: number }> {
  const out: Array<{ index: number; bookId: string; pageCount: number }> = [];
  refs.forEach((ref, index) => {
    const count = pageCountOf.get(ref.bookId) ?? null;
    const last = ref.pageTo ?? ref.pageFrom;
    if (count !== null && last !== null && last > count) out.push({ index, bookId: ref.bookId, pageCount: count });
  });
  return out;
}

/** True when two lists are the same, in the same order. */
export function sameLessonBooks(a: readonly LessonBookRef[], b: readonly LessonBookRef[]): boolean {
  return (
    a.length === b.length &&
    a.every((ref, index) => {
      const other = b[index]!;
      return (
        ref.bookId === other.bookId &&
        ref.unit === other.unit &&
        ref.pageFrom === other.pageFrom &&
        ref.pageTo === other.pageTo &&
        ref.visibleToLearners === other.visibleToLearners &&
        ref.instructions === other.instructions
      );
    })
  );
}

// ---------------------------------------------------------------------------
// Matching a catalog entry with the academy's own grades and subjects (D-R184, D-R187)
// ---------------------------------------------------------------------------

/**
 * A name reduced for comparison: no diacritics or tatweel, one form of alef, ya, ta marbuta and hamza carriers, a
 * standalone hamza dropped («القرءان» = «القرآن» = «القران»), no punctuation, single spaces, lower case, and a
 * trailing «الأساسي» left out («الصف الأول الأساسي» = «الصف الأول»).
 */
export function normalizeName(value: string): string {
  return value
    .normalize('NFKC')
    .replace(/[ً-ٰٟـ]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/ء/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .toLowerCase()
    .replace(/ (ال)?اساسي$/, '');
}

interface Named {
  id: string;
  names: readonly string[];
}

/** The academy rows whose names match one of the catalog names (normalized equality), in their given order. */
function matching<T extends Named>(rows: readonly T[], catalogNames: readonly string[]): T[] {
  const wanted = new Set(catalogNames.map(normalizeName));
  return rows.filter((row) => row.names.some((name) => wanted.has(normalizeName(name))));
}

/** The academy's grade that is the entry's grade, or null — exactly one match, never a guess between two. */
export function matchGrade<T extends Named>(grades: readonly T[], gradeNumber: number): T | null {
  const names = CATALOG_GRADE_NAMES[gradeNumber];
  if (!names) return null;
  const found = matching(grades, [names.ar, names.en]);
  return found.length === 1 ? found[0]! : null;
}

/** For each subject the entry is written for, the academy's matching subject or null (exactly one match). */
export function matchSubjects<T extends Named>(subjects: readonly T[], book: Pick<CatalogBook, 'subjects'>): Array<{ key: CatalogSubjectKey; match: T | null }> {
  return book.subjects.map((key) => {
    const found = matching(subjects, CATALOG_SUBJECT_NAMES[key]);
    return { key, match: found.length === 1 ? found[0]! : null };
  });
}

/** True when a grade of the academy is the catalog entry's grade (an imported book is linked to that grade only). */
export function isCatalogGrade(grade: Named, gradeNumber: number): boolean {
  return matchGrade([grade], gradeNumber) !== null;
}
