// MOD-22 — request and response bodies of the curriculum library (API-350..API-361) and the books of a lesson in the
// curriculum (API-226) and the learner's lesson (API-231). Every nullable field states its Swagger type (KI-051).
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDefined,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  IsUrl,
  IsUUID,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import type { LocalizedText } from '../authorization/localized-text.js';
import { rawBoolean, rawNumber } from '../courses/courses.validation.js';
import { LocalizedTextDto } from '../roles/roles.dto.js';
import { nullableTextParam, trimParam } from '../users/users.validation.js';
import type { CatalogSubjectKey } from './library.catalog.js';
import { BOOK_ACTIONS, BOOK_LINKS_MAX, BOOK_PAGES_MAX, BOOK_PARTS_MAX, BOOK_TEXT_MAX, LESSON_BOOK_INSTRUCTIONS_MAX, LESSON_BOOKS_MAX } from './library.policy.js';
import type { BookAction, BookStatus } from './library.policy.js';

export const BOOK_STATUSES: readonly BookStatus[] = ['draft', 'published', 'archived'];
const URL_MAX = 2048;
const HTTPS_URL = { protocols: ['https'], require_protocol: true, require_tld: true };

// ---------------------------------------------------------------------------
// Requests
// ---------------------------------------------------------------------------

export class BookLinkInputDto {
  @ApiProperty({ format: 'uuid', description: 'A subject of the subjects list' })
  @IsUUID('all')
  subjectId: string;

  @ApiProperty({ format: 'uuid', description: 'A school grade' })
  @IsUUID('all')
  gradeId: string;

  @ApiPropertyOptional({ type: String, format: 'uuid', nullable: true, description: 'One section of that grade; absent or null = every section of the grade' })
  @IsOptional()
  @IsUUID('all')
  sectionId?: string | null;
}

/** The fields of a book an office types; on PATCH an absent field is left alone and `null` clears it. */
class BookFieldsDto {
  @ApiPropertyOptional({ type: 'integer', nullable: true, minimum: 1, maximum: BOOK_PARTS_MAX, description: '«الجزء»; null = a book in one part' })
  @IsOptional()
  @Transform(rawNumber)
  @ValidateIf((_dto, value) => value !== null)
  @IsInt()
  @Min(1)
  @Max(BOOK_PARTS_MAX)
  part?: number | null;

  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 100, description: '«الطبعة» as the book states it' })
  @IsOptional()
  @Transform(nullableTextParam)
  @ValidateIf((_dto, value) => value !== null)
  @IsString()
  @Length(1, 100)
  edition?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 100, example: 'منهج عدن', description: 'The curriculum the book belongs to' })
  @IsOptional()
  @Transform(nullableTextParam)
  @ValidateIf((_dto, value) => value !== null)
  @IsString()
  @Length(1, 100)
  curriculum?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 200, description: 'The official publisher or office of the book' })
  @IsOptional()
  @Transform(nullableTextParam)
  @ValidateIf((_dto, value) => value !== null)
  @IsString()
  @Length(1, 200)
  sourceName?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, maxLength: URL_MAX, description: 'The page of the official source that lists the book (https)' })
  @IsOptional()
  @Transform(nullableTextParam)
  @ValidateIf((_dto, value) => value !== null)
  @IsString()
  @MaxLength(URL_MAX)
  @IsUrl(HTTPS_URL, { message: 'sourceUrl must be an absolute https URL' })
  sourceUrl?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, maxLength: URL_MAX, description: 'The book’s file at its source (https) — linked, never copied (D-R181)' })
  @IsOptional()
  @Transform(nullableTextParam)
  @ValidateIf((_dto, value) => value !== null)
  @IsString()
  @MaxLength(URL_MAX)
  @IsUrl(HTTPS_URL, { message: 'fileUrl must be an absolute https URL' })
  fileUrl?: string | null;

  @ApiPropertyOptional({ type: 'integer', nullable: true, minimum: 1, maximum: BOOK_PAGES_MAX })
  @IsOptional()
  @Transform(rawNumber)
  @ValidateIf((_dto, value) => value !== null)
  @IsInt()
  @Min(1)
  @Max(BOOK_PAGES_MAX)
  pageCount?: number | null;

  @ApiPropertyOptional({ type: String, nullable: true, maxLength: BOOK_TEXT_MAX, description: 'What is known of the right to re-publish the file' })
  @IsOptional()
  @Transform(nullableTextParam)
  @ValidateIf((_dto, value) => value !== null)
  @IsString()
  @Length(1, BOOK_TEXT_MAX)
  rightsNote?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, maxLength: BOOK_TEXT_MAX, description: 'The office’s review notes (never shown to learners)' })
  @IsOptional()
  @Transform(nullableTextParam)
  @ValidateIf((_dto, value) => value !== null)
  @IsString()
  @Length(1, BOOK_TEXT_MAX)
  notes?: string | null;
}

