// TSK-098 — the request and response shapes of diplomas (API-384..API-404, master doc 10.2).
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsDefined,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Max,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import type { LocalizedText } from '../authorization/localized-text.js';
import { COVER_IMAGE_URL_MAX, IsCoverUrl } from '../courses/courses.dto.js';
import { rawBoolean, rawNumber } from '../courses/courses.validation.js';
import { EnrollmentStudentDto } from '../enrollments/enrollments.dto.js';
import { LocalizedTextDto } from '../roles/roles.dto.js';
import { FeePlanRefDto, WaitingInvoiceDto } from '../school/school-years.dto.js';
import { BATCH_ACTIONS, DIPLOMA_ACTIONS } from './diplomas.policy.js';
import type { BatchAction, BatchStatus, CourseState, DiplomaAction, DiplomaStatus } from './diplomas.policy.js';

export const DIPLOMA_COURSES_MAX = 30;
export const BATCH_NAME_MAX = 120;
export const BATCH_CAPACITY_MAX = 10000;
export const REASON_MAX = 500;

const DIPLOMA_STATUSES = ['draft', 'published', 'archived'] as const;
const BATCH_STATUSES = ['planned', 'open', 'running', 'completed', 'cancelled'] as const;
const ENROLLMENT_STATUSES = ['pending', 'active', 'completed', 'withdrawn', 'cancelled'] as const;
const COURSE_STATES = ['passed', 'studying', 'waiting', 'locked'] as const;

/** A trimmed string; any other value is left for the validators to refuse. */
function trimmed({ value }: { value: unknown }): unknown {
  return typeof value === 'string' ? value.trim() : value;
}

// ---------------------------------------------------------------------------
// Requests
// ---------------------------------------------------------------------------

export class ListDiplomasQueryDto {
  @ApiPropertyOptional({ enum: DIPLOMA_STATUSES, description: 'Only with `courses.manage`; a reader sees published diplomas only' })
  @IsOptional()
  @IsIn(DIPLOMA_STATUSES)
  status?: DiplomaStatus;
}

export class CreateDiplomaDto {
  @ApiProperty({ type: LocalizedTextDto, description: 'Localized name `{ ar, en?, tr? }`; `ar` is required' })
  @IsDefined()
  @IsObject({ message: 'name must be an object { ar, en?, tr? }' })
  @ValidateNested()
  @Type(() => LocalizedTextDto)
  name: LocalizedTextDto;

  @ApiPropertyOptional({ type: LocalizedTextDto })
  @IsOptional()
  @IsObject({ message: 'description must be an object { ar, en?, tr? }' })
  @ValidateNested()
  @Type(() => LocalizedTextDto)
  description?: LocalizedTextDto;

  @ApiPropertyOptional({ maxLength: COVER_IMAGE_URL_MAX, description: 'An absolute http(s) URL, or an uploaded picture’s url' })
  @IsOptional()
  @IsString()
  @Length(1, COVER_IMAGE_URL_MAX)
  @IsCoverUrl()
  coverImageUrl?: string;

  @ApiPropertyOptional({ default: false, description: 'D-R229: true = one course at a time, in order' })
  @IsOptional()
  @Transform(rawBoolean)
  @IsBoolean()
  sequential?: boolean;
}

/** PATCH semantics: absent = unchanged; `null` clears `description`, `coverImageUrl` and `enrollmentFeePlanId`. */
export class UpdateDiplomaDto {
  @ApiPropertyOptional({ type: LocalizedTextDto, description: 'Replaces the whole localized name; not nullable' })
  @ValidateIf((dto: UpdateDiplomaDto) => dto.name !== undefined)
  @IsObject({ message: 'name must be an object { ar, en?, tr? }' })
  @ValidateNested()
  @Type(() => LocalizedTextDto)
  name?: LocalizedTextDto;

  @ApiPropertyOptional({ type: LocalizedTextDto, nullable: true })
  @IsOptional()
  @ValidateIf((_dto, value) => value !== null)
  @IsObject({ message: 'description must be an object { ar, en?, tr? } or null' })
  @ValidateNested()
  @Type(() => LocalizedTextDto)
  description?: LocalizedTextDto | null;

