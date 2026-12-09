import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsDefined, IsIn, IsInt, IsOptional, IsString, IsUUID, Length, Max, Min } from 'class-validator';
import type { LocalizedText } from '../authorization/localized-text.js';
import { LocalizedTextDto } from '../roles/roles.dto.js';
import { trimParam } from '../users/users.validation.js';
import { EnrollmentStudentDto } from '../enrollments/enrollments.dto.js';
import { CertificateStatus, ClassStatus, EnrollmentStatus } from '../generated/prisma/client.js';
import { INELIGIBLE_REASONS } from './certificates.policy.js';
import type { IneligibleReason } from './certificates.policy.js';

/** API-130 page size. */
export const CERTIFICATES_PAGE_DEFAULT = 50;
export const CERTIFICATES_PAGE_MAX = 100;
/** A revocation reason (D-R55): 1..500 characters after trimming. */
export const REVOKE_REASON_MAX_LENGTH = 500;
const CERTIFICATE_STATUSES: CertificateStatus[] = ['issued', 'revoked'];

/** API-130 query: ANDed filters, newest first (UUIDv7 id order), keyset pages. */
export class ListCertificatesQueryDto {
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('all')
  classId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('all')
  courseId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('all')
  studentId?: string;

  @ApiPropertyOptional({ enum: CERTIFICATE_STATUSES })
  @IsOptional()
  @IsIn(CERTIFICATE_STATUSES)
  status?: CertificateStatus;

  @ApiPropertyOptional({ maxLength: 32, description: 'Part of the serial, literal and case-insensitive' })
  @IsOptional()
  @Transform(trimParam)
  @IsString()
  @Length(1, 32)
  q?: string;

  @ApiPropertyOptional({ default: CERTIFICATES_PAGE_DEFAULT, minimum: 1, maximum: CERTIFICATES_PAGE_MAX })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(CERTIFICATES_PAGE_MAX)
  limit?: number;

  @ApiPropertyOptional({ maxLength: 512, description: 'Opaque `nextCursor` of the previous page; send it with the same filters' })
  @IsOptional()
  @IsString()
  @Length(1, 512)
  cursor?: string;
}

/** API-133 body. */
export class RevokeCertificateDto {
  @ApiProperty({ minLength: 1, maxLength: REVOKE_REASON_MAX_LENGTH, description: 'Why the certificate is revoked; trimmed, required (D-R55)' })
  @IsDefined()
  @Transform(trimParam)
  @IsString()
  @Length(1, REVOKE_REASON_MAX_LENGTH)
  reason: string;
}

/** At most this many enrollments in one issuing request. */
export const ISSUE_MAX_ENROLLMENTS = 500;

/** API-132 body: every eligible enrollment of the class, or the named ones. */
export class IssueCertificatesDto {
  @ApiPropertyOptional({ type: [String], format: 'uuid', minItems: 1, maxItems: ISSUE_MAX_ENROLLMENTS, description: 'Only these enrollments of the class; absent = every eligible enrollment' })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(ISSUE_MAX_ENROLLMENTS)
  @IsUUID('all', { each: true })
  enrollmentIds?: string[];
}

export class CertificateRefDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ example: 'ENG-A1-2026-1' })
  code: string;

  @ApiProperty({ type: () => LocalizedTextDto, description: 'Localized name' })
  name: LocalizedText;
}

export class CertificateStudentDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty()
  fullName: string;

  @ApiProperty({ type: String, nullable: true })
  fullNameLatin: string | null;

  @ApiProperty({ type: String, nullable: true })
  displayName: string | null;
}

export class CertificateActorDto {
  @ApiProperty()
  fullName: string;
}

export class CertificateGradeDto {
  @ApiProperty({ example: 86.4 })
  percent: number;

  @ApiProperty({ type: () => LocalizedTextDto, description: 'The grade scheme band at issuance' })
  label: LocalizedText;

  @ApiProperty({ type: String, nullable: true, example: 'B' })
  letter: string | null;
}

/** `{ code, name }` of the course or the class in a snapshot (OpenAPI only — KI-051). */
export class CertificateSnapshotRefDto {
  @ApiProperty()
  code: string;

  @ApiProperty({ type: () => LocalizedTextDto, description: 'Localized name' })
  name: LocalizedText;
}

/** `{ name }` of the academy in a snapshot (OpenAPI only — KI-051). */
export class CertificateAcademySnapshotDto {
  @ApiProperty({ type: () => LocalizedTextDto, description: 'The academy name at issuance' })
  name: LocalizedText;
}

/** The student a public verification names (OpenAPI only — KI-051). */
export class CertificateVerificationStudentDto {
  @ApiProperty()
  fullName: string;