export class CreateLibraryBookDto extends BookFieldsDto {
  @ApiProperty({ type: LocalizedTextDto, description: 'Localized title `{ ar, en?, tr? }`' })
  @IsDefined()
  @IsObject({ message: 'title must be an object { ar, en?, tr? }' })
  @ValidateNested()
  @Type(() => LocalizedTextDto)
  title: LocalizedTextDto;

  @ApiPropertyOptional({ type: () => [BookLinkInputDto], maxItems: BOOK_LINKS_MAX, description: 'Where the book is used; absent = nowhere yet' })
  @ValidateIf((dto: CreateLibraryBookDto) => dto.links !== undefined)
  @IsArray()
  @ArrayMaxSize(BOOK_LINKS_MAX)
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => BookLinkInputDto)
  links?: BookLinkInputDto[];
}

export class UpdateLibraryBookDto extends BookFieldsDto {
  @ApiPropertyOptional({ type: LocalizedTextDto, description: 'Replaced as a whole' })
  @ValidateIf((dto: UpdateLibraryBookDto) => dto.title !== undefined)
  @IsObject({ message: 'title must be an object { ar, en?, tr? }' })
  @ValidateNested()
  @Type(() => LocalizedTextDto)
  title?: LocalizedTextDto;
}

export class BookStatusDto {
  @ApiProperty({ enum: BOOK_ACTIONS, description: 'publish (draft → published), unpublish (→ draft), archive (→ archived), restore (archived → draft)' })
  @IsIn(BOOK_ACTIONS)
  action: BookAction;
}

export class ReplaceBookLinksDto {
  @ApiProperty({ type: () => [BookLinkInputDto], maxItems: BOOK_LINKS_MAX, description: 'The complete list of the book’s links' })
  @IsArray()
  @ArrayMaxSize(BOOK_LINKS_MAX)
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => BookLinkInputDto)
  links: BookLinkInputDto[];
}

export class ImportLinkDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID('all')
  subjectId: string;

  @ApiProperty({ format: 'uuid', description: 'The grade the book is written for (422 grade_mismatch otherwise)' })
  @IsUUID('all')
  gradeId: string;
}

export class ImportCatalogBookDto {
  @ApiProperty({ example: 'meoh-g01-quran-islamic-p1', description: 'The entry of the approved sources (API-358)' })
  @Transform(trimParam)
  @IsString()
  @Matches(/^[a-z0-9][a-z0-9-]{0,79}$/, { message: 'key is an entry key of the approved sources' })
  key: string;

  @ApiProperty({ type: () => [ImportLinkDto], minItems: 1, maxItems: 10, description: 'The subjects of the grade the book serves — one link each' })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(10)
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => ImportLinkDto)
  links: ImportLinkDto[];
}

export class ListLibraryBooksQueryDto {
  @ApiPropertyOptional({ enum: BOOK_STATUSES })
  @IsOptional()
  @IsIn(BOOK_STATUSES)
  status?: BookStatus;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('all')
  subjectId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('all')
  gradeId?: string;