  @ApiPropertyOptional({ type: String, nullable: true, maxLength: COVER_IMAGE_URL_MAX })
  @ValidateIf((_dto, value) => value !== undefined && value !== null)
  @IsString()
  @Length(1, COVER_IMAGE_URL_MAX)
  @IsCoverUrl()
  coverImageUrl?: string | null;

  @ApiPropertyOptional({ description: 'D-R229; not nullable' })
  @ValidateIf((dto: UpdateDiplomaDto) => dto.sequential !== undefined)
  @Transform(rawBoolean)
  @IsBoolean()
  sequential?: boolean;

  @ApiPropertyOptional({ type: String, format: 'uuid', nullable: true, description: 'D-R228: the diploma’s one price; null = free. Needs `fee_plans.manage`' })
  @IsOptional()
  @ValidateIf((_dto, value) => value !== null)
  @IsUUID('all')
  enrollmentFeePlanId?: string | null;
}

export class ReplaceDiplomaCoursesDto {
  @ApiProperty({ type: [String], format: 'uuid', maxItems: DIPLOMA_COURSES_MAX, description: 'The whole ordered list of published course ids' })
  @IsArray()
  @ArrayMaxSize(DIPLOMA_COURSES_MAX)
  @IsUUID('all', { each: true })
  courseIds: string[];
}

export class DiplomaStatusActionDto {
  @ApiProperty({ enum: DIPLOMA_ACTIONS })
  @IsIn(DIPLOMA_ACTIONS)
  action: DiplomaAction;
}

export class BatchTeacherInputDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID('all')
  courseId: string;

  @ApiProperty({ type: String, format: 'uuid', nullable: true, description: 'A user holding the `teacher` role; null = none yet' })
  @ValidateIf((_dto, value) => value !== null)
  @IsUUID('all')
  teacherUserId: string | null;
}

export class CreateBatchDto {
  @ApiProperty({ maxLength: BATCH_NAME_MAX, example: 'دفعة يناير 2027' })
  @Transform(trimmed)
  @IsString()
  @Length(1, BATCH_NAME_MAX)
  name: string;

  @ApiProperty({ example: '2027-01-10', description: 'A calendar day' })
  @IsDateString({ strict: true })
  @Length(10, 10)
  startsOn: string;

  @ApiPropertyOptional({ type: 'integer', minimum: 1, maximum: BATCH_CAPACITY_MAX, description: 'Seats; absent = no limit' })
  @IsOptional()
  @Transform(rawNumber)
  @IsInt()
  @Min(1)
  @Max(BATCH_CAPACITY_MAX)
  capacity?: number;

  @ApiPropertyOptional({ type: [BatchTeacherInputDto], description: 'One teacher per course (D-R230); a course left out has none yet' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(DIPLOMA_COURSES_MAX)
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => BatchTeacherInputDto)
  teachers?: BatchTeacherInputDto[];
}

/** PATCH semantics: absent = unchanged; `capacity: null` removes the limit. */
export class UpdateBatchDto {
  @ApiPropertyOptional({ maxLength: BATCH_NAME_MAX })
  @ValidateIf((dto: UpdateBatchDto) => dto.name !== undefined)
  @Transform(trimmed)
  @IsString()
  @Length(1, BATCH_NAME_MAX)
  name?: string;

  @ApiPropertyOptional({ example: '2027-01-10' })
  @ValidateIf((dto: UpdateBatchDto) => dto.startsOn !== undefined)
  @IsDateString({ strict: true })
  @Length(10, 10)
  startsOn?: string;

  @ApiPropertyOptional({ type: 'integer', nullable: true, minimum: 1, maximum: BATCH_CAPACITY_MAX })
  @IsOptional()
  @Transform(rawNumber)
  @ValidateIf((_dto, value) => value !== null)
  @IsInt()
  @Min(1)
  @Max(BATCH_CAPACITY_MAX)
  capacity?: number | null;
}

export class BatchStatusActionDto {
  @ApiProperty({ enum: BATCH_ACTIONS })
  @IsIn(BATCH_ACTIONS)
  action: BatchAction;
}

export class ReplaceBatchTeachersDto {
  @ApiProperty({ type: [BatchTeacherInputDto] })
  @IsArray()
  @ArrayMaxSize(DIPLOMA_COURSES_MAX)
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => BatchTeacherInputDto)
  teachers: BatchTeacherInputDto[];
}

