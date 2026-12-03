import { Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import type { AuthPrincipal, RequestContext } from '../auth/principal.js';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { violates } from '../school/school.db.js';
import { LIBRARY_AUDIT_ACTIONS, LIBRARY_ENTITY_TYPES } from './library.audit.js';
import { CATALOG_BOOKS, CATALOG_GRADE_NAMES, CATALOG_SOURCES, CATALOG_SUBJECT_NAMES, catalogBook, catalogSourceOf } from './library.catalog.js';
import type { CatalogBookDto, ImportCatalogBookDto, LibraryBookDto, LibraryCatalogDto } from './library.dto.js';
import { libraryError } from './library.errors.js';
import { isCatalogGrade, matchGrade, matchSubjects } from './library.policy.js';
import type { BookLinkTarget } from './library.policy.js';
import { BOOK_SELECT, libraryText, toBookDto } from './library.read.js';
import { assertLinkTargets } from './library.service.js';

/** A grade or subject of the academy, with the names the catalog's names are compared with. */
interface NamedRow {
  id: string;
  name: Prisma.JsonValue;
  names: string[];
}

function namedRows<T extends { id: string; name: Prisma.JsonValue; code?: string }>(rows: readonly T[]): NamedRow[] {
  return rows.map((row) => {
    const text = libraryText(row.name, row.code ?? '');
    return { id: row.id, name: row.name, names: [text.ar, ...(text.en ? [text.en] : [])] };
  });
}

/**
 * MOD-22 (API-358, API-359) — importing from the approved sources (D-R184). The entries are references verified by
 * hand (library.catalog.ts); the academy's own grades and subjects are matched by name only to PRE-SELECT where an
 * entry goes — the office confirms the subjects, and a book is linked to the grade it is written for, never another
 * (D-R187). An entry is imported once, as a draft the office reviews (edition, page count, rights) and publishes.
 */
@Injectable()
export class LibraryCatalogService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /** API-358: the sources and their entries, each with the academy's matching grade and subjects and its import. */
  async catalog(): Promise<LibraryCatalogDto> {
    const db = this.prisma.db;
    const [grades, subjects, imported] = await Promise.all([
      db.schoolGrade.findMany({ select: { id: true, name: true }, orderBy: [{ sortOrder: 'asc' }] }),
      db.subject.findMany({ where: { isActive: true }, select: { id: true, code: true, name: true }, orderBy: [{ sortOrder: 'asc' }] }),
      db.libraryBook.findMany({ where: { importKey: { not: null } }, select: { id: true, importKey: true, status: true } }),
    ]);
    const gradeRows = namedRows(grades);
    const subjectRows = namedRows(subjects);
    const importedBy = new Map(imported.map((row) => [row.importKey!, row]));

    const items: CatalogBookDto[] = CATALOG_BOOKS.map((entry) => {
      const grade = matchGrade(gradeRows, entry.grade);
      const book = importedBy.get(entry.key);
      return {
        key: entry.key,
        sourceKey: entry.sourceKey,
        title: { ...entry.title },
        part: entry.part,
        fileName: entry.fileName,
        fileUrl: entry.fileUrl,
        pageCount: entry.pageCount,
        grade: {
          number: entry.grade,
          name: { ...CATALOG_GRADE_NAMES[entry.grade]! },
          match: grade ? { id: grade.id, name: libraryText(grade.name) } : null,
        },
        subjects: matchSubjects(subjectRows, entry).map(({ key, match }) => ({
          key,
          label: CATALOG_SUBJECT_NAMES[key][0]!,
          match: match ? { id: match.id, name: libraryText(match.name) } : null,
        })),
        imported: book ? { bookId: book.id, status: book.status } : null,
      };
    });
    return { sources: CATALOG_SOURCES.map((source) => ({ ...source, name: { ...source.name } })), items };
  }

  /**
   * API-359: a draft from an entry, linked to the subjects the office confirmed in the entry's own grade (every
   * section of it) — one book however many subjects it serves. Checks in order: the entry (404), the links (400
   * duplicates, 404 a subject or grade), the grade (422 grade_mismatch), an earlier import (409).
   */
  async import(input: ImportCatalogBookDto, caller: AuthPrincipal, ctx: RequestContext): Promise<LibraryBookDto> {
    const entry = catalogBook(input.key);
    if (!entry) throw libraryError.catalogEntryNotFound(input.key);
    const source = catalogSourceOf(entry);
    const links: BookLinkTarget[] = input.links.map((link) => ({ subjectId: link.subjectId, gradeId: link.gradeId, sectionId: null }));

    const check = async (db: Prisma.TransactionClient | PrismaService['db']) => {
      await assertLinkTargets(db, links);
      const gradeIds = [...new Set(links.map((link) => link.gradeId))];
      const grades = namedRows(await db.schoolGrade.findMany({ where: { id: { in: gradeIds } }, select: { id: true, name: true } }));
      const wrong = grades.find((grade) => !isCatalogGrade(grade, entry.grade));
      if (wrong) throw libraryError.gradeMismatch(wrong.id, entry.grade);
      const earlier = await db.libraryBook.findUnique({ where: { importKey: entry.key }, select: { id: true } });
      if (earlier) throw libraryError.bookAlreadyImported(entry.key, earlier.id);
    };
    await check(this.prisma.db);

    try {
      return await this.prisma.db.$transaction(async (tx) => {
        await check(tx);
        const book = await tx.libraryBook.create({
          data: {
            title: { ar: entry.title.ar, en: entry.title.en },
            part: entry.part,
            edition: null,
            curriculum: source.curriculum,
            sourceName: source.name.ar,
            sourceUrl: source.pageUrl,
            fileUrl: entry.fileUrl,
            pageCount: entry.pageCount,
            rightsNote: source.rightsNote,
            importKey: entry.key,
            createdById: caller.id,
          },
          select: { id: true },
        });
        await tx.libraryBookLink.createMany({ data: links.map((link) => ({ bookId: book.id, ...link })) });
        await this.audit.record(
          {
            action: LIBRARY_AUDIT_ACTIONS.bookImported,
            actorUserId: caller.id,
            entityType: LIBRARY_ENTITY_TYPES.book,
            entityId: book.id,
            metadata: { importKey: entry.key, sourceKey: entry.sourceKey, status: 'draft', links: links.length },
            ...ctx,
          },
          tx,
        );
        const row = await tx.libraryBook.findUniqueOrThrow({ where: { id: book.id }, select: BOOK_SELECT });
        return toBookDto(row);
      });
    } catch (error) {
      // Two imports of one entry at once: the unique import key lets one through.
      if (violates(error, 'uq_library_books_import_key')) {
        const earlier = await this.prisma.db.libraryBook.findUnique({ where: { importKey: entry.key }, select: { id: true } });
        throw libraryError.bookAlreadyImported(entry.key, earlier?.id ?? null);
      }
      throw error;
    }
  }
}
