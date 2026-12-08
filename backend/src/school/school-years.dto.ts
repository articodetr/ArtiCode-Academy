// TSK-097 — the contracts of the school year (roadmap §4w, D-R219..D-R225; API-378..API-383 in master doc 10.2).
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsString, IsUUID, Length, ValidateIf } from 'class-validator';
import type { LocalizedText } from '../authorization/localized-text.js';
import { EnrollmentStudentDto } from '../enrollments/enrollments.dto.js';
import { LocalizedTextDto } from '../roles/roles.dto.js';
import { SchoolGradeRefDto, SchoolSectionRefDto, SchoolSubjectRefDto } from './school.dto.js';
import { SCHOOL_STUDENTS_BATCH_MAX } from './school.policy.js';
import { normalizeYearName, YEAR_NAME_MAX } from './school-years.policy.js';

/** Every member of a section at most once; the same bound as placing students. */
const PROMOTE_MAX = 1000;

// ---------------------------------------------------------------------------
// Requests
// ---------------------------------------------------------------------------

export class CloseSchoolYearDto {
  @ApiProperty({ description: `The year's name as the office types it («2026/2027»): 1..${YEAR_NAME_MAX} characters, unique in the section` })
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? normalizeYearName(value) : value))
  @IsString()
  @Length(1, YEAR_NAME_MAX)
  name: string;

  @ApiProperty({
    type: [String],
    format: 'uuid',
    description: 'The current students to promote (the preview preselects those who passed every subject); the others repeat the year. In the last grade they are marked «completed».',
  })
  @IsArray()
  @ArrayMaxSize(PROMOTE_MAX)
  @IsUUID('all', { each: true })
  promote: string[];
}

export class PromoteSectionStudentsDto {
  @ApiProperty({ type: [String], format: 'uuid', description: `Current (active) students of the section, 1..${SCHOOL_STUDENTS_BATCH_MAX}` })
  @IsArray()
  @ArrayMaxSize(SCHOOL_STUDENTS_BATCH_MAX)
  @IsUUID('all', { each: true })
  studentIds: string[];
}

export class ListWaitingQueryDto {
  @ApiPropertyOptional({ format: 'uuid', description: 'Only this section' })
  @ValidateIf((dto: ListWaitingQueryDto) => dto.sectionId !== undefined)
  @IsUUID()
  sectionId?: string;
}

// ---------------------------------------------------------------------------
// Responses
// ---------------------------------------------------------------------------

export class YearSubjectNameDto {
  @ApiProperty()
  code: string;

  @ApiProperty({ type: () => LocalizedTextDto })
  name: LocalizedText;
}

export class YearRecordSubjectDto {
  @ApiProperty({ format: 'uuid' })
  sectionSubjectId: string;

  @ApiProperty({ type: () => YearSubjectNameDto, description: 'As it was at closing' })
  subject: YearSubjectNameDto;

  @ApiProperty({ type: Number, nullable: true, description: 'The final grade’s percent; null when none was fixed' })
  percent: number | null;

  @ApiProperty({ type: () => LocalizedTextDto, nullable: true })
  label: LocalizedText | null;

  @ApiProperty({ type: String, nullable: true })
  letter: string | null;

  @ApiProperty({ type: Boolean, nullable: true })
  isPass: boolean | null;
}

export class FeePlanRefDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ type: () => LocalizedTextDto })
  name: LocalizedText;

  @ApiProperty({ description: 'Its lines summed, two decimals' })
  total: string;

  @ApiProperty({ description: 'The academy currency' })
  currency: string;

  @ApiProperty()
  isActive: boolean;
}

export class YearPreviewSubjectDto {
  @ApiProperty({ format: 'uuid', description: 'The subject of the section' })
  id: string;

  @ApiProperty({ type: () => SchoolSubjectRefDto })
  subject: SchoolSubjectRefDto;

  @ApiProperty({ description: 'Taught now; only these decide a promotion' })
  taught: boolean;

  @ApiProperty({ type: 'integer', description: 'Current students with a final grade in it' })
  finalized: number;
}

export class YearPreviewStudentDto {
  @ApiProperty({ type: () => EnrollmentStudentDto })
  student: EnrollmentStudentDto;

  @ApiProperty({ description: 'Every taught subject has a passing final grade — preselected for promotion' })
  passed: boolean;

  @ApiProperty({ type: Number, nullable: true })
  average: number | null;

  @ApiProperty({ type: [YearRecordSubjectDto] })
  subjects: YearRecordSubjectDto[];

  @ApiProperty({ type: [YearRecordSubjectDto], description: 'The taught subjects without a passing final grade' })
  failing: YearRecordSubjectDto[];
}

export class YearPreviewDto {
  @ApiProperty({ type: () => SchoolSectionRefDto })
  section: SchoolSectionRefDto;

  @ApiProperty({ type: () => SchoolGradeRefDto, nullable: true, description: 'The next active grade by order; null = the last grade' })
  nextGrade: SchoolGradeRefDto | null;

