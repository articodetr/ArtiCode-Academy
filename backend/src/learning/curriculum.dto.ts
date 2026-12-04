import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDefined,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsUUID,
  Max,
  Min,
  Validate,
  ValidateIf,
  ValidateNested,
  ValidatorConstraint,
} from 'class-validator';
import type { ValidationArguments, ValidatorConstraintInterface } from 'class-validator';
import type { LocalizedText } from '../authorization/localized-text.js';
import { rawBoolean, rawNumber } from '../courses/courses.validation.js';
import { SYLLABUS_ITEMS_MAX, SYLLABUS_MINUTES_MAX } from '../courses/syllabus.dto.js';
import type { LearningItemKind } from '../generated/prisma/client.js';
import { LessonBookDto } from '../library/library.dto.js';
import { LocalizedTextDto } from '../roles/roles.dto.js';
import { LEARNING_ITEM_KINDS, RESOURCES_MAX } from './learning.content.js';
import type { CompletionMode } from './learning.content.js';

/** At most 50 levels per course (D-R130); the lessons stay bounded by SYLLABUS_ITEMS_MAX in total. */
export const CURRICULUM_SECTIONS_MAX = 50;

/** TSK-091 (local): at most 30 units in one level and 200 in a course. */
export const CURRICULUM_UNITS_PER_SECTION_MAX = 30;
export const CURRICULUM_UNITS_MAX = 200;

/** D-R145: a level opens at most a year after the learner's class starts (the column's CHECK: 0..365). */
export const RELEASE_AFTER_DAYS_MAX = 365;

export const COMPLETION_MODES = ['manual', 'playback', 'attendance'] as const satisfies readonly CompletionMode[];

/** The raw JSON value: no implicit conversion of a free-form object or array. */
function rawValue({ obj, key }: { obj: Record<string, unknown>; key: string }): unknown {
  return obj[key];
}

// ---------------------------------------------------------------------------
// API-227 — the complete structure
// ---------------------------------------------------------------------------

export class CurriculumItemInputDto {
  @ApiPropertyOptional({ format: 'uuid', description: 'Id of an existing lesson of this course; absent for a new lesson (a `text` lesson without content)' })
  @IsOptional()
  @IsUUID('all')
  id?: string;

  @ApiProperty({ type: LocalizedTextDto, description: 'Localized title `{ ar, en?, tr? }`; `ar` required' })
  @IsDefined()
  @IsObject({ message: 'title must be an object { ar, en?, tr? }' })
  @ValidateNested()
  @Type(() => LocalizedTextDto)
  title: LocalizedTextDto;

  @ApiPropertyOptional({ type: LocalizedTextDto, nullable: true, description: 'Absent or null = no description (the structure is the complete state)' })
  @IsOptional()
  @ValidateIf((_dto, value) => value !== null)
  @IsObject({ message: 'description must be an object { ar, en?, tr? } or null' })
  @ValidateNested()
  @Type(() => LocalizedTextDto)
  description?: LocalizedTextDto | null;

  @ApiPropertyOptional({ type: 'integer', nullable: true, minimum: 1, maximum: SYLLABUS_MINUTES_MAX, example: 45, description: 'Absent or null = no estimate; a JSON number' })
  @IsOptional()
  @Transform(rawNumber)
  @ValidateIf((_dto, value) => value !== null)
  @IsInt()
  @Min(1)
  @Max(SYLLABUS_MINUTES_MAX)
  estimatedMinutes?: number | null;

  @ApiProperty({ type: Boolean, description: 'A required lesson counts in the progress (D-R135); a JSON boolean' })
  @Transform(rawBoolean)
  @IsDefined()
  @IsBoolean()
  isRequired: boolean;

  @ApiProperty({ type: Boolean, description: 'An unpublished lesson is hidden from learners and left out of their progress (D-R135); a JSON boolean' })
  @Transform(rawBoolean)
  @IsDefined()
  @IsBoolean()
  isPublished: boolean;
}

/** TSK-091 (local): a unit of a level with its lessons in order. */
export class CurriculumUnitInputDto {
  @ApiPropertyOptional({ format: 'uuid', description: 'Id of an existing unit of this course (it may move to another level); absent for a new unit' })
  @IsOptional()
  @IsUUID('all')
  id?: string;

