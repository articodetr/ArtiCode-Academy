import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsIn, IsOptional, IsString, IsUUID, MaxLength, ValidateIf } from 'class-validator';
import { LocalizedTextDto } from '../roles/roles.dto.js';
import type { LocalizedText } from '../authorization/localized-text.js';
import type { RecitationRating, RecitationStatus } from '../generated/prisma/client.js';
import { RECITATION_COMMENT_MAX, RECITATION_CONTENT_TYPES, RECITATION_RATINGS, RECITATION_STATUSES } from './recitations.rules.js';
import type { RecitationBlocker } from './recitations.rules.js';

const BLOCKERS = ['not_accepted', 'not_active', 'pending'] as const;

export class RecitationPersonDto {
  @ApiProperty({ type: String })
  fullName: string;

  @ApiProperty({ type: String, nullable: true })
  displayName: string | null;
}

/** One recitation as every reader sees it. Never the bytes: API-376 plays them. */
export class RecitationDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ enum: RECITATION_STATUSES, description: 'submitted = waits for the teacher; reviewed = rated; returned = to be recorded again' })
  status: RecitationStatus;

  @ApiProperty({ enum: RECITATION_CONTENT_TYPES })
  contentType: string;

  @ApiProperty({ type: 'integer' })
  bytes: number;

  @ApiProperty({ type: 'integer', description: 'The recorder’s length, 1..300 seconds' })
  durationSeconds: number;

  @ApiProperty({ type: String, format: 'date-time' })
  submittedAt: string;

  @ApiProperty({ enum: RECITATION_RATINGS, nullable: true, description: 'Exactly for `reviewed`. Feedback only — never a grade' })
  rating: RecitationRating | null;

  @ApiProperty({ type: String, nullable: true, description: 'The teacher’s comment (always present on `returned`)' })
  comment: string | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  reviewedAt: string | null;

  @ApiProperty({ type: () => RecitationPersonDto, nullable: true, description: 'The reviewer by name only' })
  reviewer: RecitationPersonDto | null;

  @ApiProperty({ type: String, description: 'The protected path of the recording (API-376) — fetched with the bearer token, never a public link' })
  audioUrl: string;
}

/** API-372 — the caller's own recitations of one lesson, and whether they may send one now. */
export class MyItemRecitationsDto {
  @ApiProperty({ format: 'uuid' })
  itemId: string;

  @ApiProperty({ type: Boolean, description: 'The teacher opened the lesson to recitations' })
  acceptsRecitation: boolean;

  @ApiProperty({ enum: BLOCKERS, nullable: true, description: 'Why a new recitation cannot be sent now, in the order API-373 checks — null = it can' })
  blocker: RecitationBlocker | null;

  @ApiProperty({ type: 'integer', description: 'The longest recording, in seconds (300)' })
  maxSeconds: number;

  @ApiProperty({ type: 'integer', description: 'The largest recording, in bytes' })
  maxBytes: number;

  @ApiProperty({ type: [String], enum: RECITATION_CONTENT_TYPES })
  contentTypes: string[];

  @ApiProperty({ type: () => [RecitationDto], description: 'Newest first — at most three are kept' })
  items: RecitationDto[];
}

export class RecitationStudentDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ type: String })
  fullName: string;

  @ApiProperty({ type: String, nullable: true })
  displayName: string | null;
}

export class RecitationLessonDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ format: 'uuid' })
  courseId: string;

  @ApiProperty({ type: () => LocalizedTextDto })
  title: LocalizedText;
}

export class RecitationClassDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ type: String })
  code: string;

  @ApiProperty({ type: () => LocalizedTextDto })
  name: LocalizedText;
}

/** A recitation in a list: with its learner, lesson and class. */
export class RecitationListItemDto extends RecitationDto {
  @ApiProperty({ type: () => RecitationStudentDto })
  student: RecitationStudentDto;

  @ApiProperty({ type: () => RecitationLessonDto })
  lesson: RecitationLessonDto;

  @ApiProperty({ type: () => RecitationClassDto })
  class: RecitationClassDto;

  @ApiProperty({ enum: ['self', 'child', 'teacher'], description: 'self = my own; child = a linked child’s (read only); teacher = to review' })
  relation: 'self' | 'child' | 'teacher';
}

export class RecitationListDto {
  @ApiProperty({ type: () => [RecitationListItemDto] })
  items: RecitationListItemDto[];

  @ApiProperty({ type: 'integer', description: 'Recitations waiting for review among the listed classes / students (before `status` and the cap)' })
  pendingCount: number;
}

const rawString = ({ obj, key }: { obj: Record<string, unknown>; key: string }): unknown => obj[key];

export class ListClassRecitationsQueryDto {
  @ApiPropertyOptional({ enum: [...RECITATION_STATUSES, 'all'], description: 'Default `all`' })
  @IsOptional()
  @IsIn([...RECITATION_STATUSES, 'all'])
  status?: RecitationStatus | 'all';

  @ApiPropertyOptional({ format: 'uuid', description: 'Only this lesson' })
  @IsOptional()
  @IsUUID('all')
  itemId?: string;
}

export class ListMyRecitationsQueryDto {
  @ApiPropertyOptional({ format: 'uuid', description: 'Only this student — the caller, or a linked child while the caller holds `guardian`; anyone else matches nothing' })
  @IsOptional()
  @IsUUID('all')
  studentId?: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'Only this class' })
  @IsOptional()
  @IsUUID('all')
  classId?: string;
}

/** API-375 — `review` rates (and may comment); `return` asks for a new recording and needs a comment. */
export class ReviewRecitationDto {
  @ApiProperty({ enum: ['review', 'return'] })
  @Transform(rawString)
  @IsIn(['review', 'return'])
  action: 'review' | 'return';

  @ApiPropertyOptional({ enum: RECITATION_RATINGS, description: 'Required with `review`, refused with `return`' })
  @Transform(rawString)
  @ValidateIf((dto: ReviewRecitationDto) => dto.rating !== undefined && dto.rating !== null)
  @IsIn(RECITATION_RATINGS)
  rating?: RecitationRating | null;

  @ApiPropertyOptional({ type: String, maxLength: RECITATION_COMMENT_MAX, description: 'Trimmed; blank = none. Required with `return`' })
  @Transform(rawString)
  @ValidateIf((dto: ReviewRecitationDto) => dto.comment !== undefined && dto.comment !== null)
  @IsString()
  @MaxLength(RECITATION_COMMENT_MAX)
  comment?: string | null;
}
