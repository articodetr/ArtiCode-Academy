import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Put, Query, Req } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
  ApiUnauthorizedResponse,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import type { Request } from 'express';
import { AuthErrorDto } from '../auth/auth.dto.js';
import { requestContext } from '../auth/cookies.js';
import { CurrentUser, RequirePermissions } from '../auth/decorators.js';
import type { AuthPrincipal } from '../auth/principal.js';
import {
  BookStatusDto,
  CourseBooksDto,
  CreateLibraryBookDto,
  ImportCatalogBookDto,
  LessonBooksDto,
  LibraryBookDto,
  LibraryBookListDto,
  LibraryCatalogDto,
  LibraryCoverageDto,
  ListLibraryBooksQueryDto,
  ReplaceBookLinksDto,
  ReplaceLessonBooksDto,
  UpdateLibraryBookDto,
} from './library.dto.js';
import { LessonBooksService } from './lesson-books.service.js';
import { LibraryCatalogService } from './library-catalog.service.js';
import { MANAGE_LIBRARY_PERMISSION } from './library.policy.js';
import { LibraryService } from './library.service.js';

const UNAUTHORIZED = { type: AuthErrorDto, description: 'unauthenticated | token_expired | token_invalid | session_invalid' };

/** MOD-22 (API-350..359) — the central library of textbooks; every route needs `classes.manage` (D-R186). */
@ApiTags('library')
@ApiBearerAuth()
@Controller('library')
@RequirePermissions(MANAGE_LIBRARY_PERMISSION)
@ApiUnauthorizedResponse(UNAUTHORIZED)
@ApiForbiddenResponse({ type: AuthErrorDto, description: 'permission_denied — `classes.manage`; origin_forbidden' })
export class LibraryController {
  constructor(
    private readonly library: LibraryService,
    private readonly catalogs: LibraryCatalogService,
  ) {}

  @Get('books')
  @ApiOperation({
    summary: 'List the library’s books (API-350)',
    description: 'Every book matching the filters (state, a subject or a grade one of its links names, a part of the title), newest first, at most 500, each with its links and the count of lessons taught from it.',
  })
  @ApiOkResponse({ type: LibraryBookListDto })
  list(@Query() query: ListLibraryBooksQueryDto): Promise<LibraryBookListDto> {
    return this.library.list(query);
  }