  @ApiPropertyOptional({ maxLength: 100, description: 'Part of the Arabic or English title' })
  @IsOptional()
  @Transform(trimParam)
  @IsString()
  @Length(1, 100)
  q?: string;
}

export class LessonBookInputDto {
  @ApiProperty({ format: 'uuid', description: 'A published book of the lesson’s own subject, grade and section (API-360)' })
  @IsUUID('all')
  bookId: string;

  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 200, description: '«الوحدة / الفصل»' })
  @IsOptional()
  @Transform(nullableTextParam)
  @ValidateIf((_dto, value) => value !== null)
  @IsString()
  @Length(1, 200)
  unit?: string | null;

  @ApiPropertyOptional({ type: 'integer', nullable: true, minimum: 1, maximum: BOOK_PAGES_MAX })
  @IsOptional()
  @Transform(rawNumber)
  @ValidateIf((_dto, value) => value !== null)
  @IsInt()
  @Min(1)
  @Max(BOOK_PAGES_MAX)
  pageFrom?: number | null;

  @ApiPropertyOptional({ type: 'integer', nullable: true, minimum: 1, maximum: BOOK_PAGES_MAX, description: 'Only with pageFrom, never before it' })
  @IsOptional()
  @Transform(rawNumber)
  @ValidateIf((_dto, value) => value !== null)
  @IsInt()
  @Min(1)
  @Max(BOOK_PAGES_MAX)
  pageTo?: number | null;

  @ApiPropertyOptional({ default: true, description: 'false = a reference for the teacher only' })
  @ValidateIf((dto: LessonBookInputDto) => dto.visibleToLearners !== undefined)
  @Transform(rawBoolean)
  @IsBoolean()
  visibleToLearners?: boolean;

  @ApiPropertyOptional({ type: String, nullable: true, maxLength: LESSON_BOOK_INSTRUCTIONS_MAX, description: 'TSK-090 (local): the teacher’s instructions for reading this part; blank or null = none' })
  @IsOptional()
  @Transform(nullableTextParam)
  @ValidateIf((_dto, value) => value !== null)
  @IsString()
  @Length(1, LESSON_BOOK_INSTRUCTIONS_MAX)
  instructions?: string | null;
}

export class ReplaceLessonBooksDto {
  @ApiProperty({ type: () => [LessonBookInputDto], maxItems: LESSON_BOOKS_MAX, description: 'The complete, ordered list of the lesson’s books' })
  @IsArray()
  @ArrayMaxSize(LESSON_BOOKS_MAX)
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => LessonBookInputDto)
  books: LessonBookInputDto[];
}

// ---------------------------------------------------------------------------
// Responses
// ---------------------------------------------------------------------------

export class LibraryNamedDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ type: LocalizedTextDto })
  name: LocalizedText;
}

export class LibraryBookLinkDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ type: () => LibraryNamedDto })
  subject: LibraryNamedDto;

  @ApiProperty({ type: () => LibraryNamedDto })
  grade: LibraryNamedDto;

  @ApiProperty({ type: () => LibraryNamedDto, nullable: true, description: 'null = every section of the grade' })
  section: LibraryNamedDto | null;
}

export class LibraryBookDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ type: LocalizedTextDto })
  title: LocalizedText;

  @ApiProperty({ type: 'integer', nullable: true })
  part: number | null;

  @ApiProperty({ type: String, nullable: true })
  edition: string | null;

  @ApiProperty({ type: String, nullable: true })
  curriculum: string | null;

  @ApiProperty({ type: String, nullable: true })
  sourceName: string | null;

  @ApiProperty({ type: String, nullable: true })
  sourceUrl: string | null;

  @ApiProperty({ type: String, nullable: true })
  fileUrl: string | null;

  @ApiProperty({ type: 'integer', nullable: true })
  pageCount: number | null;

  @ApiProperty({ type: String, nullable: true })
  rightsNote: string | null;

  @ApiProperty({ type: String, nullable: true })
  notes: string | null;

  @ApiProperty({ enum: BOOK_STATUSES })
  status: BookStatus;

  @ApiProperty({ type: String, nullable: true, description: 'The approved-source entry the book was imported from; null = added by hand' })
  importKey: string | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  publishedAt: string | null;

  @ApiProperty({ format: 'date-time' })
  createdAt: string;

  @ApiProperty({ format: 'date-time' })
  updatedAt: string;

  @ApiProperty({ type: () => [LibraryBookLinkDto] })
  links: LibraryBookLinkDto[];

  @ApiProperty({ description: 'Lessons taught from the book' })
  lessonCount: number;
}