export class AddDiplomaStudentDto {
  @ApiProperty({ format: 'uuid', description: 'A user holding the `student` role' })
  @IsUUID('all')
  studentId: string;
}

export const DIPLOMA_ENROLLMENT_ACTIONS = ['approve', 'reject', 'withdraw'] as const;
export type DiplomaEnrollmentAction = (typeof DIPLOMA_ENROLLMENT_ACTIONS)[number];

export class DiplomaEnrollmentActionDto {
  @ApiProperty({ enum: DIPLOMA_ENROLLMENT_ACTIONS, description: 'approve a pending request (refused while unpaid), reject it (a reason), withdraw an active student' })
  @IsIn(DIPLOMA_ENROLLMENT_ACTIONS)
  action: DiplomaEnrollmentAction;

  @ApiPropertyOptional({ maxLength: REASON_MAX, description: 'Required to reject; optional to withdraw' })
  @ValidateIf((dto: DiplomaEnrollmentActionDto) => dto.reason !== undefined)
  @Transform(trimmed)
  @IsString()
  @Length(1, REASON_MAX)
  reason?: string;
}

export const DIPLOMA_REQUEST_STATES = ['pending', 'active', 'completed', 'withdrawn', 'cancelled', 'all'] as const;

export class ListDiplomaEnrollmentsQueryDto {
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('all')
  diplomaId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('all')
  batchId?: string;

  @ApiPropertyOptional({ enum: DIPLOMA_REQUEST_STATES, default: 'all' })
  @IsOptional()
  @IsIn(DIPLOMA_REQUEST_STATES)
  status?: (typeof DIPLOMA_REQUEST_STATES)[number];
}

export class MyDiplomasQueryDto {
  @ApiPropertyOptional({ format: 'uuid', description: 'A guardian’s child (read only); absent = the caller, else their first child' })
  @IsOptional()
  @IsUUID('all')
  studentId?: string;
}

// ---------------------------------------------------------------------------
// Responses
// ---------------------------------------------------------------------------

export class DiplomaCourseDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty()
  code: string;

  @ApiProperty({ type: () => LocalizedTextDto })
  name: LocalizedText;

  @ApiProperty({ type: String, nullable: true })
  coverImageUrl: string | null;

  @ApiProperty({ description: 'Its place in the diploma, from 1' })
  position: number;

  @ApiProperty({ description: 'Published lessons of its curriculum' })
  lessonCount: number;

  @ApiProperty({ type: () => LocalizedTextDto, nullable: true, description: 'The course’s own description — the catalog’s diploma page shows it' })
  description: LocalizedText | null;

  @ApiProperty({ type: Number, nullable: true, description: 'The course’s duration in hours, as stored' })
  durationHours: number | null;
}

export class DiplomaTeacherRefDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty()
  fullName: string;

  @ApiProperty({ type: String, nullable: true })
  displayName: string | null;
}

export class BatchClassDto {
  @ApiProperty({ format: 'uuid' })
  courseId: string;

  @ApiProperty({ format: 'uuid' })
  classId: string;

  @ApiProperty()
  classCode: string;

  @ApiProperty({ type: () => DiplomaTeacherRefDto, nullable: true })
  teacher: DiplomaTeacherRefDto | null;

  @ApiProperty({ description: 'Active and completed students of the class' })
  students: number;
}

export class BatchDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ format: 'uuid' })
  diplomaId: string;

  @ApiProperty()
  code: string;

  @ApiProperty()
  name: string;

  @ApiProperty({ example: '2027-01-10' })
  startsOn: string;

  @ApiProperty({ type: 'integer', nullable: true })
  capacity: number | null;

  @ApiProperty({ enum: BATCH_STATUSES })
  status: BatchStatus;

  @ApiProperty({ enum: BATCH_ACTIONS, isArray: true })
  allowedActions: BatchAction[];

  @ApiProperty({ description: 'Pending requests' })
  pending: number;

  @ApiProperty({ description: 'Active and completed students' })
  enrolled: number;

  @ApiProperty({ type: [BatchClassDto] })
  classes: BatchClassDto[];
}