  @ApiProperty({ type: LocalizedTextDto, description: 'The unit’s name «قصار السور» `{ ar, en?, tr? }`; `ar` required' })
  @IsDefined()
  @IsObject({ message: 'title must be an object { ar, en?, tr? }' })
  @ValidateNested()
  @Type(() => LocalizedTextDto)
  title: LocalizedTextDto;

  @ApiPropertyOptional({ type: LocalizedTextDto, nullable: true, description: 'Absent or null = no description' })
  @IsOptional()
  @ValidateIf((_dto, value) => value !== null)
  @IsObject({ message: 'description must be an object { ar, en?, tr? } or null' })
  @ValidateNested()
  @Type(() => LocalizedTextDto)
  description?: LocalizedTextDto | null;

  @ApiProperty({ type: [CurriculumItemInputDto], maxItems: SYLLABUS_ITEMS_MAX, description: 'The lessons of this unit in order' })
  @IsArray()
  @ArrayMaxSize(SYLLABUS_ITEMS_MAX)
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => CurriculumItemInputDto)
  items: CurriculumItemInputDto[];
}

export class CurriculumSectionInputDto {
  @ApiPropertyOptional({ format: 'uuid', description: 'Id of an existing level of this course; absent for a new level' })
  @IsOptional()
  @IsUUID('all')
  id?: string;

  @ApiPropertyOptional({ type: LocalizedTextDto, nullable: true, description: 'Shown after «المستوى N»; absent or null = no title' })
  @IsOptional()
  @ValidateIf((_dto, value) => value !== null)
  @IsObject({ message: 'title must be an object { ar, en?, tr? } or null' })
  @ValidateNested()
  @Type(() => LocalizedTextDto)
  title?: LocalizedTextDto | null;

  @ApiPropertyOptional({ type: LocalizedTextDto, nullable: true, description: 'Absent or null = no description' })
  @IsOptional()
  @ValidateIf((_dto, value) => value !== null)
  @IsObject({ message: 'description must be an object { ar, en?, tr? } or null' })
  @ValidateNested()
  @Type(() => LocalizedTextDto)
  description?: LocalizedTextDto | null;

  @ApiPropertyOptional({
    type: 'integer',
    nullable: true,
    minimum: 0,
    maximum: RELEASE_AFTER_DAYS_MAX,
    example: 14,
    description:
      'D-R145: for a learner the level opens on their class’s start day + N days (the academy’s time zone); absent or null = open from the start ' +
      '(the structure is the complete state); a JSON number',
  })
  @IsOptional()
  @Transform(rawNumber)
  @ValidateIf((_dto, value) => value !== null)
  @IsInt()
  @Min(0)
  @Max(RELEASE_AFTER_DAYS_MAX)
  releaseAfterDays?: number | null;

  @ApiProperty({ type: [CurriculumItemInputDto], maxItems: SYLLABUS_ITEMS_MAX, description: 'The lessons directly in this level, in order (before its units)' })
  @IsArray()
  @ArrayMaxSize(SYLLABUS_ITEMS_MAX)
  @ValidateNested({ each: true })
  @Type(() => CurriculumItemInputDto)
  items: CurriculumItemInputDto[];

  @ApiPropertyOptional({
    type: [CurriculumUnitInputDto],
    maxItems: CURRICULUM_UNITS_PER_SECTION_MAX,
    description: 'TSK-091 (local): the units of this level in order, each with its lessons; absent = a level without units (the structure is the complete state)',
  })
  @ValidateIf((dto: { units?: unknown }) => dto.units !== undefined)
  @IsArray()
  @ArrayMaxSize(CURRICULUM_UNITS_PER_SECTION_MAX)
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => CurriculumUnitInputDto)
  units?: CurriculumUnitInputDto[];
}

