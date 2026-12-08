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
  IsUUID,
  Length,
  Max,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import type { LocalizedText } from '../authorization/localized-text.js';
import { rawBoolean } from '../courses/courses.validation.js';
import { EnrollmentStudentDto } from '../enrollments/enrollments.dto.js';
import { ClassStatus } from '../generated/prisma/client.js';
import { LocalizedTextDto } from '../roles/roles.dto.js';
import { SCHOOL_SECTION_SUBJECTS_MAX, SCHOOL_STUDENTS_BATCH_MAX } from './school.policy.js';

const CLASS_STATUSES = Object.values(ClassStatus) as ClassStatus[];

export const SCHOOL_STUDENTS_PAGE_DEFAULT = 50;
export const SCHOOL_STUDENTS_PAGE_MAX = 100;

export const MOVE_DIRECTIONS = ['up', 'down'] as const;
export type MoveDirection = (typeof MOVE_DIRECTIONS)[number];

export const STUDENT_PLACEMENTS = ['placed', 'unplaced'] as const;
export type StudentPlacement = (typeof STUDENT_PLACEMENTS)[number];

/** A text query parameter, trimmed; empty = absent. */
function trimmedQuery({ value }: { value: unknown }): unknown {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed === '' ? undefined : trimmed;
}

// ---------------------------------------------------------------------------
// Requests
// ---------------------------------------------------------------------------

export class CreateSchoolGradeDto {
  @ApiProperty({ type: LocalizedTextDto, description: 'Localized name `{ ar, en?, tr? }` («الصف الأول»); the Arabic name is unique among the grades' })
  @IsDefined()
  @IsObject({ message: 'name must be an object { ar, en?, tr? }' })
  @ValidateNested()
  @Type(() => LocalizedTextDto)
  name: LocalizedTextDto;

  @ApiPropertyOptional({ type: LocalizedTextDto, description: 'Optional localized description' })
  @ValidateIf((dto: CreateSchoolGradeDto) => dto.description !== undefined)
  @IsObject({ message: 'description must be an object { ar, en?, tr? }' })
  @ValidateNested()
  @Type(() => LocalizedTextDto)
  description?: LocalizedTextDto;

  @ApiPropertyOptional({ default: true })
  @ValidateIf((dto: CreateSchoolGradeDto) => dto.isActive !== undefined)
  @Transform(rawBoolean)
  @IsBoolean()
  isActive?: boolean;
}

/** PATCH semantics: an absent field is left alone, `description: null` clears it; the name is replaced as a whole. */
export class UpdateSchoolGradeDto {
  @ApiPropertyOptional({ type: LocalizedTextDto })
  @ValidateIf((dto: UpdateSchoolGradeDto) => dto.name !== undefined)
  @IsObject({ message: 'name must be an object { ar, en?, tr? }' })
  @ValidateNested()
  @Type(() => LocalizedTextDto)
  name?: LocalizedTextDto;

  @ApiPropertyOptional({ type: LocalizedTextDto, nullable: true, description: 'null clears it' })
  @ValidateIf((dto: UpdateSchoolGradeDto) => dto.description !== undefined && dto.description !== null)
  @IsObject({ message: 'description must be an object { ar, en?, tr? } or null' })
  @ValidateNested()
  @Type(() => LocalizedTextDto)
  description?: LocalizedTextDto | null;

  @ApiPropertyOptional({ description: 'false stops every subject of the grade from being taught (records kept); true teaches the active ones again' })
  @ValidateIf((dto: UpdateSchoolGradeDto) => dto.isActive !== undefined)
  @Transform(rawBoolean)
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional({
    type: String,
    format: 'uuid',
    nullable: true,
    description: 'TSK-097 (D-R221): the active fee plan a promotion into this grade invoices; null = free. Needs `fee_plans.manage` too.',
  })
  @ValidateIf((dto: UpdateSchoolGradeDto) => dto.feePlanId !== undefined && dto.feePlanId !== null)
  @IsUUID()
  feePlanId?: string | null;
}