  @ApiProperty({ type: String, nullable: true })
  fullNameLatin: string | null;
}

/** TSK-098: one course of a diploma certificate's snapshot. */
export class CertificateSnapshotCourseDto {
  @ApiProperty()
  code: string;

  @ApiProperty({ type: () => LocalizedTextDto })
  name: LocalizedText;

  @ApiProperty({ type: Number, nullable: true, example: 86.4 })
  percent: number | null;

  @ApiProperty({ type: () => LocalizedTextDto, nullable: true })
  label: LocalizedText | null;

  @ApiProperty({ type: String, nullable: true })
  letter: string | null;

  @ApiProperty({ description: 'True when the course was passed before the diploma (D-R232)' })
  priorCredit: boolean;
}

/** What is printed (D-R50): fixed at issuance, never changed by later edits. */
export class CertificateSnapshotDto {
  @ApiProperty({ type: CertificateStudentDto, description: 'Without the id' })
  student: Omit<CertificateStudentDto, 'id'>;

  @ApiProperty({ type: () => CertificateSnapshotRefDto, nullable: true, description: '{ code, name } — null on a diploma certificate' })
  course: { code: string; name: LocalizedText } | null;

  @ApiProperty({ type: () => CertificateSnapshotRefDto, nullable: true, description: '{ code, name } — null on a diploma certificate' })
  class: { code: string; name: LocalizedText } | null;

  @ApiProperty({ type: () => CertificateSnapshotRefDto, required: false, nullable: true, description: 'TSK-098: { code, name } of the diploma — on a diploma certificate only' })
  diploma?: { code: string; name: LocalizedText } | null;

  @ApiProperty({ type: () => CertificateSnapshotCourseDto, isArray: true, required: false, description: 'TSK-098: every course of the diploma with its final grade — on a diploma certificate only' })
  courses?: CertificateSnapshotCourseDto[];

  @ApiProperty({ type: () => CertificateAcademySnapshotDto, description: '{ name } — the academy name at issuance' })
  academy: { name: LocalizedText };

  @ApiProperty({ type: CertificateGradeDto, nullable: true, description: 'Null for an automatic course-completion certificate' })
  grade: CertificateGradeDto | null;

  @ApiProperty({ type: String, nullable: true, description: 'When the enrollment was completed (ISO 8601)' })
  completedAt: string | null;

  @ApiProperty({ description: 'ISO 8601' })
  issuedAt: string;
}

export class CertificateDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ example: 'CERT-2026-00001', description: 'PREFIX-YYYY-NNNNN (D-R53)' })
  serial: string;

  @ApiProperty({ example: 'K7Q2M4XW9PLR5TBC3NHD', description: 'The public verification code (D-R56)' })
  verificationCode: string;

  @ApiProperty({ enum: CertificateStatus })
  status: CertificateStatus;

  @ApiProperty({ enum: ['course', 'diploma'], description: 'TSK-098: a course certificate or a diploma certificate (D-R234)' })
  kind: 'course' | 'diploma';

  @ApiProperty({ type: String, format: 'uuid', nullable: true, description: 'The course enrollment; null on a diploma certificate' })
  enrollmentId: string | null;

  @ApiProperty({ type: String, format: 'uuid', nullable: true, description: 'TSK-098: the diploma enrollment; null on a course certificate' })
  diplomaEnrollmentId: string | null;

  @ApiProperty({ type: CertificateRefDto, nullable: true, description: 'Null on a diploma certificate' })
  class: CertificateRefDto | null;

  @ApiProperty({ type: CertificateRefDto, nullable: true, description: 'Null on a diploma certificate' })
  course: CertificateRefDto | null;

  @ApiProperty({ type: CertificateRefDto, nullable: true, description: 'TSK-098: the diploma; null on a course certificate' })
  diploma: CertificateRefDto | null;

  @ApiProperty({ type: CertificateStudentDto, description: 'Identity only' })
  student: CertificateStudentDto;

  @ApiProperty({ type: CertificateGradeDto, nullable: true, description: 'Null for an automatic course-completion certificate' })
  grade: CertificateGradeDto | null;

  @ApiProperty({ type: CertificateSnapshotDto })
  snapshot: CertificateSnapshotDto;

  @ApiProperty({ description: 'ISO 8601' })
  issuedAt: string;

  @ApiProperty({ type: CertificateActorDto, nullable: true, description: 'By name only' })
  issuedBy: CertificateActorDto | null;

  @ApiProperty({ type: String, nullable: true, description: 'ISO 8601' })
  revokedAt: string | null;

  @ApiProperty({ type: CertificateActorDto, nullable: true, description: 'By name only' })
  revokedBy: CertificateActorDto | null;

  @ApiProperty({ type: String, nullable: true })
  revokeReason: string | null;
}