/** The levels' lessons and the loose lessons together stay within SYLLABUS_ITEMS_MAX. */
@ValidatorConstraint({ name: 'curriculumItemsWithinMax' })
class CurriculumItemsWithinMax implements ValidatorConstraintInterface {
  validate(_value: unknown, args: ValidationArguments): boolean {
    const dto = args.object as { sections?: unknown; looseItems?: unknown };
    const count = (list: unknown) => (Array.isArray(list) ? list.length : 0);
    const sections = Array.isArray(dto.sections) ? dto.sections : [];
    const unitsOf = (section: unknown): unknown[] => {
      const units = (section as { units?: unknown } | null)?.units;
      return Array.isArray(units) ? units : [];
    };
    const itemsOfUnits = (section: unknown): number => unitsOf(section).reduce<number>((sum, unit) => sum + count((unit as { items?: unknown } | null)?.items), 0);
    const total = sections.reduce<number>((sum, section) => sum + count((section as { items?: unknown } | null)?.items) + itemsOfUnits(section), 0) + count(dto.looseItems);
    const units = sections.reduce<number>((sum, section) => sum + unitsOf(section).length, 0);
    return total <= SYLLABUS_ITEMS_MAX && units <= CURRICULUM_UNITS_MAX;
  }

  defaultMessage(): string {
    return `a curriculum holds at most ${SYLLABUS_ITEMS_MAX} lessons and ${CURRICULUM_UNITS_MAX} units in total`;
  }
}

/** API-227: the complete curriculum — levels in order (position 0 first), then the lessons outside every level. */
export class ReplaceCurriculumDto {
  @ApiProperty({ type: [CurriculumSectionInputDto], maxItems: CURRICULUM_SECTIONS_MAX, description: `Every level in order; at most ${SYLLABUS_ITEMS_MAX} lessons in the whole body` })
  @IsArray()
  @ArrayMaxSize(CURRICULUM_SECTIONS_MAX)
  @ValidateNested({ each: true })
  @Type(() => CurriculumSectionInputDto)
  @Validate(CurriculumItemsWithinMax)
  sections: CurriculumSectionInputDto[];

  @ApiPropertyOptional({ type: [CurriculumItemInputDto], maxItems: SYLLABUS_ITEMS_MAX, description: 'Lessons outside every level, after the levels; absent = none' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(SYLLABUS_ITEMS_MAX)
  @ValidateNested({ each: true })
  @Type(() => CurriculumItemInputDto)
  looseItems?: CurriculumItemInputDto[];
}

// ---------------------------------------------------------------------------
// API-228 — one lesson's content
// ---------------------------------------------------------------------------

/**
 * API-228: the lesson's kind, its content (checked against the kind by
 * `parseLessonContent()` — `content_invalid`) and its resources. All three
 * are present; `content: null` = no content yet, `resources: []` = none.
 */
export class ReplaceLessonContentDto {
  @ApiProperty({ enum: LEARNING_ITEM_KINDS, description: 'What the lesson holds (D-R131)' })
  @IsDefined()
  @IsIn(LEARNING_ITEM_KINDS)
  kind: LearningItemKind;

  @ApiProperty({
    type: 'object',
    additionalProperties: true,
    nullable: true,
    description:
      'By kind — text `{ body }`; video `{ provider: file|youtube|vimeo, url, durationSeconds?, captions? }` (a file video needs `durationSeconds`, captions only for a file); ' +
      'audio `{ url, durationSeconds }`; pdf `{ url }`; image `{ url, alt? }`; file `{ url, fileName? }`; live `{ note? }`. https URLs only. null = no content yet.',
  })
  @Transform(rawValue)
  @ValidateIf((_dto, value) => value !== null)
  @IsDefined({ message: 'content must be an object or null' })
  @IsObject({ message: 'content must be an object or null' })
  content: Record<string, unknown> | null;

  @ApiProperty({ type: () => [LessonResourceDto], maxItems: RESOURCES_MAX, description: 'Downloadable resources `[{ title, url }]` (https); [] = none' })
  @Transform(rawValue)
  @IsDefined()
  @IsArray()
  resources: unknown[];
}

// ---------------------------------------------------------------------------
// Responses
// ---------------------------------------------------------------------------

export class LessonResourceDto {
  @ApiProperty({ type: () => LocalizedTextDto, description: 'Localized title `{ ar, en?, tr? }`' })
  title: LocalizedText;

  @ApiProperty({ example: 'https://cdn.example.org/handout.pdf', description: 'An absolute https URL' })
  url: string;
}

export class CurriculumItemDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ type: 'integer', description: 'Position in the course (0 first; the learning order sorts by level first)' })
  sortOrder: number;

  @ApiProperty({ type: String, format: 'uuid', nullable: true, description: 'TSK-091 (local): the unit of its level the lesson sits in; null = directly in the level (or loose)' })
  unitId: string | null;

  @ApiProperty({ type: () => LocalizedTextDto, description: 'Localized title `{ ar, en?, tr? }`' })
  title: LocalizedText;

  @ApiProperty({ type: () => LocalizedTextDto, nullable: true })
  description: LocalizedText | null;

  @ApiProperty({ type: 'integer', nullable: true })
  estimatedMinutes: number | null;

  @ApiProperty({ enum: LEARNING_ITEM_KINDS })
  kind: LearningItemKind;

  @ApiProperty({ type: 'object', additionalProperties: true, nullable: true, description: 'The content of the kind as stored (a value that no longer fits its kind reads as null)' })
  content: Record<string, unknown> | null;

  @ApiProperty({ type: () => [LessonResourceDto] })
  resources: LessonResourceDto[];

  @ApiProperty({ type: Boolean })
  isRequired: boolean;

  @ApiProperty({ type: Boolean })
  isPublished: boolean;

  @ApiProperty({ enum: COMPLETION_MODES, description: 'manual = API-234 (the learner’s button, or the page’s tracking of a YouTube video); playback = enough of the media played; attendance = a live lesson attended (D-R134)' })
  completionMode: CompletionMode;

  @ApiProperty({ type: 'integer', nullable: true, description: 'The media length when known, else the estimate in seconds' })
  durationSeconds: number | null;

  @ApiProperty({ type: 'integer', description: 'Learners with progress on this lesson — such a lesson can only be unpublished, never deleted (D-R135)' })
  progressCount: number;

  @ApiProperty({ type: 'integer', description: 'D-R143: the non-cancelled class sessions (MOD-06 lessons) linked to this lesson, in every class of the course' })
  sessionCount: number;

  @ApiProperty({ type: () => [LessonBookDto], description: 'MOD-22 (D-R185): the library books the lesson is taught from, in order — unit, pages and whether learners see each; [] = none (API-361 changes them)' })
  books: LessonBookDto[];

  @ApiProperty({ description: 'ISO 8601' })
  updatedAt: string;
}

