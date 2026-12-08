// Error vocabulary of MOD-21 (the school structure: grades, sections, the
// subjects of a section and its students). Same shape as ClassesHttpException:
// the body is `{ statusCode, error, code, message, ...details }` and the
// frontend maps the stable `code` to a localized message. A detail is never
// named `code` — it would overwrite the error code. The teacher and student
// checks reuse the MOD-05 dictionary (classes.errors.ts: user_not_found,
// user_not_eligible, not_a_teacher, not_a_student).
//
//   grade_not_found             404 — no grade with this id ({ gradeId })
//   section_not_found           404 — no section with this id ({ sectionId })
//   section_subject_not_found   404 — no subject of a section with this id, or one the caller neither manages nor
//                                     teaches ({ sectionSubjectId })
//   subject_not_found           404 — no subject in the subjects list with this id ({ subjectId })
//   subject_inactive            422 — the subject is deactivated in the subjects list ({ subjectId })
//   grade_name_taken            409 — another grade has this Arabic name ({ name })
//   section_name_taken          409 — another section of the grade has this Arabic name ({ name })
//   unit_not_active             409 — an inactive grade or section takes nothing new ({ unit, id })
//   grade_in_use                409 — a grade that has sections is deactivated, never deleted ({ sectionCount })
//   section_in_use              409 — a section that ever had a student or a subject is deactivated, never deleted
//                                     ({ memberCount, subjectCount })
//   section_subject_in_use      409 — a subject of a section that holds lessons, exams or grades is deactivated,
//                                     never deleted ({ records })
//   subject_already_linked      409 — the section already has this subject, active or not ({ sectionSubjectId })
//   grade_without_sections      409 — a subject is added to a grade through its active sections and it has none
//   student_in_other_section    409 — a student already belongs to another section; transfer them instead
//                                     ({ students: [{ studentId, sectionId }] })
//   student_not_in_section      422 — the student has no current membership in this section ({ studentIds })
//   transfer_same_section       400 — a transfer needs another section
//   managed_by_school           409 — the course or class of a school subject is changed from the school pages,
//                                     not through the course, class or enrollment routes ({ entity, id })
//   nothing_to_update           400 — PATCH body without any field
//   cursor_invalid              400 — the list cursor does not belong to this list
//   TSK-097 — the school year (roadmap §4w):
//   year_name_taken             409 — the section already closed a year with this name ({ name })
//   section_without_subjects    409 — a section without any subject has no year to close ({ sectionId })
//   next_section_missing        422 — the next grade has no active section with this section's name; create it first
//                                     ({ gradeId, sectionName })
//   last_grade                  422 — a student of the last grade has no next grade to be promoted to ({ gradeId })
//   membership_not_found        404 — no waiting membership with this id ({ membershipId })
//   membership_not_waiting      409 — the membership is already active or has ended ({ membershipId })
//   payment_required            409 — the promotion's invoice still has a balance; record the payment first
//                                     ({ invoiceId, paymentState, total, paid, balance })
//   fee_plan_not_found          404 — no fee plan with this id ({ feePlanId })
//   fee_plan_inactive           409 — a deactivated fee plan prices no grade ({ feePlanId })
//   student_not_found           404 — no student whose transcript the caller may read ({ studentId })
import { HttpException, HttpStatus } from '@nestjs/common';
import { STATUS_CODES } from 'node:http';
import type { SectionSubjectRecords } from './school.policy.js';

export const SCHOOL_ERROR_CODES = [
  'grade_not_found',
  'section_not_found',
  'section_subject_not_found',
  'subject_not_found',
  'subject_inactive',
  'grade_name_taken',
  'section_name_taken',
  'unit_not_active',
  'grade_in_use',
  'section_in_use',
  'section_subject_in_use',
  'subject_already_linked',
  'grade_without_sections',
  'student_in_other_section',
  'student_not_in_section',
  'transfer_same_section',
  'managed_by_school',
  'nothing_to_update',
  'cursor_invalid',
  'year_name_taken',
  'section_without_subjects',
  'next_section_missing',
  'last_grade',
  'membership_not_found',
  'membership_not_waiting',
  'payment_required',
  'fee_plan_not_found',
  'fee_plan_inactive',
  'student_not_found',
] as const;

export type SchoolErrorCode = (typeof SCHOOL_ERROR_CODES)[number];

/** Which part of the structure an error names. */
export type SchoolUnit = 'grade' | 'section';

export interface SchoolErrorBody {
  statusCode: number;
  error: string;
  code: SchoolErrorCode;
  message: string;
  [detail: string]: unknown;
}

/** HttpException whose body is `{ statusCode, error, code, message, ...details }`. */
export class SchoolHttpException extends HttpException {
  readonly code: SchoolErrorCode;

  constructor(status: HttpStatus, code: SchoolErrorCode, message: string, details: Record<string, unknown> = {}) {
    const body: SchoolErrorBody = { statusCode: status, error: STATUS_CODES[status] ?? 'Error', code, message, ...details };
    super(body, status);
    this.code = code;
  }
}