export class MoveSchoolGradeDto {
  @ApiProperty({ enum: MOVE_DIRECTIONS, description: 'Swaps the grade with its neighbour; nothing at the end of the list' })
  @IsIn(MOVE_DIRECTIONS)
  direction: MoveDirection;
}

export class AddSubjectDto {
  @ApiProperty({ format: 'uuid', description: 'A subject of the subjects list (GET /api/subjects)' })
  @IsUUID()
  subjectId: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'The teacher of the subject (holds the `teacher` role); may be set later. Also needs `classes.teachers.assign`' })
  @ValidateIf((dto: AddSubjectDto) => dto.teacherUserId !== undefined)
  @IsUUID()
  teacherUserId?: string;
}

export class CreateSchoolSectionDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  gradeId: string;

  @ApiProperty({ type: LocalizedTextDto, description: '«الشعبة أ»; the Arabic name is unique inside the grade' })
  @IsDefined()
  @IsObject({ message: 'name must be an object { ar, en?, tr? }' })
  @ValidateNested()
  @Type(() => LocalizedTextDto)
  name: LocalizedTextDto;

  @ApiPropertyOptional({ type: [String], format: 'uuid', maxItems: SCHOOL_SECTION_SUBJECTS_MAX, description: 'Subjects the section starts with (each with its own content and exams)' })
  @ValidateIf((dto: CreateSchoolSectionDto) => dto.subjectIds !== undefined)
  @IsArray()
  @ArrayMaxSize(SCHOOL_SECTION_SUBJECTS_MAX)
  @IsUUID('all', { each: true })
  subjectIds?: string[];
}

export class UpdateSchoolSectionDto {
  @ApiPropertyOptional({ type: LocalizedTextDto })
  @ValidateIf((dto: UpdateSchoolSectionDto) => dto.name !== undefined)
  @IsObject({ message: 'name must be an object { ar, en?, tr? }' })
  @ValidateNested()
  @Type(() => LocalizedTextDto)
  name?: LocalizedTextDto;

  @ApiPropertyOptional({ description: 'false stops every subject of the section from being taught (records kept); true teaches the active ones again' })
  @ValidateIf((dto: UpdateSchoolSectionDto) => dto.isActive !== undefined)
  @Transform(rawBoolean)
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateSectionSubjectDto {
  @ApiProperty({ description: 'false stops teaching the subject in this section and keeps every record; true brings it back' })
  @IsDefined()
  @Transform(rawBoolean)
  @IsBoolean()
  isActive: boolean;
}

export class SetSectionSubjectTeacherDto {
  @ApiProperty({ type: String, format: 'uuid', nullable: true, description: 'The new teacher; null leaves the subject without a teacher' })
  @ValidateIf((dto: SetSectionSubjectTeacherDto) => dto.teacherUserId !== null)
  @IsDefined()
  @IsUUID()
  teacherUserId: string | null;
}

export class PlaceSectionStudentsDto {
  @ApiProperty({ type: [String], format: 'uuid', minItems: 1, maxItems: SCHOOL_STUDENTS_BATCH_MAX })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(SCHOOL_STUDENTS_BATCH_MAX)
  @IsUUID('all', { each: true })
  studentIds: string[];
}

export class TransferSectionStudentsDto extends PlaceSectionStudentsDto {
  @ApiProperty({ format: 'uuid', description: 'The section the students move to (of any grade)' })
  @IsUUID()
  toSectionId: string;
}

export class ListSchoolStudentsQueryDto {
  @ApiPropertyOptional({ minLength: 1, maxLength: 100, description: 'Name or display name — and the e-mail with `users.read_contact` (`%`/`_` literal)' })
  @IsOptional()
  @Transform(trimmedQuery)
  @IsString()
  @Length(1, 100)
  q?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  gradeId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  sectionId?: string;

  @ApiPropertyOptional({ enum: STUDENT_PLACEMENTS, description: '`unplaced` = in no section now' })
  @IsOptional()
  @IsIn(STUDENT_PLACEMENTS)
  placement?: StudentPlacement;

