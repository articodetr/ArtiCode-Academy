import { Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import type { AuthPrincipal, RequestContext } from '../auth/principal.js';
import { sameLocalizedText } from '../authorization/localized-text.js';
import { Prisma } from '../generated/prisma/client.js';
import { titleSearchWhere } from '../lessons/title-search.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { toLocalizedText } from '../roles/roles.dto.js';
import { schoolError } from '../school/school.errors.js';
import { TAUGHT_SUBJECT } from '../school/school.policy.js';
import { LIBRARY_AUDIT_ACTIONS, LIBRARY_ENTITY_TYPES } from './library.audit.js';
import { CATALOG_BOOKS } from './library.catalog.js';
import type {
  BookLinkInputDto,
  CreateLibraryBookDto,
  LibraryBookDto,
  LibraryBookListDto,
  LibraryCoverageDto,
  LibraryCoverageRowDto,
  ListLibraryBooksQueryDto,
  UpdateLibraryBookDto,
} from './library.dto.js';
import { libraryError } from './library.errors.js';
import { allowedBookActions, BOOKS_LIST_MAX, duplicateLinks, linkServes, matchGrade, matchSubjects, nextBookStatus, planLinks, publishProblems } from './library.policy.js';
import type { BookAction, BookLinkTarget, BookStatus } from './library.policy.js';
import { BOOK_SELECT, libraryText, linkTargetsOf, toBookDto } from './library.read.js';
import type { BookRow, LibraryDb } from './library.read.js';

type Tx = Prisma.TransactionClient;

/** The plain fields a book is typed with (the title apart): the ones PATCH compares one by one. */
const BOOK_FIELDS = ['part', 'edition', 'curriculum', 'sourceName', 'sourceUrl', 'fileUrl', 'pageCount', 'rightsNote', 'notes'] as const;
type BookField = (typeof BOOK_FIELDS)[number];

/** Locks a book row for a write (a lesson that adds the book takes FOR SHARE, so the two wait for each other). */
async function lockBook(tx: Tx, bookId: string, mode: 'update' | 'no key update'): Promise<boolean> {
  const rows =
    mode === 'update'
      ? await tx.$queryRaw<{ id: string }[]>`SELECT id FROM library_books WHERE id = ${bookId}::uuid FOR UPDATE`
      : await tx.$queryRaw<{ id: string }[]>`SELECT id FROM library_books WHERE id = ${bookId}::uuid FOR NO KEY UPDATE`;
  return rows.length > 0;
}

function toTargets(links: readonly BookLinkInputDto[]): BookLinkTarget[] {
  return links.map((link) => ({ subjectId: link.subjectId, gradeId: link.gradeId, sectionId: link.sectionId ?? null }));
}

/**
 * The checks of requested links, in order: a target named twice (400 links_invalid), then a subject, a grade or a
 * section that does not exist (404 from the school's dictionary), then a section of another grade (422
 * section_not_in_grade). The composite foreign key is the backstop of the last one.
 */
export async function assertLinkTargets(db: LibraryDb, links: readonly BookLinkTarget[]): Promise<void> {
  const duplicates = duplicateLinks(links);
  if (duplicates.length > 0) throw libraryError.linksInvalid(duplicates);
  if (links.length === 0) return;

  const subjectIds = [...new Set(links.map((link) => link.subjectId))];
  const gradeIds = [...new Set(links.map((link) => link.gradeId))];
  const sectionIds = [...new Set(links.flatMap((link) => (link.sectionId === null ? [] : [link.sectionId])))];
  const [subjects, grades, sections] = await Promise.all([
    db.subject.findMany({ where: { id: { in: subjectIds } }, select: { id: true } }),
    db.schoolGrade.findMany({ where: { id: { in: gradeIds } }, select: { id: true } }),
    sectionIds.length > 0 ? db.schoolSection.findMany({ where: { id: { in: sectionIds } }, select: { id: true, gradeId: true } }) : Promise.resolve([]),
  ]);
  const missingSubject = subjectIds.find((id) => !subjects.some((row) => row.id === id));
  if (missingSubject) throw schoolError.subjectNotFound(missingSubject);
  const missingGrade = gradeIds.find((id) => !grades.some((row) => row.id === id));
  if (missingGrade) throw schoolError.gradeNotFound(missingGrade);
  const gradeOf = new Map(sections.map((row) => [row.id, row.gradeId]));
  const missingSection = sectionIds.find((id) => !gradeOf.has(id));
  if (missingSection) throw schoolError.sectionNotFound(missingSection);
  for (const link of links) {
    if (link.sectionId !== null && gradeOf.get(link.sectionId) !== link.gradeId) throw libraryError.sectionNotInGrade(link.sectionId, link.gradeId);
  }
}

function nullable<T>(value: T | null | undefined): T | null {
  return value ?? null;
}

/**
 * MOD-22 (API-350..357) — the central library of textbooks (`classes.manage`). A book is ONE row however many
 * subjects, grades and sections use it (D-R182); it is a link to the file its official source publishes, never a
 * copy (D-R181); it starts as a draft and teachers and learners see it only once the office published it (D-R183).
 * A book a lesson is taught from is archived, never deleted. Exactly one `library.books.*` event per effective write;
 * a write that changes nothing records nothing.
 */
@Injectable()
export class LibraryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /** API-350: every book matching the filters, newest first (at most 500 — a school's library, not a catalog). */
  async list(query: ListLibraryBooksQueryDto): Promise<LibraryBookListDto> {
    const linkFilter: Prisma.LibraryBookLinkWhereInput = {
      ...(query.subjectId !== undefined ? { subjectId: query.subjectId } : {}),
      ...(query.gradeId !== undefined ? { gradeId: query.gradeId } : {}),
    };
    const where: Prisma.LibraryBookWhereInput = {
      ...(query.status !== undefined ? { status: query.status } : {}),
      ...(query.subjectId !== undefined || query.gradeId !== undefined ? { links: { some: linkFilter } } : {}),
      ...(query.q !== undefined && query.q !== '' ? titleSearchWhere(query.q) : {}),
    };
    const rows = await this.prisma.db.libraryBook.findMany({ where, select: BOOK_SELECT, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: BOOKS_LIST_MAX });
    return { items: rows.map(toBookDto) };
  }

  /** API-352. */
  async get(bookId: string): Promise<LibraryBookDto> {
    return toBookDto(await this.read(this.prisma.db, bookId));
  }

  /** API-351: a draft, with its links when given. */
  async create(input: CreateLibraryBookDto, caller: AuthPrincipal, ctx: RequestContext): Promise<LibraryBookDto> {
    const links = toTargets(input.links ?? []);
    await assertLinkTargets(this.prisma.db, links);
    return this.prisma.db.$transaction(async (tx) => {
      await assertLinkTargets(tx, links);
      const book = await tx.libraryBook.create({
        data: {
          title: toLocalizedText(input.title) as Prisma.InputJsonValue,
          part: nullable(input.part),
          edition: nullable(input.edition),
          curriculum: nullable(input.curriculum),
          sourceName: nullable(input.sourceName),
          sourceUrl: nullable(input.sourceUrl),
          fileUrl: nullable(input.fileUrl),
          pageCount: nullable(input.pageCount),
          rightsNote: nullable(input.rightsNote),
          notes: nullable(input.notes),
          createdById: caller.id,
        },
        select: { id: true },
      });
      if (links.length > 0) await tx.libraryBookLink.createMany({ data: links.map((link) => ({ bookId: book.id, ...link })) });
      await this.record(tx, LIBRARY_AUDIT_ACTIONS.bookCreated, book.id, { status: 'draft', links: links.length }, caller, ctx);
      return toBookDto(await this.read(tx, book.id));
    });
  }

  /** API-353: the smallest change; `null` clears a field; a published book keeps a place to open it. */
  async update(bookId: string, input: UpdateLibraryBookDto, caller: AuthPrincipal, ctx: RequestContext): Promise<LibraryBookDto> {
    const given = BOOK_FIELDS.filter((field) => input[field] !== undefined);
    if (given.length === 0 && input.title === undefined) throw libraryError.nothingToUpdate();
    return this.prisma.db.$transaction(async (tx) => {
      if (!(await lockBook(tx, bookId, 'no key update'))) throw libraryError.bookNotFound(bookId);
      const current = await this.read(tx, bookId);
      const data: Prisma.LibraryBookUpdateInput = {};
      const fields: string[] = [];
      if (input.title !== undefined) {
        const title = toLocalizedText(input.title);
        if (!sameLocalizedText(title, libraryText(current.title))) {
          data.title = title as Prisma.InputJsonValue;
          fields.push('title');
        }
      }
      for (const field of given) {
        const value = input[field] as BookRow[BookField];
        if (value !== current[field]) {
          (data as Record<string, unknown>)[field] = value;
          fields.push(field);
        }
      }
      if (fields.length === 0) return toBookDto(current);
      if (current.status === 'published') {
        const after = { fileUrl: 'fileUrl' in data ? (data.fileUrl as string | null) : current.fileUrl, sourceUrl: 'sourceUrl' in data ? (data.sourceUrl as string | null) : current.sourceUrl };
        const missing = publishProblems(after);
        if (missing.length > 0) throw libraryError.bookNotPublishable(missing);
      }
      await tx.libraryBook.update({ where: { id: bookId }, data, select: { id: true } });
      await this.record(tx, LIBRARY_AUDIT_ACTIONS.bookUpdated, bookId, { fields }, caller, ctx);
      return toBookDto(await this.read(tx, bookId));
    });
  }

  /** API-354: a book no lesson uses (its links go with it); archive it otherwise. */
  async remove(bookId: string, caller: AuthPrincipal, ctx: RequestContext): Promise<void> {
    await this.prisma.db.$transaction(async (tx) => {
      if (!(await lockBook(tx, bookId, 'update'))) throw libraryError.bookNotFound(bookId);
      const current = await this.read(tx, bookId);
      if (current._count.lessonRefs > 0) throw libraryError.bookInUse(current._count.lessonRefs);
      await tx.libraryBook.delete({ where: { id: bookId }, select: { id: true } });
      await this.record(tx, LIBRARY_AUDIT_ACTIONS.bookDeleted, bookId, { status: current.status, links: current.links.length, importKey: current.importKey }, caller, ctx);
    });
  }

  /** API-355: publish (with a place to open it), unpublish, archive, restore. */
  async changeStatus(bookId: string, action: BookAction, caller: AuthPrincipal, ctx: RequestContext): Promise<LibraryBookDto> {
    return this.prisma.db.$transaction(async (tx) => {
      if (!(await lockBook(tx, bookId, 'no key update'))) throw libraryError.bookNotFound(bookId);
      const current = await this.read(tx, bookId);
      const from = current.status as BookStatus;
      const to = nextBookStatus(from, action);
      if (to === null) throw libraryError.invalidTransition(from, action, allowedBookActions(from));
      if (to === 'published') {
        const missing = publishProblems(current);
        if (missing.length > 0) throw libraryError.bookNotPublishable(missing);
      }
      await tx.libraryBook.update({
        where: { id: bookId },
        data: to === 'published' ? { status: to, publishedAt: new Date(), publishedById: caller.id } : { status: to, publishedAt: null, publishedById: null },
        select: { id: true },
      });
      await this.record(tx, LIBRARY_AUDIT_ACTIONS.bookStatusChanged, bookId, { action, from, to }, caller, ctx);
      return toBookDto(await this.read(tx, bookId));
    });
  }

  /** API-356: the complete list of the book's links, written as the smallest change. */
  async replaceLinks(bookId: string, requested: readonly BookLinkInputDto[], caller: AuthPrincipal, ctx: RequestContext): Promise<LibraryBookDto> {
    const links = toTargets(requested);
    await assertLinkTargets(this.prisma.db, links);
    return this.prisma.db.$transaction(async (tx) => {
      if (!(await lockBook(tx, bookId, 'no key update'))) throw libraryError.bookNotFound(bookId);
      await assertLinkTargets(tx, links);
      const current = await this.read(tx, bookId);
      const plan = planLinks(linkTargetsOf(current), links);
      if (plan.add.length === 0 && plan.remove.length === 0) return toBookDto(current);
      if (plan.remove.length > 0) await tx.libraryBookLink.deleteMany({ where: { id: { in: plan.remove.map((link) => link.id) } } });
      if (plan.add.length > 0) await tx.libraryBookLink.createMany({ data: plan.add.map((link) => ({ bookId, ...link })) });
      await this.record(tx, LIBRARY_AUDIT_ACTIONS.bookLinksChanged, bookId, { added: plan.add.length, removed: plan.remove.length, links: links.length }, caller, ctx);
      return toBookDto(await this.read(tx, bookId));
    });
  }

  /**
   * API-357: for every grade × subject taught in an active section of an active grade, how many of those sections a
   * published book serves — the office sees at once where no approved book exists (D-R187). Nothing is guessed from
   * another grade: a row counts the books linked to its own grade only.
   */
  async coverage(): Promise<LibraryCoverageDto> {
    const db = this.prisma.db;
    const [taught, links, subjects, grades] = await Promise.all([
      db.sectionSubject.findMany({ where: TAUGHT_SUBJECT, select: { subjectId: true, sectionId: true, section: { select: { gradeId: true } } } }),
      db.libraryBookLink.findMany({ where: { book: { status: { in: ['draft', 'published'] } } }, select: { bookId: true, subjectId: true, gradeId: true, sectionId: true, book: { select: { status: true } } } }),
      db.subject.findMany({ select: { id: true, code: true, name: true, sortOrder: true } }),
      db.schoolGrade.findMany({ select: { id: true, name: true, sortOrder: true } }),
    ]);
    const imported = new Set((await db.libraryBook.findMany({ where: { importKey: { not: null } }, select: { importKey: true } })).map((row) => row.importKey));
    const subjectOf = new Map(subjects.map((row) => [row.id, row]));
    const gradeOf = new Map(grades.map((row) => [row.id, row]));

    const rows = new Map<string, { gradeId: string; subjectId: string; sections: Set<string> }>();
    for (const entry of taught) {
      const key = `${entry.section.gradeId}|${entry.subjectId}`;
      const row = rows.get(key) ?? { gradeId: entry.section.gradeId, subjectId: entry.subjectId, sections: new Set<string>() };
      row.sections.add(entry.sectionId);
      rows.set(key, row);
    }

    const items: LibraryCoverageRowDto[] = [...rows.values()].map((row) => {
      const grade = gradeOf.get(row.gradeId)!;
      const subject = subjectOf.get(row.subjectId)!;
      const own = links.filter((link) => link.subjectId === row.subjectId && link.gradeId === row.gradeId);
      const published = own.filter((link) => link.book.status === 'published');
      const coveredSections = [...row.sections].filter((sectionId) => published.some((link) => linkServes(link, { subjectId: row.subjectId, gradeId: row.gradeId, sectionId }))).length;
      const gradeRef = { id: grade.id, names: Object.values(libraryText(grade.name)) };
      const subjectRef = { id: subject.id, names: Object.values(libraryText(subject.name, subject.code)) };
      const catalogBooks = CATALOG_BOOKS.filter(
        (entry) => !imported.has(entry.key) && matchGrade([gradeRef], entry.grade) !== null && matchSubjects([subjectRef], entry).some((match) => match.match !== null),
      ).length;
      return {
        grade: { id: grade.id, name: libraryText(grade.name) },
        subject: { id: subject.id, name: libraryText(subject.name, subject.code) },
        sections: row.sections.size,
        coveredSections,
        publishedBooks: new Set(published.map((link) => link.bookId)).size,
        draftBooks: new Set(own.filter((link) => link.book.status === 'draft').map((link) => link.bookId)).size,
        status: coveredSections === 0 ? 'missing' : coveredSections === row.sections.size ? 'covered' : 'partial',
        catalogBooks,
      };
    });
    items.sort((a, b) => gradeOf.get(a.grade.id)!.sortOrder - gradeOf.get(b.grade.id)!.sortOrder || subjectOf.get(a.subject.id)!.sortOrder - subjectOf.get(b.subject.id)!.sortOrder);
    return { items };
  }

  private async read(db: LibraryDb, bookId: string): Promise<BookRow> {
    const row = await db.libraryBook.findUnique({ where: { id: bookId }, select: BOOK_SELECT });
    if (!row) throw libraryError.bookNotFound(bookId);
    return row;
  }

  private record(tx: Tx, action: string, entityId: string, metadata: Record<string, unknown>, caller: AuthPrincipal, ctx: RequestContext) {
    return this.audit.record({ action, actorUserId: caller.id, entityType: LIBRARY_ENTITY_TYPES.book, entityId, metadata, ...ctx }, tx);
  }
}