  @Post('books')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Add a book by hand (API-351)',
    description:
      'A draft with its title, part, edition, curriculum, source (name, page and file — https links; the library never stores the file, D-R181), page count, rights note and notes, ' +
      'and optionally where it is used: `links [{ subjectId, gradeId, sectionId? }]` (no section = every section of the grade). One `library.books.created { status, links }` event.',
  })
  @ApiCreatedResponse({ type: LibraryBookDto })
  @ApiBadRequestResponse({ description: 'Validation failed | links_invalid { duplicates }' })
  @ApiNotFoundResponse({ description: 'subject_not_found | grade_not_found | section_not_found' })
  @ApiUnprocessableEntityResponse({ description: 'section_not_in_grade { sectionId, gradeId }' })
  create(@Body() body: CreateLibraryBookDto, @CurrentUser() caller: AuthPrincipal, @Req() req: Request): Promise<LibraryBookDto> {
    return this.library.create(body, caller, requestContext(req));
  }

  @Get('books/:id')
  @ApiOperation({ summary: 'One book with its links (API-352)' })
  @ApiOkResponse({ type: LibraryBookDto })
  @ApiNotFoundResponse({ description: 'book_not_found' })
  get(@Param('id', ParseUUIDPipe) id: string): Promise<LibraryBookDto> {
    return this.library.get(id);
  }

  @Patch('books/:id')
  @ApiOperation({
    summary: 'Review a book’s details (API-353)',
    description: 'PATCH semantics: an absent field is left alone, `null` clears it, the title is replaced as a whole. Writes only what differs, with one `library.books.updated { fields }` event.',
  })
  @ApiOkResponse({ type: LibraryBookDto })
  @ApiBadRequestResponse({ description: 'Validation failed | nothing_to_update' })
  @ApiNotFoundResponse({ description: 'book_not_found' })
  @ApiConflictResponse({ description: 'book_not_publishable { missing } — a published book keeps its file or its source page' })
  update(@Param('id', ParseUUIDPipe) id: string, @Body() body: UpdateLibraryBookDto, @CurrentUser() caller: AuthPrincipal, @Req() req: Request): Promise<LibraryBookDto> {
    return this.library.update(id, body, caller, requestContext(req));
  }

  @Delete('books/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete a book no lesson uses (API-354)', description: 'Its links go with it; one `library.books.deleted` event. A book a lesson is taught from is archived instead.' })
  @ApiNoContentResponse()
  @ApiNotFoundResponse({ description: 'book_not_found' })
  @ApiConflictResponse({ description: 'book_in_use { lessonCount }' })
  async remove(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() caller: AuthPrincipal, @Req() req: Request): Promise<void> {
    await this.library.remove(id, caller, requestContext(req));
  }

  @Post('books/:id/status')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Publish, unpublish, archive or restore a book (API-355)',
    description:
      'draft → published (`publish`, needs its file or its source page), published → draft (`unpublish`), draft|published → archived (`archive`), archived → draft (`restore`). ' +
      'Teachers and learners see published books only (D-R183). One `library.books.status.changed { action, from, to }` event.',
  })
  @ApiOkResponse({ type: LibraryBookDto })
  @ApiNotFoundResponse({ description: 'book_not_found' })
  @ApiConflictResponse({ description: 'invalid_transition { from, action, allowed } | book_not_publishable { missing }' })
  changeStatus(@Param('id', ParseUUIDPipe) id: string, @Body() body: BookStatusDto, @CurrentUser() caller: AuthPrincipal, @Req() req: Request): Promise<LibraryBookDto> {
    return this.library.changeStatus(id, body.action, caller, requestContext(req));
  }

  @Put('books/:id/links')
  @ApiOperation({
    summary: 'Replace where a book is used (API-356)',
    description:
      'The complete list `links [{ subjectId, gradeId, sectionId? }]` (at most 100) written as the smallest change; one book serves several subjects without being copied (D-R182). ' +
      'One `library.books.links.changed { added, removed, links }` event when something differs. The lessons that use the book keep it.',
  })
  @ApiOkResponse({ type: LibraryBookDto })
  @ApiBadRequestResponse({ description: 'Validation failed | links_invalid { duplicates }' })
  @ApiNotFoundResponse({ description: 'book_not_found | subject_not_found | grade_not_found | section_not_found' })
  @ApiUnprocessableEntityResponse({ description: 'section_not_in_grade { sectionId, gradeId }' })
  replaceLinks(@Param('id', ParseUUIDPipe) id: string, @Body() body: ReplaceBookLinksDto, @CurrentUser() caller: AuthPrincipal, @Req() req: Request): Promise<LibraryBookDto> {
    return this.library.replaceLinks(id, body.links, caller, requestContext(req));
  }

  @Get('coverage')
  @ApiOperation({
    summary: 'Where a grade’s subject has no approved book (API-357)',
    description:
      'One row per grade × subject taught in an active section of an active grade: its sections, those a published book serves, the published and draft books linked to it in that grade, ' +
      '`status` covered | partial | missing, and the entries of the approved sources written for it and not imported yet. Books of another grade never count (D-R187).',
  })
  @ApiOkResponse({ type: LibraryCoverageDto })
  coverage(): Promise<LibraryCoverageDto> {
    return this.library.coverage();
  }

  @Get('catalog')
  @ApiOperation({
    summary: 'The approved sources and their books (API-358)',
    description:
      'The entries verified by hand (D-R184) — today «منهج عدن» books of القرآن الكريم, التربية الإسلامية and التربية الوطنية from the Hadramout office of the Ministry of Education — ' +
      'each with the academy’s grade of the same name (`match: null` = no such grade: not importable), its subjects matched by name (a pre-selection the office confirms) and its import.',
  })
  @ApiOkResponse({ type: LibraryCatalogDto })
  catalog(): Promise<LibraryCatalogDto> {
    return this.catalogs.catalog();
  }

  @Post('catalog/import')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Import a book from an approved source (API-359)',
    description:
      'A DRAFT that links to the file at its source (nothing is copied), with the source, the curriculum and the rights note filled in, linked to the subjects the office confirmed in the ' +
      'book’s own grade — every section of it; one book for several subjects. An entry is imported once. One `library.books.imported { importKey, sourceKey, status, links }` event.',
  })
  @ApiCreatedResponse({ type: LibraryBookDto })
  @ApiBadRequestResponse({ description: 'Validation failed | links_invalid { duplicates }' })
  @ApiNotFoundResponse({ description: 'catalog_entry_not_found | subject_not_found | grade_not_found' })
  @ApiConflictResponse({ description: 'book_already_imported { key, bookId }' })
  @ApiUnprocessableEntityResponse({ description: 'grade_mismatch { gradeId, grade } — a book is linked to the grade it is written for only' })
  import(@Body() body: ImportCatalogBookDto, @CurrentUser() caller: AuthPrincipal, @Req() req: Request): Promise<LibraryBookDto> {
    return this.catalogs.import(body, caller, requestContext(req));
  }
}