  @ApiPropertyOptional({ minimum: 1, maximum: SCHOOL_STUDENTS_PAGE_MAX, default: SCHOOL_STUDENTS_PAGE_DEFAULT })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(SCHOOL_STUDENTS_PAGE_MAX)
  limit?: number;

  @ApiPropertyOptional({ description: '`nextCursor` of the previous page' })
  @IsOptional()
  @IsString()
  @Length(1, 512)
  cursor?: string;
}

// ---------------------------------------------------------------------------
// Responses
// ---------------------------------------------------------------------------

/** One setup step that is not finished everywhere: how many units still lack it and the first of them, in school order. */
export class SchoolSetupGapDto {
  @ApiProperty({ type: 'integer' })
  count: number;

  @ApiProperty({ type: () => SchoolSectionRefDto, nullable: true, description: 'The first section (grade order, then name) that still lacks it' })
  first: SchoolSectionRefDto | null;
}

export class SchoolSetupGradeGapDto {
  @ApiProperty({ type: 'integer' })
  count: number;

  @ApiProperty({ type: () => SchoolGradeRefDto, nullable: true, description: 'The first active grade (school order) without an active section' })
  first: SchoolGradeRefDto | null;
}

/**
 * UX-07 (D-R216). Counted over the ACTIVE structure only (an active section of an active grade, an active subject
 * link): a grade without sections, a section without subjects, a subject link without a teacher, a section without
 * students. Read only, and computed on every read.
 */
export class SchoolSetupDto {
  @ApiProperty({ type: () => SchoolSetupGradeGapDto })
  gradesWithoutSections: SchoolSetupGradeGapDto;

  @ApiProperty({ type: () => SchoolSetupGapDto })
  sectionsWithoutSubjects: SchoolSetupGapDto;

  @ApiProperty({ type: () => SchoolSetupGapDto, description: 'count = subject links without a teacher; first = the section of the first of them' })
  subjectsWithoutTeacher: SchoolSetupGapDto;

  @ApiProperty({ type: () => SchoolSetupGapDto })
  sectionsWithoutStudents: SchoolSetupGapDto;

  @ApiProperty({ type: 'integer', description: 'Active subject links of active sections' })
  sectionSubjects: number;
}

export class SchoolOverviewDto {
  @ApiProperty({ type: 'integer' })
  grades: number;

  @ApiProperty({ type: 'integer' })
  activeGrades: number;

  @ApiProperty({ type: 'integer' })
  sections: number;

  @ApiProperty({ type: 'integer' })
  activeSections: number;

  @ApiProperty({ type: 'integer', description: 'Students who are in a section now' })
  students: number;

  @ApiProperty({ type: 'integer', description: 'Teachers of a subject that is taught now, each once' })
  teachers: number;

  @ApiProperty({ type: 'integer', description: 'Active subjects of the subjects list' })
  subjects: number;

  @ApiProperty({ type: () => SchoolSetupDto, description: 'UX-07 (D-R216): what the «أنشئ مدرستك» wizard still has to do' })
  setup: SchoolSetupDto;
}

export class SchoolGradeRefDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ type: () => LocalizedTextDto })
  name: LocalizedText;

  @ApiProperty()
  isActive: boolean;
}

export class SchoolSectionRefDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ type: () => LocalizedTextDto })
  name: LocalizedText;

  @ApiProperty()
  isActive: boolean;

  @ApiProperty({ type: () => SchoolGradeRefDto })
  grade: SchoolGradeRefDto;
}

export class SchoolSubjectRefDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty()
  code: string;

  @ApiProperty({ type: () => LocalizedTextDto })
  name: LocalizedText;

  @ApiProperty({ type: () => LocalizedTextDto, nullable: true })
  description: LocalizedText | null;
}

export class SchoolGradeCountsDto {
  @ApiProperty({ type: 'integer' })
  sections: number;

  @ApiProperty({ type: 'integer', description: 'Students who are in one of its sections now' })
  students: number;

  @ApiProperty({ type: 'integer', description: 'Distinct subjects active in its sections' })
  subjects: number;
}

