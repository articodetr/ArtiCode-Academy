// MOD-22 — the reads the library's services share: the selects, the DTO mappers, the school subject a course is the
// curriculum of, and the published books that serve it. No writes here.
import type { LocalizedText } from '../authorization/localized-text.js';
import { readLocalizedText } from '../authorization/localized-text.js';
import { Prisma } from '../generated/prisma/client.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import type { AvailableBookDto, LearningItemBookDto, LessonBookDto, LibraryBookDto, LibraryBookLinkDto, LibraryNamedDto } from './library.dto.js';
import type { BookLinkTarget, BookStatus } from './library.policy.js';

type Tx = Prisma.TransactionClient;
export type LibraryDb = PrismaService['db'] | Tx;

export function libraryText(value: Prisma.JsonValue, fallback = ''): LocalizedText {
  return readLocalizedText(value) ?? { ar: fallback };
}

const NAMED = { id: true, name: true } as const;

export const BOOK_LINK_SELECT = {
  id: true,
  subjectId: true,
  gradeId: true,
  sectionId: true,
  subject: { select: { id: true, name: true, code: true } },
  grade: { select: NAMED },
  section: { select: NAMED },
} satisfies Prisma.LibraryBookLinkSelect;

type BookLinkRow = Prisma.LibraryBookLinkGetPayload<{ select: typeof BOOK_LINK_SELECT }>;

export const BOOK_SELECT = {
  id: true,
  title: true,
  part: true,
  edition: true,
  curriculum: true,
  sourceName: true,
  sourceUrl: true,
  fileUrl: true,
  pageCount: true,
  rightsNote: true,
  notes: true,
  status: true,
  importKey: true,
  publishedAt: true,
  createdAt: true,
  updatedAt: true,
  links: { select: BOOK_LINK_SELECT, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] },
  _count: { select: { lessonRefs: true } },
} satisfies Prisma.LibraryBookSelect;

export type BookRow = Prisma.LibraryBookGetPayload<{ select: typeof BOOK_SELECT }>;

function named(row: { id: string; name: Prisma.JsonValue }, fallback = ''): LibraryNamedDto {
  return { id: row.id, name: libraryText(row.name, fallback) };
}

function toLinkDto(row: BookLinkRow): LibraryBookLinkDto {
  return {
    id: row.id,
    subject: named(row.subject, row.subject.code),
    grade: named(row.grade),
    section: row.section ? named(row.section) : null,
  };
}

export function toBookDto(row: BookRow): LibraryBookDto {
  return {
    id: row.id,
    title: libraryText(row.title),
    part: row.part,
    edition: row.edition,
    curriculum: row.curriculum,
    sourceName: row.sourceName,
    sourceUrl: row.sourceUrl,
    fileUrl: row.fileUrl,
    pageCount: row.pageCount,
    rightsNote: row.rightsNote,
    notes: row.notes,
    status: row.status,
    importKey: row.importKey,
    publishedAt: row.publishedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    links: row.links.map(toLinkDto),
    lessonCount: row._count.lessonRefs,
  };
}

/** The stored targets of a book's links, as the pure rules see them. */
export function linkTargetsOf(row: Pick<BookRow, 'links'>): Array<BookLinkTarget & { id: string }> {
  return row.links.map((link) => ({ id: link.id, subjectId: link.subjectId, gradeId: link.gradeId, sectionId: link.sectionId }));
}

/** Where a book opens: its own file, else the page of its source that lists it. */
export function bookUrlOf(book: { fileUrl: string | null; sourceUrl: string | null }): string | null {
  return book.fileUrl ?? book.sourceUrl;
}

// ---------------------------------------------------------------------------
// The school subject of a course, and the books that serve it (D-R182, D-R185)
// ---------------------------------------------------------------------------

export interface CourseSchoolTarget {
  subjectId: string;
  gradeId: string;
  sectionId: string;
}

/** The section subject whose hidden course this is, or null for a course of the catalog (no books in v1). */
export async function schoolTargetOf(db: LibraryDb, courseId: string): Promise<CourseSchoolTarget | null> {
  const row = await db.sectionSubject.findUnique({ where: { courseId }, select: { subjectId: true, sectionId: true, section: { select: { gradeId: true } } } });
  return row ? { subjectId: row.subjectId, gradeId: row.section.gradeId, sectionId: row.sectionId } : null;
}