export class DiplomaDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ example: 'DIP-00001' })
  code: string;

  @ApiProperty({ type: () => LocalizedTextDto })
  name: LocalizedText;

  @ApiProperty({ type: () => LocalizedTextDto, nullable: true })
  description: LocalizedText | null;

  @ApiProperty({ type: String, nullable: true })
  coverImageUrl: string | null;

  @ApiProperty()
  sequential: boolean;

  @ApiProperty({ enum: DIPLOMA_STATUSES })
  status: DiplomaStatus;

  @ApiProperty({ enum: DIPLOMA_ACTIONS, isArray: true })
  allowedActions: DiplomaAction[];

  @ApiProperty({ type: () => FeePlanRefDto, nullable: true, description: 'Null = free' })
  feePlan: FeePlanRefDto | null;

  @ApiProperty({ type: [DiplomaCourseDto] })
  courses: DiplomaCourseDto[];

  @ApiProperty({ description: 'Batches of any state' })
  batchCount: number;

  @ApiProperty({ description: 'ISO 8601' })
  updatedAt: string;
}

export class DiplomaDetailDto extends DiplomaDto {
  @ApiProperty({ type: [BatchDto], description: 'Newest first; only for `classes.manage`, otherwise the open and running ones' })
  batches: BatchDto[];
}

export class DiplomaListDto {
  @ApiProperty({ type: [DiplomaDto] })
  items: DiplomaDto[];
}

export class DiplomaRefDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty()
  code: string;

  @ApiProperty({ type: () => LocalizedTextDto })
  name: LocalizedText;
}

export class BatchRefDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty()
  code: string;

  @ApiProperty()
  name: string;

  @ApiProperty()
  startsOn: string;

  @ApiProperty({ enum: BATCH_STATUSES })
  status: BatchStatus;
}

export class DiplomaEnrollmentDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ type: () => DiplomaRefDto })
  diploma: DiplomaRefDto;

  @ApiProperty({ type: () => BatchRefDto })
  batch: BatchRefDto;

  @ApiProperty({ type: () => EnrollmentStudentDto, description: 'In the caller’s D-R07 projection' })
  student: EnrollmentStudentDto;

  @ApiProperty({ enum: ENROLLMENT_STATUSES })
  status: string;

  @ApiProperty()
  requestedAt: string;

  @ApiProperty({ type: String, nullable: true })
  activatedAt: string | null;

  @ApiProperty({ type: String, nullable: true })
  completedAt: string | null;

  @ApiProperty({ type: String, nullable: true })
  withdrawnAt: string | null;

  @ApiProperty({ type: String, nullable: true })
  rejectedAt: string | null;

  @ApiProperty({ type: String, nullable: true })
  rejectionReason: string | null;

  @ApiProperty({ type: () => WaitingInvoiceDto, nullable: true, description: 'The request’s invoice and its payment state' })
  invoice: WaitingInvoiceDto | null;

  @ApiProperty({ description: 'A pending request whose invoice is paid (or that has none)' })
  approvable: boolean;
}

export class DiplomaEnrollmentListDto {
  @ApiProperty({ type: [DiplomaEnrollmentDto] })
  items: DiplomaEnrollmentDto[];
}

export class DiplomaCourseProgressDto {
  @ApiProperty({ format: 'uuid' })
  courseId: string;

  @ApiProperty()
  code: string;

  @ApiProperty({ type: () => LocalizedTextDto })
  name: LocalizedText;

  @ApiProperty({ type: String, nullable: true })
  coverImageUrl: string | null;

  @ApiProperty()
  position: number;

  @ApiProperty({ enum: COURSE_STATES })
  state: CourseState;

  @ApiProperty({ type: String, format: 'uuid', nullable: true, description: 'The batch class; null until the student is enrolled in it' })
  classId: string | null;

  @ApiProperty({ type: Number, nullable: true, description: 'The passing final grade, when passed' })
  percent: number | null;

  @ApiProperty({ type: () => LocalizedTextDto, nullable: true })
  label: LocalizedText | null;

  @ApiProperty({ type: String, nullable: true })
  letter: string | null;