export class SchoolGradeDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ type: () => LocalizedTextDto })
  name: LocalizedText;

  @ApiProperty({ type: () => LocalizedTextDto, nullable: true })
  description: LocalizedText | null;

  @ApiProperty({ type: 'integer' })
  sortOrder: number;

  @ApiProperty()
  isActive: boolean;

  @ApiProperty({ type: String, format: 'uuid', nullable: true, description: 'TSK-097: the fee plan a promotion into this grade invoices; null = free' })
  feePlanId: string | null;

  @ApiProperty({ type: () => SchoolGradeCountsDto })
  counts: SchoolGradeCountsDto;

  @ApiProperty({ description: 'ISO 8601' })
  createdAt: string;

  @ApiProperty({ description: 'ISO 8601' })
  updatedAt: string;
}

export class SchoolGradeListDto {
  @ApiProperty({ type: [SchoolGradeDto] })
  items: SchoolGradeDto[];
}

export class SchoolSectionCountsDto {
  @ApiProperty({ type: 'integer', description: 'Students who are in the section now' })
  students: number;

  @ApiProperty({ type: 'integer', description: 'Active subjects' })
  subjects: number;

  @ApiProperty({ type: 'integer', description: 'Teachers of its active subjects, each once' })
  teachers: number;
}

export class SchoolSectionDto extends SchoolSectionRefDto {
  @ApiProperty({ type: () => SchoolSectionCountsDto })
  counts: SchoolSectionCountsDto;

  @ApiProperty({ description: 'ISO 8601' })
  createdAt: string;

  @ApiProperty({ description: 'ISO 8601' })
  updatedAt: string;
}

export class SchoolGradeDetailDto extends SchoolGradeDto {
  @ApiProperty({ type: [SchoolSectionDto], description: 'By name' })
  sections: SchoolSectionDto[];

  @ApiProperty({ type: [SchoolSubjectRefDto], description: 'The distinct subjects active in its sections, in the order of the subjects list' })
  subjects: SchoolSubjectRefDto[];
}

export class SectionSubjectTeacherDto {
  @ApiProperty({ format: 'uuid' })
  userId: string;

  @ApiProperty()
  fullName: string;

  @ApiProperty({ type: String, nullable: true })
  displayName: string | null;
}

export class SectionSubjectStatsDto {
  @ApiProperty({ type: 'integer', description: 'Active students of its class' })
  students: number;

  @ApiProperty({ type: 'integer', description: 'Curriculum lessons, published or not' })
  lessons: number;

  @ApiProperty({ type: 'integer', description: 'Curriculum lessons the students see' })
  lessonsPublished: number;

  @ApiProperty({ type: 'integer', description: 'Exams in any state' })
  exams: number;
}

export class SectionSubjectDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ type: () => SchoolSubjectRefDto })
  subject: SchoolSubjectRefDto;

  @ApiProperty({ type: () => SchoolSectionRefDto })
  section: SchoolSectionRefDto;

  @ApiProperty()
  isActive: boolean;

  @ApiProperty({ description: 'It, its section and its grade are all active' })
  isTaught: boolean;

  @ApiProperty({ type: () => SectionSubjectTeacherDto, nullable: true, description: 'The lead teacher of its class' })
  teacher: SectionSubjectTeacherDto | null;

  @ApiProperty({ format: 'uuid', description: 'The hidden course that holds its curriculum (API-226..228)' })
  courseId: string;

  @ApiProperty({ format: 'uuid', description: 'The hidden class of its students, sessions, exams and grades' })
  classId: string;

  @ApiProperty({ enum: CLASS_STATUSES })
  classStatus: ClassStatus;

  @ApiProperty({ type: () => SectionSubjectStatsDto })
  stats: SectionSubjectStatsDto;

  @ApiProperty({ description: 'ISO 8601' })
  createdAt: string;
}

export class SectionMemberDto {
  @ApiProperty({ description: 'ISO 8601' })
  joinedAt: string;

  @ApiProperty({ type: () => EnrollmentStudentDto })
  student: EnrollmentStudentDto;
}