export class SkippedEnrollmentDto {
  @ApiProperty({ format: 'uuid' })
  enrollmentId: string;

  @ApiProperty({ format: 'uuid' })
  studentId: string;

  @ApiProperty({ enum: INELIGIBLE_REASONS })
  reason: IneligibleReason;
}

export class IssueCertificatesResultDto {
  @ApiProperty({ type: [CertificateDto], description: 'The certificates issued by this request, in enrollment order' })
  issued: CertificateDto[];

  @ApiProperty({ type: [SkippedEnrollmentDto], description: 'The enrollments that got none, with the reason' })
  skipped: SkippedEnrollmentDto[];
}

export class CertificatePreviewFinalDto {
  @ApiProperty({ example: 86.4 })
  percent: number;

  @ApiProperty({ type: () => LocalizedTextDto })
  label: LocalizedText;

  @ApiProperty({ type: String, nullable: true })
  letter: string | null;

  @ApiProperty()
  isPass: boolean;

  @ApiProperty({ description: 'A source changed after the final grade was fixed — finalize again first' })
  stale: boolean;
}

export class CertificatePreviewSummaryDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty()
  serial: string;

  @ApiProperty({ description: 'ISO 8601' })
  issuedAt: string;
}

export class CertificatePreviewItemDto {
  @ApiProperty({ format: 'uuid' })
  enrollmentId: string;

  @ApiProperty({ enum: EnrollmentStatus })
  enrollmentStatus: EnrollmentStatus;

  @ApiProperty({ type: EnrollmentStudentDto, description: 'In the caller’s D-R07 projection' })
  student: EnrollmentStudentDto;

  @ApiProperty({ type: CertificatePreviewFinalDto, nullable: true })
  final: CertificatePreviewFinalDto | null;

  @ApiProperty({ type: CertificatePreviewSummaryDto, nullable: true, description: 'The issued certificate, if any' })
  certificate: CertificatePreviewSummaryDto | null;

  @ApiProperty({ enum: INELIGIBLE_REASONS, nullable: true, description: 'Why no certificate would be issued now; null = eligible' })
  reason: IneligibleReason | null;
}

export class CertificatePreviewClassDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty()
  code: string;

  @ApiProperty({ type: () => LocalizedTextDto })
  name: LocalizedText;

  @ApiProperty({ enum: ClassStatus })
  status: ClassStatus;
}

export class ClassCertificatesDto {
  @ApiProperty({ type: CertificatePreviewClassDto })
  class: CertificatePreviewClassDto;

  @ApiProperty({ description: 'How many certificates an issuing request would create now (0 unless the class is completed)' })
  issuable: number;

  @ApiProperty({ type: [CertificatePreviewItemDto], description: 'Every active or completed enrollment, in enrollment order' })
  items: CertificatePreviewItemDto[];
}

export class CertificateListDto {
  @ApiProperty({ type: [CertificateDto], description: 'Newest first' })
  items: CertificateDto[];

  @ApiProperty({ type: String, nullable: true, description: 'Opaque cursor of the next page, or null on the last one' })
  nextCursor: string | null;
}

/** API-134: what a public verification shows (D-R56) — read from the snapshot; no reason, no internal id. */
export class CertificateVerificationDto {
  @ApiProperty({ example: 'CERT-2026-00001' })
  serial: string;

  @ApiProperty({ enum: CertificateStatus, description: '`revoked` = no longer valid' })
  status: CertificateStatus;

  @ApiProperty({ description: 'ISO 8601' })
  issuedAt: string;

  @ApiProperty({ type: String, nullable: true, description: 'ISO 8601' })
  revokedAt: string | null;

  @ApiProperty({ type: () => CertificateVerificationStudentDto, description: '{ fullName, fullNameLatin }' })
  student: { fullName: string; fullNameLatin: string | null };

  @ApiProperty({ type: () => CertificateSnapshotRefDto, nullable: true, description: '{ code, name } — null on a diploma certificate' })
  course: { code: string; name: LocalizedText } | null;

  @ApiProperty({ type: () => CertificateSnapshotRefDto, nullable: true, description: 'TSK-098: { code, name } of the diploma — null on a course certificate' })
  diploma: { code: string; name: LocalizedText } | null;

  @ApiProperty({ type: CertificateGradeDto, nullable: true, description: 'Null for an automatic course-completion certificate' })
  grade: CertificateGradeDto | null;

  @ApiProperty({ type: () => CertificateAcademySnapshotDto, description: '{ name }' })
  academy: { name: LocalizedText };
}