export class LibraryBookListDto {
  @ApiProperty({ type: () => [LibraryBookDto] })
  items: LibraryBookDto[];
}

export class LibraryCoverageRowDto {
  @ApiProperty({ type: () => LibraryNamedDto })
  grade: LibraryNamedDto;

  @ApiProperty({ type: () => LibraryNamedDto })
  subject: LibraryNamedDto;

  @ApiProperty({ description: 'Active sections of the grade that teach the subject' })
  sections: number;

  @ApiProperty({ description: 'Of those, the sections a published book serves' })
  coveredSections: number;

  @ApiProperty({ description: 'Published books linked to the subject in this grade (or one of its sections)' })
  publishedBooks: number;

  @ApiProperty({ description: 'Draft books awaiting review, linked the same way' })
  draftBooks: number;

  @ApiProperty({ enum: ['covered', 'partial', 'missing'], description: 'covered = every section has a published book; missing = none has' })
  status: 'covered' | 'partial' | 'missing';

  @ApiProperty({ description: 'Entries of the approved sources written for this grade and subject and not imported yet' })
  catalogBooks: number;
}

export class LibraryCoverageDto {
  @ApiProperty({ type: () => [LibraryCoverageRowDto] })
  items: LibraryCoverageRowDto[];
}

export class CatalogTextDto {
  @ApiProperty()
  ar: string;

  @ApiProperty()
  en: string;
}

export class CatalogSourceDto {
  @ApiProperty()
  key: string;

  @ApiProperty({ type: () => CatalogTextDto })
  name: CatalogTextDto;

  @ApiProperty()
  pageUrl: string;

  @ApiProperty()
  curriculum: string;

  @ApiProperty()
  rightsNote: string;

  @ApiProperty({ example: '2026-12-03', description: 'The day the entries of the source were last checked' })
  checkedOn: string;
}

export class CatalogGradeDto {
  @ApiProperty({ description: '1–9 basic, 10–12 secondary' })
  number: number;

  @ApiProperty({ type: () => CatalogTextDto })
  name: CatalogTextDto;

  @ApiProperty({ type: () => LibraryNamedDto, nullable: true, description: 'The academy’s grade with this name; null = no such grade (not importable)' })
  match: LibraryNamedDto | null;
}

export class CatalogSubjectDto {
  @ApiProperty({ enum: ['quran', 'islamic', 'national'] })
  key: CatalogSubjectKey;

  @ApiProperty({ description: 'The name the source gives the subject' })
  label: string;

  @ApiProperty({ type: () => LibraryNamedDto, nullable: true, description: 'The academy’s subject with this name; null = choose one by hand' })
  match: LibraryNamedDto | null;
}

export class CatalogImportedDto {
  @ApiProperty({ format: 'uuid' })
  bookId: string;

  @ApiProperty({ enum: BOOK_STATUSES })
  status: BookStatus;
}

export class CatalogBookDto {
  @ApiProperty()
  key: string;

  @ApiProperty()
  sourceKey: string;

  @ApiProperty({ type: () => CatalogTextDto })
  title: CatalogTextDto;

  @ApiProperty({ type: 'integer', nullable: true })
  part: number | null;

  @ApiProperty()
  fileName: string;

  @ApiProperty()
  fileUrl: string;

  @ApiProperty({ type: 'integer', nullable: true })
  pageCount: number | null;