export class SchoolSectionDetailDto extends SchoolSectionDto {
  @ApiProperty({ type: [SectionSubjectDto], description: 'Every subject of the section, the active ones first, in the order of the subjects list' })
  subjects: SectionSubjectDto[];

  @ApiProperty({ type: [SectionMemberDto], description: 'The current students by name (D-R07 projection)' })
  students: SectionMemberDto[];
}

export class AddSubjectToGradeResultDto {
  @ApiProperty({ type: () => SchoolGradeDetailDto })
  grade: SchoolGradeDetailDto;

  @ApiProperty({ type: 'integer', description: 'Sections that received the subject' })
  added: number;

  @ApiProperty({ type: 'integer', description: 'Active sections that already had it (active or not) and were left alone' })
  skipped: number;
}

export class TransferResultDto {
  @ApiProperty({ type: () => SchoolSectionDetailDto })
  from: SchoolSectionDetailDto;

  @ApiProperty({ type: () => SchoolSectionDetailDto })
  to: SchoolSectionDetailDto;
}

export class SchoolStudentDto {
  @ApiProperty({ type: () => EnrollmentStudentDto })
  student: EnrollmentStudentDto;

  @ApiProperty({ type: () => SchoolSectionRefDto, nullable: true, description: 'The current section; null outside any' })
  section: SchoolSectionRefDto | null;

  @ApiProperty({ type: String, nullable: true, description: 'ISO 8601' })
  joinedAt: string | null;

  @ApiProperty({ description: 'TSK-097: the membership waits for activation after a promotion' })
  waiting: boolean;
}

export class SchoolStudentListDto {
  @ApiProperty({ type: [SchoolStudentDto] })
  items: SchoolStudentDto[];

  @ApiProperty({ type: String, nullable: true })
  nextCursor: string | null;
}

// --- The results of a section -----------------------------------------------

export class SectionFinalGradeDto {
  @ApiProperty({ type: Number })
  percent: number;

  @ApiProperty({ type: () => LocalizedTextDto })
  label: LocalizedText;

  @ApiProperty({ type: String, nullable: true })
  letter: string | null;

  @ApiProperty()
  isPass: boolean;
}

export class SectionResultCellDto {
  @ApiProperty({ format: 'uuid' })
  sectionSubjectId: string;

  @ApiProperty({ type: 'integer', description: 'Exams that count for the student: scored or absent (0); an excused one is left out' })
  exams: number;

  @ApiProperty({ type: Number, description: 'The marks obtained in them' })
  score: number;

  @ApiProperty({ type: Number, description: 'Their maximum marks' })
  maxScore: number;

  @ApiProperty({ type: Number, nullable: true, description: 'score ÷ maxScore × 100, two decimals; null without a counted exam' })
  percent: number | null;

  @ApiProperty({ type: () => SectionFinalGradeDto, nullable: true, description: 'The final grade the teacher fixed (MOD-09), else null' })
  final: SectionFinalGradeDto | null;
}

export class SectionResultRowDto {
  @ApiProperty({ type: () => EnrollmentStudentDto })
  student: EnrollmentStudentDto;

  @ApiProperty({ description: 'false for a student who left the section and keeps results in it' })
  isMember: boolean;

  @ApiProperty({ type: [SectionResultCellDto], description: 'One per subject of `subjects`, in that order' })
  results: SectionResultCellDto[];
}

export class SectionResultSubjectDto {
  @ApiProperty({ format: 'uuid', description: 'The subject of the section (`sectionSubjectId`)' })
  id: string;

  @ApiProperty({ type: () => SchoolSubjectRefDto })
  subject: SchoolSubjectRefDto;

  @ApiProperty()
  isActive: boolean;
}

export class SectionResultsDto {
  @ApiProperty({ type: [SectionResultSubjectDto] })
  subjects: SectionResultSubjectDto[];

  @ApiProperty({ type: [SectionResultRowDto], description: 'The current students by name, then those who left and keep results here' })
  students: SectionResultRowDto[];
}

// --- «مدرستي» and «موادي الدراسية» -------------------------------------------