  @ApiProperty({ type: () => SchoolSectionRefDto, nullable: true, description: 'The active section of the next grade with this section’s name' })
  nextSection: SchoolSectionRefDto | null;

  @ApiProperty({ type: () => FeePlanRefDto, nullable: true, description: 'The fee plan a promotion into the next grade invoices' })
  feePlan: FeePlanRefDto | null;

  @ApiProperty({
    type: String,
    nullable: true,
    enum: ['section_without_subjects', 'next_section_missing'],
    description: 'Why the year cannot close now; null = it can',
  })
  blocker: 'section_without_subjects' | 'next_section_missing' | null;

  @ApiProperty({ description: 'A name to offer («2026/2027» from today in the academy zone)' })
  suggestedName: string;

  @ApiProperty({ type: [String], description: 'The names of the years already closed in the section' })
  closedYears: string[];

  @ApiProperty({ type: [YearPreviewSubjectDto] })
  subjects: YearPreviewSubjectDto[];

  @ApiProperty({ type: [YearPreviewStudentDto], description: 'The current students by name' })
  students: YearPreviewStudentDto[];
}

export class YearCloseResultDto {
  @ApiProperty({ format: 'uuid' })
  closingId: string;

  @ApiProperty({ type: 'integer' })
  promoted: number;

  @ApiProperty({ type: 'integer' })
  repeated: number;

  @ApiProperty({ type: 'integer' })
  completed: number;

  @ApiProperty({ type: 'integer', description: 'Invoices issued for the promotions' })
  invoices: number;

  @ApiProperty({ type: 'integer', description: 'Classes started for the new year' })
  classes: number;
}

export class PromoteResultDto {
  @ApiProperty({ type: 'integer' })
  promoted: number;

  @ApiProperty({ type: 'integer' })
  invoices: number;

  @ApiProperty({ type: () => SchoolSectionRefDto })
  toSection: SchoolSectionRefDto;
}

export class WaitingInvoiceDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ type: String, nullable: true })
  number: string | null;

  @ApiProperty({ enum: ['draft', 'issued', 'cancelled'] })
  status: string;

  @ApiProperty({ enum: ['unpaid', 'partial', 'paid', 'not_required'], description: '`not_required` for a cancelled invoice (activation is free)' })
  paymentState: string;

  @ApiProperty()
  total: string;

  @ApiProperty()
  paid: string;

  @ApiProperty()
  balance: string;

  @ApiProperty()
  currency: string;
}

export class WaitingMemberDto {
  @ApiProperty({ format: 'uuid', description: 'The waiting membership (API-382 activates it)' })
  membershipId: string;

  @ApiProperty({ type: () => EnrollmentStudentDto })
  student: EnrollmentStudentDto;

  @ApiProperty({ type: () => SchoolSectionRefDto })
  section: SchoolSectionRefDto;

  @ApiProperty({ description: 'ISO 8601 — when the promotion opened it' })
  since: string;

  @ApiProperty({ type: () => WaitingInvoiceDto, nullable: true, description: 'null = free: activation needs no payment' })
  invoice: WaitingInvoiceDto | null;

  @ApiProperty({ description: 'API-382 would accept it now' })
  activatable: boolean;
}

export class WaitingListDto {
  @ApiProperty({ type: [WaitingMemberDto] })
  items: WaitingMemberDto[];
}

export class TranscriptYearDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ description: 'The year’s name («2026/2027»)' })
  name: string;

  @ApiProperty({ description: 'ISO 8601' })
  closedAt: string;

  @ApiProperty({ type: () => LocalizedTextDto })
  gradeName: LocalizedText;

  @ApiProperty({ type: () => LocalizedTextDto })
  sectionName: LocalizedText;

  @ApiProperty({ enum: ['promoted', 'repeated', 'completed'] })
  result: 'promoted' | 'repeated' | 'completed';

  @ApiProperty({ type: Number, nullable: true })
  average: number | null;

  @ApiProperty({ type: [YearRecordSubjectDto] })
  subjects: YearRecordSubjectDto[];
}

export class TranscriptCurrentDto {
  @ApiProperty({ type: () => SchoolSectionRefDto })
  section: SchoolSectionRefDto;

  @ApiProperty({ enum: ['active', 'waiting'] })
  status: 'active' | 'waiting';

  @ApiProperty({ type: Number, nullable: true })
  average: number | null;

  @ApiProperty({ type: [YearRecordSubjectDto], description: 'The final grades fixed so far this year (empty while waiting)' })
  subjects: YearRecordSubjectDto[];
}

export class TranscriptStudentDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty()
  fullName: string;

  @ApiProperty({ type: String, nullable: true })
  displayName: string | null;
}

export class TranscriptDto {
  @ApiProperty({ type: () => TranscriptStudentDto })
  student: TranscriptStudentDto;

  @ApiProperty({ type: () => TranscriptCurrentDto, nullable: true, description: 'The year in progress («جارٍ»); null outside any section' })
  current: TranscriptCurrentDto | null;

  @ApiProperty({ type: [TranscriptYearDto], description: 'The closed years, newest first' })
  years: TranscriptYearDto[];
}