  @ApiProperty({ description: 'Passed before the diploma (D-R232)' })
  priorCredit: boolean;

  @ApiProperty({ type: () => DiplomaTeacherRefDto, nullable: true })
  teacher: DiplomaTeacherRefDto | null;
}

export class DiplomaCertificateRefDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty()
  serial: string;

  @ApiProperty({ enum: ['issued', 'revoked'] })
  status: string;

  @ApiProperty()
  issuedAt: string;
}

export class DiplomaStandingDto {
  @ApiProperty({ format: 'uuid', description: 'The diploma enrollment' })
  id: string;

  @ApiProperty({ type: () => DiplomaRefDto })
  diploma: DiplomaRefDto;

  @ApiProperty({ type: String, nullable: true })
  coverImageUrl: string | null;

  @ApiProperty()
  sequential: boolean;

  @ApiProperty({ type: () => BatchRefDto })
  batch: BatchRefDto;

  @ApiProperty({ type: () => EnrollmentStudentDto })
  student: EnrollmentStudentDto;

  @ApiProperty({ enum: ENROLLMENT_STATUSES })
  status: string;

  @ApiProperty({ type: [DiplomaCourseProgressDto] })
  courses: DiplomaCourseProgressDto[];

  @ApiProperty()
  passed: number;

  @ApiProperty({ type: Number, nullable: true, description: 'D-R233: the plain average of the passed courses so far' })
  average: number | null;

  @ApiProperty({ type: () => LocalizedTextDto, nullable: true, description: 'The default scheme’s band of the average, once complete' })
  label: LocalizedText | null;

  @ApiProperty({ type: String, nullable: true })
  letter: string | null;

  @ApiProperty({ type: () => WaitingInvoiceDto, nullable: true })
  invoice: WaitingInvoiceDto | null;

  @ApiProperty({ type: () => DiplomaCertificateRefDto, nullable: true })
  certificate: DiplomaCertificateRefDto | null;

  @ApiProperty()
  requestedAt: string;

  @ApiProperty({ type: String, nullable: true })
  completedAt: string | null;
}

export class MyDiplomaStudentDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty()
  fullName: string;

  @ApiProperty({ type: String, nullable: true })
  displayName: string | null;

  @ApiProperty({ enum: ['self', 'child'] })
  relation: 'self' | 'child';
}

export class MyDiplomasDto {
  @ApiProperty({ type: [MyDiplomaStudentDto], description: 'Whose diplomas the caller may read (self, then each linked child)' })
  students: MyDiplomaStudentDto[];

  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  studentId: string | null;

  @ApiProperty({ type: [DiplomaStandingDto], description: 'Newest first; cancelled requests left out' })
  items: DiplomaStandingDto[];
}

export class CatalogBatchDto extends BatchRefDto {
  @ApiProperty({ type: 'integer', nullable: true, description: 'Free seats; null = no limit' })
  seatsLeft: number | null;
}

export class CatalogDiplomaDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty()
  code: string;

  @ApiProperty({ type: () => LocalizedTextDto })
  name: LocalizedText;

  @ApiProperty({ type: () => LocalizedTextDto, nullable: true })
  description: LocalizedText | null;

  @ApiProperty({ type: String, nullable: true })
  coverImageUrl: string | null;

  @ApiProperty()
  sequential: boolean;

  @ApiProperty({ type: () => FeePlanRefDto, nullable: true, description: 'Null = free' })
  feePlan: FeePlanRefDto | null;

  @ApiProperty({ type: [DiplomaCourseDto] })
  courses: DiplomaCourseDto[];

  @ApiProperty({ type: [CatalogBatchDto], description: 'Open and running batches' })
  batches: CatalogBatchDto[];

  @ApiProperty({ type: String, format: 'uuid', nullable: true, description: 'The caller’s open (pending or active) enrollment in this diploma' })
  myEnrollmentId: string | null;
}

export class CatalogDiplomaListDto {
  @ApiProperty({ type: [CatalogDiplomaDto] })
  items: CatalogDiplomaDto[];
}

export class DiplomaTranscriptDto extends DiplomaStandingDto {
  @ApiProperty({ type: () => LocalizedTextDto, description: 'The academy name' })
  academy: LocalizedText;
}