/** TSK-097 (D-R225): what a waiting student owes before the office activates them. */
export class MySchoolPaymentDto {
  @ApiProperty({ type: String, nullable: true })
  number: string | null;

  @ApiProperty({ enum: ['unpaid', 'partial', 'paid', 'not_required'] })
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

export class MySchoolSectionDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ type: () => LocalizedTextDto })
  name: LocalizedText;

  @ApiProperty({ type: () => LocalizedTextDto, description: 'The name of its grade' })
  gradeName: LocalizedText;

  @ApiProperty({ description: 'The section and its grade are active; otherwise no subject is listed' })
  isActive: boolean;

  @ApiProperty({ description: 'ISO 8601' })
  joinedAt: string;

  @ApiProperty({ enum: ['active', 'waiting'], description: 'TSK-097: `waiting` after a promotion until the office activates the student — no subject is listed' })
  status: 'active' | 'waiting';

  @ApiProperty({ type: () => MySchoolPaymentDto, nullable: true, description: 'TSK-097: the promotion invoice of a waiting student; null when free or active' })
  payment: MySchoolPaymentDto | null;
}

export class MySchoolTeacherDto {
  @ApiProperty()
  fullName: string;

  @ApiProperty({ type: String, nullable: true })
  displayName: string | null;
}

export class MySchoolProgressDto {
  @ApiProperty({ type: 'integer', nullable: true, description: 'Required published lessons done ÷ required published, floored; null without one (MOD-20)' })
  percent: number | null;

  @ApiProperty({ type: 'integer' })
  completed: number;

  @ApiProperty({ type: 'integer' })
  required: number;
}

export class MySchoolSubjectDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ type: () => SchoolSubjectRefDto })
  subject: SchoolSubjectRefDto;

  @ApiProperty({ type: () => MySchoolTeacherDto, nullable: true, description: 'By name only' })
  teacher: MySchoolTeacherDto | null;

  @ApiProperty({ format: 'uuid', description: 'Opens its lessons (API-230 — the caller’s own enrollment)' })
  courseId: string;

  @ApiProperty({ format: 'uuid', description: 'Narrows «my exams» and «my grades» (`classId`)' })
  classId: string;

  @ApiProperty({ type: 'integer' })
  lessonsPublished: number;

  @ApiProperty({ type: 'integer', description: 'Scheduled and published exams — what «my exams» lists' })
  exams: number;

  @ApiProperty({ type: () => MySchoolProgressDto })
  progress: MySchoolProgressDto;
}

export class MySchoolStudentDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty()
  fullName: string;

  @ApiProperty({ type: String, nullable: true })
  displayName: string | null;

  @ApiProperty({ enum: ['self', 'child'], description: '`self` = the caller; `child` = a linked student of a caller who holds the `guardian` role' })
  relation: 'self' | 'child';
}

export class MySchoolQueryDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Whose school to read: the caller or one of `students`. Absent = the caller when in a section, else the first child. Anyone else matches nothing (`student: null`).',
  })
  @ValidateIf((dto: MySchoolQueryDto) => dto.studentId !== undefined)
  @IsUUID()
  studentId?: string;
}

export class MySchoolDto {
  @ApiProperty({
    type: [MySchoolStudentDto],
    description: 'Whose school the caller may read: themselves while in a section, and — while they hold the `guardian` role — each linked, not soft-deleted child in a section; self first, then by name',
  })
  students: MySchoolStudentDto[];

  @ApiProperty({ type: () => MySchoolStudentDto, nullable: true, description: 'The student this answer is about; null when there is none' })
  student: MySchoolStudentDto | null;

  @ApiProperty({ type: () => MySchoolSectionDto, nullable: true, description: 'That student’s current section; null outside any' })
  section: MySchoolSectionDto | null;

  @ApiProperty({ type: [MySchoolSubjectDto] })
  subjects: MySchoolSubjectDto[];
}

export class TeachingSubjectListDto {
  @ApiProperty({ type: [SectionSubjectDto], description: 'The subjects taught now whose class the caller teaches, by grade, section and subject' })
  items: SectionSubjectDto[];
}