export const schoolError = {
  gradeNotFound: (gradeId: string) => new SchoolHttpException(HttpStatus.NOT_FOUND, 'grade_not_found', 'No grade with this id', { gradeId }),
  sectionNotFound: (sectionId: string) => new SchoolHttpException(HttpStatus.NOT_FOUND, 'section_not_found', 'No section with this id', { sectionId }),
  sectionSubjectNotFound: (sectionSubjectId: string) =>
    new SchoolHttpException(HttpStatus.NOT_FOUND, 'section_subject_not_found', 'No subject of a section with this id', { sectionSubjectId }),
  subjectNotFound: (subjectId: string) => new SchoolHttpException(HttpStatus.NOT_FOUND, 'subject_not_found', 'No subject with this id', { subjectId }),
  subjectInactive: (subjectId: string) =>
    new SchoolHttpException(HttpStatus.UNPROCESSABLE_ENTITY, 'subject_inactive', 'The subject is deactivated in the subjects list', { subjectId }),
  gradeNameTaken: (name: string) => new SchoolHttpException(HttpStatus.CONFLICT, 'grade_name_taken', 'Another grade already has this name', { name }),
  sectionNameTaken: (name: string) =>
    new SchoolHttpException(HttpStatus.CONFLICT, 'section_name_taken', 'Another section of this grade already has this name', { name }),
  unitNotActive: (unit: SchoolUnit, id: string) =>
    new SchoolHttpException(HttpStatus.CONFLICT, 'unit_not_active', `An inactive ${unit} takes nothing new; activate it first`, { unit, id }),
  gradeInUse: (sectionCount: number) =>
    new SchoolHttpException(HttpStatus.CONFLICT, 'grade_in_use', 'A grade that has sections is deactivated, not deleted', { sectionCount }),
  sectionInUse: (memberCount: number, subjectCount: number) =>
    new SchoolHttpException(HttpStatus.CONFLICT, 'section_in_use', 'A section that had students or subjects is deactivated, not deleted', { memberCount, subjectCount }),
  sectionSubjectInUse: (records: SectionSubjectRecords) =>
    new SchoolHttpException(HttpStatus.CONFLICT, 'section_subject_in_use', 'A subject that holds lessons, exams or grades is deactivated, not deleted', {
      records: { ...records },
    }),
  subjectAlreadyLinked: (sectionSubjectId: string) =>
    new SchoolHttpException(HttpStatus.CONFLICT, 'subject_already_linked', 'The section already has this subject', { sectionSubjectId }),
  gradeWithoutSections: (gradeId: string) =>
    new SchoolHttpException(HttpStatus.CONFLICT, 'grade_without_sections', 'The grade has no active section to give the subject to', { gradeId }),
  studentInOtherSection: (students: ReadonlyArray<{ studentId: string; sectionId: string }>) =>
    new SchoolHttpException(HttpStatus.CONFLICT, 'student_in_other_section', 'A student already belongs to another section; transfer them instead', {
      students: students.map((entry) => ({ ...entry })),
    }),
  studentNotInSection: (studentIds: readonly string[]) =>
    new SchoolHttpException(HttpStatus.UNPROCESSABLE_ENTITY, 'student_not_in_section', 'The student is not a current member of this section', {
      studentIds: [...studentIds],
    }),
  transferSameSection: () => new SchoolHttpException(HttpStatus.BAD_REQUEST, 'transfer_same_section', 'A transfer needs another section'),
  managedBySchool: (entity: 'course' | 'class', id: string) =>
    new SchoolHttpException(HttpStatus.CONFLICT, 'managed_by_school', `This ${entity} teaches a subject of a school section; change it from the school pages`, { entity, id }),
  nothingToUpdate: () => new SchoolHttpException(HttpStatus.BAD_REQUEST, 'nothing_to_update', 'The request body contains no field to update'),
  cursorInvalid: () => new SchoolHttpException(HttpStatus.BAD_REQUEST, 'cursor_invalid', 'The cursor is invalid for this list; restart from the first page'),
  yearNameTaken: (name: string) =>
    new SchoolHttpException(HttpStatus.CONFLICT, 'year_name_taken', 'This section already closed a year with this name', { name }),
  sectionWithoutSubjects: (sectionId: string) =>
    new SchoolHttpException(HttpStatus.CONFLICT, 'section_without_subjects', 'A section without subjects has no year to close', { sectionId }),
  nextSectionMissing: (gradeId: string, sectionName: string) =>
    new SchoolHttpException(HttpStatus.UNPROCESSABLE_ENTITY, 'next_section_missing', 'The next grade has no active section with this name; create it first', {
      gradeId,
      sectionName,
    }),
  lastGrade: (gradeId: string) =>
    new SchoolHttpException(HttpStatus.UNPROCESSABLE_ENTITY, 'last_grade', 'This is the last grade; there is no next grade to promote to', { gradeId }),
  membershipNotFound: (membershipId: string) =>
    new SchoolHttpException(HttpStatus.NOT_FOUND, 'membership_not_found', 'No waiting membership with this id', { membershipId }),
  membershipNotWaiting: (membershipId: string) =>
    new SchoolHttpException(HttpStatus.CONFLICT, 'membership_not_waiting', 'This membership is not waiting for activation', { membershipId }),
  paymentRequired: (details: { invoiceId: string; paymentState: string; total: string; paid: string; balance: string }) =>
    new SchoolHttpException(HttpStatus.CONFLICT, 'payment_required', 'The promotion invoice still has a balance; record the payment first', { ...details }),
  feePlanNotFound: (feePlanId: string) => new SchoolHttpException(HttpStatus.NOT_FOUND, 'fee_plan_not_found', 'No fee plan with this id', { feePlanId }),
  feePlanInactive: (feePlanId: string) =>
    new SchoolHttpException(HttpStatus.CONFLICT, 'fee_plan_inactive', 'A deactivated fee plan prices no grade', { feePlanId }),
  studentNotFound: (studentId: string) =>
    new SchoolHttpException(HttpStatus.NOT_FOUND, 'student_not_found', 'No student whose transcript you may read', { studentId }),
};