/** TSK-091 (local): a unit of a level (its lessons are the level's `items` whose `unitId` names it). */
export class CurriculumUnitDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ type: 'integer', description: '1-based number of the unit in its level («الوحدة الأولى» = 1)' })
  number: number;

  @ApiProperty({ type: 'integer', description: 'Position in the level (0 first)' })
  sortOrder: number;

  @ApiProperty({ type: () => LocalizedTextDto })
  title: LocalizedText;

  @ApiProperty({ type: () => LocalizedTextDto, nullable: true })
  description: LocalizedText | null;
}

export class CurriculumSectionDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ type: 'integer', description: '1-based number of the level («المستوى الأول» = 1)' })
  number: number;

  @ApiProperty({ type: 'integer', description: 'Position (0 first)' })
  sortOrder: number;

  @ApiProperty({ type: () => LocalizedTextDto, nullable: true })
  title: LocalizedText | null;

  @ApiProperty({ type: () => LocalizedTextDto, nullable: true })
  description: LocalizedText | null;

  @ApiProperty({
    type: 'integer',
    nullable: true,
    minimum: 0,
    maximum: RELEASE_AFTER_DAYS_MAX,
    description: 'D-R145: the level opens for a learner on their class’s start day + N days; null = open from the start',
  })
  releaseAfterDays: number | null;

  @ApiProperty({ type: () => [CurriculumItemDto], description: 'Every lesson of the level in learning order — its direct lessons, then its units’ lessons; empty for an empty level' })
  items: CurriculumItemDto[];

  @ApiProperty({ type: () => [CurriculumUnitDto], description: 'TSK-091 (local): the level’s units in order; [] = none' })
  units: CurriculumUnitDto[];
}

export class CurriculumDto {
  @ApiProperty({ format: 'uuid' })
  courseId: string;

  @ApiProperty()
  courseCode: string;

  @ApiProperty({ type: Boolean, description: 'True when the caller holds `courses.manage` (a teacher reads without editing)' })
  canManage: boolean;

  @ApiProperty({ type: () => [CurriculumSectionDto], description: 'Every level in order, empty ones too' })
  sections: CurriculumSectionDto[];

  @ApiProperty({ type: () => [CurriculumItemDto], description: 'The lessons outside every level, in order (after the levels)' })
  looseItems: CurriculumItemDto[];
}
