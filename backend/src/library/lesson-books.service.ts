import { Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { authError } from '../auth/auth.errors.js';
import type { AuthPrincipal, RequestContext } from '../auth/principal.js';
import { coursesError } from '../courses/courses.errors.js';
import { canManageCourses, MANAGE_COURSES_PERMISSION } from '../courses/courses.policy.js';
import { Prisma } from '../generated/prisma/client.js';
import { learningError } from '../learning/learning.errors.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { teachesSchoolCourse } from '../school/school.access.js';
import { LIBRARY_AUDIT_ACTIONS, LIBRARY_ENTITY_TYPES } from './library.audit.js';
import type { CourseBooksDto, LessonBookInputDto, LessonBooksDto } from './library.dto.js';
import { libraryError } from './library.errors.js';
import { lessonBookProblems, linkServes, pagesBeyond, sameLessonBooks } from './library.policy.js';
import type { LessonBookRef } from './library.policy.js';
import { availableBooksFor, lessonBooksOf, schoolTargetOf, toLessonBookDto } from './library.read.js';
import type { LibraryDb } from './library.read.js';

type Tx = Prisma.TransactionClient;

function refOf(input: LessonBookInputDto): LessonBookRef {
  return {
    bookId: input.bookId,
    unit: input.unit ?? null,
    pageFrom: input.pageFrom ?? null,
    pageTo: input.pageTo ?? null,
    visibleToLearners: input.visibleToLearners ?? true,
    instructions: input.instructions ?? null,
  };
}

/**
 * MOD-22 (API-360, API-361) — the books a lesson is taught from (D-R185). The authors of the curriculum choose them:
 * `courses.manage`, or the teacher of the school subject the course is the curriculum of while it is taught (the
 * MOD-21 rule of API-227/228). A lesson takes the PUBLISHED books linked to its own subject in its own grade (every
 * section or this one) — a book of another grade is never offered (D-R187); a book the lesson already had stays
 * acceptable after it was unpublished or unlinked, so saving the lesson again never fails because of it. The lesson's
 * own content is never touched: the books are listed beside it.
 */
@Injectable()
export class LessonBooksService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /** API-360: the school subject of the course and the published books its lessons may use. */
  async available(courseId: string, caller: AuthPrincipal): Promise<CourseBooksDto> {
    const db = this.prisma.db;
    await this.assertCourse(db, courseId);
    await this.assertAuthor(db, caller, courseId);
    const target = await schoolTargetOf(db, courseId);
    return { courseId, school: target, books: target ? await availableBooksFor(db, target) : [] };
  }

  /** API-361: the complete, ordered list of the lesson's books; the same list writes and records nothing. */
  async replace(courseId: string, itemId: string, input: LessonBookInputDto[], caller: AuthPrincipal, ctx: RequestContext): Promise<LessonBooksDto> {
    const refs = input.map(refOf);
    await this.assertAuthor(this.prisma.db, caller, courseId);
    const problems = lessonBookProblems(refs);
    if (problems.length > 0) throw libraryError.lessonBooksInvalid(problems);

    return this.prisma.db.$transaction(async (tx) => {
      // The lock of every curriculum writer (API-227/228): a lesson is not deleted under this write.
      const locked = await tx.$queryRaw<{ code: string }[]>`SELECT code FROM courses WHERE id = ${courseId}::uuid FOR NO KEY UPDATE`;
      if (locked.length === 0) throw coursesError.courseNotFound(courseId);
      await this.assertAuthor(tx, caller, courseId);
      const item = await tx.courseSyllabusItem.findFirst({ where: { id: itemId, courseId }, select: { id: true } });
      if (!item) throw learningError.lessonNotFound(itemId);

      const current = (await lessonBooksOf(tx, [itemId])).get(itemId) ?? [];
      const currentRefs: LessonBookRef[] = current.map((row) => ({
        bookId: row.bookId,
        unit: row.unit,
        pageFrom: row.pageFrom,
        pageTo: row.pageTo,
        visibleToLearners: row.visibleToLearners,
        instructions: row.instructions,
      }));
      const kept = new Set(currentRefs.map((ref) => ref.bookId));

      const bookIds = [...new Set(refs.map((ref) => ref.bookId))].sort();
      const books = await this.lockBooks(tx, bookIds);
      const target = await schoolTargetOf(tx, courseId);
      const unavailable = bookIds.filter((bookId) => {
        const book = books.get(bookId);
        if (!book) return true;
        if (kept.has(bookId)) return false;
        return book.status !== 'published' || target === null || !book.links.some((link) => linkServes(link, target));
      });
      if (unavailable.length > 0) throw libraryError.bookNotAvailable(unavailable);
      const beyond = pagesBeyond(refs, new Map([...books].map(([id, book]) => [id, book.pageCount])));
      if (beyond.length > 0) throw libraryError.pagesOutOfRange(beyond);

      if (!sameLessonBooks(currentRefs, refs)) {
        await tx.learningItemBook.deleteMany({ where: { syllabusItemId: itemId } });
        if (refs.length > 0) await tx.learningItemBook.createMany({ data: refs.map((ref, index) => ({ syllabusItemId: itemId, ...ref, sortOrder: index })) });
        const before = new Set(currentRefs.map((ref) => ref.bookId));
        const after = new Set(refs.map((ref) => ref.bookId));
        await this.audit.record(
          {
            action: LIBRARY_AUDIT_ACTIONS.lessonBooksChanged,
            actorUserId: caller.id,
            entityType: LIBRARY_ENTITY_TYPES.course,
            entityId: courseId,
            metadata: {
              code: locked[0]!.code,
              itemId,
              books: refs.length,
              bookIds: [...after],
              added: [...after].filter((id) => !before.has(id)).length,
              removed: [...before].filter((id) => !after.has(id)).length,
            },
            ...ctx,
          },
          tx,
        );
      }
      const rows = (await lessonBooksOf(tx, [itemId])).get(itemId) ?? [];
      return { itemId, books: rows.map(toLessonBookDto) };
    });
  }

  /** The named books, locked FOR SHARE in id order (an archive, an unpublish or a delete waits for this write). */
  private async lockBooks(tx: Tx, bookIds: readonly string[]) {
    if (bookIds.length > 0) {
      await tx.$queryRaw`SELECT id FROM library_books WHERE id IN (${Prisma.join(bookIds.map((id) => Prisma.sql`${id}::uuid`))}) ORDER BY id FOR SHARE`;
    }
    const rows = await tx.libraryBook.findMany({
      where: { id: { in: [...bookIds] } },
      select: { id: true, status: true, pageCount: true, links: { select: { subjectId: true, gradeId: true, sectionId: true } } },
    });
    return new Map(rows.map((row) => [row.id, row]));
  }

  private async assertCourse(db: LibraryDb, courseId: string): Promise<void> {
    const course = await db.course.findUnique({ where: { id: courseId }, select: { id: true } });
    if (!course) throw coursesError.courseNotFound(courseId);
  }

  /** 403 permission_denied unless the caller authors the course's curriculum (the rule of API-227/228). */
  private async assertAuthor(db: LibraryDb, caller: AuthPrincipal, courseId: string): Promise<void> {
    if (canManageCourses(caller.permissions)) return;
    if (!(await teachesSchoolCourse(db, caller.id, courseId))) throw authError.permissionDenied([MANAGE_COURSES_PERMISSION]);
  }
}