/**
 * MOD-22 (API-360, API-361) — the books of a lesson. No key at the guard: the service lets the curriculum's authors in
 * (`courses.manage`, or the teacher of the school subject whose course this is), as API-227/228 do.
 */
@ApiTags('courses')
@ApiBearerAuth()
@Controller('courses/:id/curriculum')
@RequirePermissions()
@ApiParam({ name: 'id', format: 'uuid', description: 'Course id' })
@ApiUnauthorizedResponse(UNAUTHORIZED)
@ApiForbiddenResponse({ type: AuthErrorDto, description: 'permission_denied — `courses.manage`, or teaching the school subject whose course this is; origin_forbidden' })
export class LessonBooksController {
  constructor(private readonly lessonBooks: LessonBooksService) {}

  @Get('books')
  @ApiOperation({
    summary: 'The books a lesson of this course may use (API-360)',
    description: 'The school subject the course is the curriculum of (`school: null` for a catalog course — no books in v1) and the published books linked to that subject in its grade (every section, or this one).',
  })
  @ApiOkResponse({ type: CourseBooksDto })
  @ApiNotFoundResponse({ description: 'course_not_found' })
  available(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() caller: AuthPrincipal): Promise<CourseBooksDto> {
    return this.lessonBooks.available(id, caller);
  }

  @Put('items/:itemId/books')
  @ApiParam({ name: 'itemId', format: 'uuid', description: 'Lesson (syllabus item) id of this course' })
  @ApiOperation({
    summary: 'Replace the books of a lesson (API-361)',
    description:
      'The complete, ordered list `books [{ bookId, unit?, pageFrom?, pageTo?, visibleToLearners? }]` (at most 10). A new book must be a published book of the lesson’s own subject and grade; ' +
      'a book the lesson already had stays accepted. The lesson’s content is never touched. One `courses.curriculum.books.changed { code, itemId, books, bookIds, added, removed }` event when the list differs.',
  })
  @ApiOkResponse({ type: LessonBooksDto })
  @ApiBadRequestResponse({ description: 'Validation failed | lesson_books_invalid { problems }' })
  @ApiNotFoundResponse({ description: 'course_not_found | lesson_not_found { itemId }' })
  @ApiUnprocessableEntityResponse({ description: 'book_not_available { bookIds } | pages_out_of_range { pages }' })
  replace(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('itemId', ParseUUIDPipe) itemId: string,
    @Body() body: ReplaceLessonBooksDto,
    @CurrentUser() caller: AuthPrincipal,
    @Req() req: Request,
  ): Promise<LessonBooksDto> {
    return this.lessonBooks.replace(id, itemId, body.books, caller, requestContext(req));
  }
}