  @ApiProperty({ type: () => CatalogGradeDto })
  grade: CatalogGradeDto;

  @ApiProperty({ type: () => [CatalogSubjectDto] })
  subjects: CatalogSubjectDto[];

  @ApiProperty({ type: () => CatalogImportedDto, nullable: true, description: 'The library book imported from the entry; null = not imported' })
  imported: CatalogImportedDto | null;
}

export class LibraryCatalogDto {
  @ApiProperty({ type: () => [CatalogSourceDto] })
  sources: CatalogSourceDto[];

  @ApiProperty({ type: () => [CatalogBookDto] })
  items: CatalogBookDto[];
}

/** A published book a lesson may be taught from (API-360). */
export class AvailableBookDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ type: LocalizedTextDto })
  title: LocalizedText;

  @ApiProperty({ type: 'integer', nullable: true })
  part: number | null;

  @ApiProperty({ type: String, nullable: true })
  edition: string | null;

  @ApiProperty({ type: 'integer', nullable: true })
  pageCount: number | null;

  @ApiProperty({ type: String, nullable: true, description: 'Where the book opens: its file, else its source page' })
  url: string | null;
}

export class CourseSchoolTargetDto {
  @ApiProperty({ format: 'uuid' })
  subjectId: string;

  @ApiProperty({ format: 'uuid' })
  gradeId: string;

  @ApiProperty({ format: 'uuid' })
  sectionId: string;
}

export class CourseBooksDto {
  @ApiProperty({ format: 'uuid' })
  courseId: string;

  @ApiProperty({ type: () => CourseSchoolTargetDto, nullable: true, description: 'The school subject the course is the curriculum of; null = not a school subject (no books in v1)' })
  school: CourseSchoolTargetDto | null;

  @ApiProperty({ type: () => [AvailableBookDto] })
  books: AvailableBookDto[];
}

/** One book of a lesson, as its authors see it (API-226, API-361). */
export class LessonBookDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ format: 'uuid' })
  bookId: string;

  @ApiProperty({ type: LocalizedTextDto })
  title: LocalizedText;

  @ApiProperty({ type: 'integer', nullable: true })
  part: number | null;

  @ApiProperty({ enum: BOOK_STATUSES, description: 'A book that is no longer published is not shown to learners' })
  status: BookStatus;

  @ApiProperty({ type: String, nullable: true })
  unit: string | null;

  @ApiProperty({ type: 'integer', nullable: true })
  pageFrom: number | null;

  @ApiProperty({ type: 'integer', nullable: true })
  pageTo: number | null;

  @ApiProperty()
  visibleToLearners: boolean;

  @ApiProperty({ type: String, nullable: true, description: 'TSK-090 (local): the teacher’s instructions for reading this part' })
  instructions: string | null;

  @ApiProperty({ type: String, nullable: true })
  url: string | null;
}

export class LessonBooksDto {
  @ApiProperty({ format: 'uuid' })
  itemId: string;

  @ApiProperty({ type: () => [LessonBookDto] })
  books: LessonBookDto[];
}

/** One book of a lesson, as a learner sees it (API-231): a published book shown to learners. */
export class LearningItemBookDto {
  @ApiProperty({ type: LocalizedTextDto })
  title: LocalizedText;

  @ApiProperty({ type: 'integer', nullable: true })
  part: number | null;

  @ApiProperty({ type: String, nullable: true })
  edition: string | null;

  @ApiProperty({ type: String, nullable: true })
  unit: string | null;

  @ApiProperty({ type: 'integer', nullable: true })
  pageFrom: number | null;

  @ApiProperty({ type: 'integer', nullable: true })
  pageTo: number | null;

  @ApiProperty({ type: String, nullable: true, description: 'TSK-090 (local): the teacher’s instructions for reading this part' })
  instructions: string | null;

  @ApiProperty({ type: String, nullable: true, description: 'Where the book opens at its source (the library does not re-host it)' })
  url: string | null;
}