/** The links that serve a section's subject: the same subject and grade, for every section or for this one. */
export function servingLinksWhere(target: CourseSchoolTarget): Prisma.LibraryBookLinkWhereInput {
  return { subjectId: target.subjectId, gradeId: target.gradeId, OR: [{ sectionId: null }, { sectionId: target.sectionId }] };
}

const AVAILABLE_SELECT = { id: true, title: true, part: true, edition: true, pageCount: true, fileUrl: true, sourceUrl: true } satisfies Prisma.LibraryBookSelect;

/** The published books a lesson of this school subject may be taught from, by title then part. */
export async function availableBooksFor(db: LibraryDb, target: CourseSchoolTarget): Promise<AvailableBookDto[]> {
  const rows = await db.libraryBook.findMany({
    where: { status: 'published', links: { some: servingLinksWhere(target) } },
    select: AVAILABLE_SELECT,
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  });
  return rows
    .map((row) => ({ id: row.id, title: libraryText(row.title), part: row.part, edition: row.edition, pageCount: row.pageCount, url: bookUrlOf(row) }))
    .sort((a, b) => a.title.ar.localeCompare(b.title.ar, 'ar') || (a.part ?? 0) - (b.part ?? 0));
}

// ---------------------------------------------------------------------------
// The books of a lesson (API-226 for its authors, API-231 for its learners)
// ---------------------------------------------------------------------------

/** The relation select a lesson query adds to read its books in order. */
export const LESSON_BOOKS_INCLUDE = {
  orderBy: [{ sortOrder: 'asc' }],
  select: {
    id: true,
    bookId: true,
    unit: true,
    pageFrom: true,
    pageTo: true,
    visibleToLearners: true,
    instructions: true,
    book: { select: { title: true, part: true, edition: true, status: true, fileUrl: true, sourceUrl: true } },
  },
} satisfies Prisma.CourseSyllabusItem$booksArgs;

export type LessonBookRow = Prisma.LearningItemBookGetPayload<{ select: (typeof LESSON_BOOKS_INCLUDE)['select'] }>;

export function toLessonBookDto(row: LessonBookRow): LessonBookDto {
  return {
    id: row.id,
    bookId: row.bookId,
    title: libraryText(row.book.title),
    part: row.book.part,
    status: row.book.status as BookStatus,
    unit: row.unit,
    pageFrom: row.pageFrom,
    pageTo: row.pageTo,
    visibleToLearners: row.visibleToLearners,
    instructions: row.instructions,
    url: bookUrlOf(row.book),
  };
}

/** What a learner sees of a lesson's books: the published ones shown to learners — never a teacher-only reference. */
export function toLearnerBooks(rows: readonly LessonBookRow[]): LearningItemBookDto[] {
  return rows
    .filter((row) => row.visibleToLearners && row.book.status === 'published')
    .map((row) => ({
      title: libraryText(row.book.title),
      part: row.book.part,
      edition: row.book.edition,
      unit: row.unit,
      pageFrom: row.pageFrom,
      pageTo: row.pageTo,
      instructions: row.instructions,
      url: bookUrlOf(row.book),
    }));
}

/** The books of these lessons, in each lesson's order (one query for a whole curriculum). */
export async function lessonBooksOf(db: LibraryDb, itemIds: readonly string[]): Promise<Map<string, LessonBookRow[]>> {
  const out = new Map<string, LessonBookRow[]>();
  if (itemIds.length === 0) return out;
  const rows = await db.learningItemBook.findMany({
    where: { syllabusItemId: { in: [...itemIds] } },
    orderBy: [{ syllabusItemId: 'asc' }, { sortOrder: 'asc' }],
    select: { ...LESSON_BOOKS_INCLUDE.select, syllabusItemId: true },
  });
  for (const row of rows) {
    const list = out.get(row.syllabusItemId) ?? [];
    list.push(row);
    out.set(row.syllabusItemId, list);
  }
  return out;
}

/** API-231: the books a learner sees on one lesson. */
export async function learnerBooksOf(db: LibraryDb, itemId: string): Promise<LearningItemBookDto[]> {
  return toLearnerBooks((await lessonBooksOf(db, [itemId])).get(itemId) ?? []);
}
