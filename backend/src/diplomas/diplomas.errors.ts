// Error vocabulary of TSK-098 (diplomas — roadmap §4x). Same shape as SchoolHttpException: the body is
// `{ statusCode, error, code, message, ...details }` and the frontend maps the stable `code` to a localized message.
// A detail is never named `code` — it would overwrite the error code. The student and teacher checks reuse the MOD-05
// dictionary (classes.errors.ts: user_not_found, user_not_eligible, not_a_teacher, not_a_student).
//
//   diploma_not_found            404 — no diploma with this id, or a draft/archived one the caller may not read ({ diplomaId })
//   batch_not_found              404 — no batch with this id, or one the caller may not read ({ batchId })
//   diploma_enrollment_not_found 404 — no diploma enrollment with this id the caller may read ({ diplomaEnrollmentId })
//   course_not_found             404 — a course of the list does not exist ({ courseIds })
//   course_not_published         422 — a diploma holds published courses only ({ courseIds })
//   courses_invalid              400 — the course list repeats a course or is empty when publishing ({ duplicates })
//   course_in_use                409 — a course a batch used cannot leave the diploma (D-R237) ({ courseIds })
//   diploma_has_batches          409 — a diploma with batches is archived, never deleted ({ batchCount })
//   diploma_not_deletable        409 — only a draft is deleted ({ status })
//   diploma_without_courses      409 — a diploma without courses cannot be published or get a batch
//   diploma_not_published        409 — a batch opens, and a student enrolls, in a published diploma only ({ status })
//   invalid_transition           409 — the action does not apply to this state ({ from, action, allowed })
//   course_without_lessons       409 — a batch does not open while a course has no published lesson (D-R237) ({ courseIds })
//   teachers_invalid             400 — the teacher list names a course twice or one outside the diploma ({ courseIds })
//   batch_not_enrollable         409 — the batch takes no enrollment in this state ({ status })
//   batch_full                   409 — the batch has no free seat ({ capacity })
//   already_enrolled             409 — the student already has an open enrollment in this diploma ({ diplomaEnrollmentId })
//   payment_required             409 — the request's invoice still has a balance ({ invoiceId, paymentState, total, paid, balance })
//   rejection_reason_required    400 — a rejection states its reason
//   request_has_payments         409 — a request with a completed payment is not rejected or cancelled ({ invoiceId })
//   fee_plan_not_found           404 — no fee plan with this id ({ feePlanId })
//   fee_plan_inactive            409 — a deactivated fee plan prices no diploma ({ feePlanId })
//   batch_has_students           409 — a batch with requests or students is completed, never cancelled ({ students })
//   managed_by_diploma           409 — a diploma batch's class is changed from the diploma pages ({ classId })
//   nothing_to_update            400 — PATCH body without any field
import { HttpException, HttpStatus } from '@nestjs/common';
import { STATUS_CODES } from 'node:http';

export const DIPLOMA_ERROR_CODES = [
  'diploma_not_found',
  'batch_not_found',
  'diploma_enrollment_not_found',
  'course_not_found',
  'course_not_published',
  'courses_invalid',
  'course_in_use',
  'diploma_has_batches',
  'diploma_not_deletable',
  'diploma_without_courses',
  'diploma_not_published',
  'invalid_transition',
  'course_without_lessons',
  'teachers_invalid',
  'batch_not_enrollable',
  'batch_full',
  'already_enrolled',
  'payment_required',
  'rejection_reason_required',
  'request_has_payments',
  'fee_plan_not_found',
  'fee_plan_inactive',
  'batch_has_students',
  'managed_by_diploma',
  'nothing_to_update',
] as const;

export type DiplomaErrorCode = (typeof DIPLOMA_ERROR_CODES)[number];

export class DiplomaHttpException extends HttpException {
  constructor(status: HttpStatus, code: DiplomaErrorCode, message: string, details: Record<string, unknown> = {}) {
    super({ statusCode: status, error: STATUS_CODES[status] ?? 'Error', code, message, ...details }, status);
  }
}

export const diplomaError = {
  diplomaNotFound: (diplomaId: string) => new DiplomaHttpException(HttpStatus.NOT_FOUND, 'diploma_not_found', 'No diploma with this id', { diplomaId }),
  batchNotFound: (batchId: string) => new DiplomaHttpException(HttpStatus.NOT_FOUND, 'batch_not_found', 'No batch with this id', { batchId }),
  enrollmentNotFound: (diplomaEnrollmentId: string) =>
    new DiplomaHttpException(HttpStatus.NOT_FOUND, 'diploma_enrollment_not_found', 'No diploma enrollment with this id', { diplomaEnrollmentId }),
  courseNotFound: (courseIds: readonly string[]) => new DiplomaHttpException(HttpStatus.NOT_FOUND, 'course_not_found', 'A course of the list does not exist', { courseIds }),
  courseNotPublished: (courseIds: readonly string[]) =>
    new DiplomaHttpException(HttpStatus.UNPROCESSABLE_ENTITY, 'course_not_published', 'A diploma holds published courses only', { courseIds }),
  coursesInvalid: (duplicates: readonly string[]) =>
    new DiplomaHttpException(HttpStatus.BAD_REQUEST, 'courses_invalid', 'The course list names a course more than once', { duplicates }),
  courseInUse: (courseIds: readonly string[]) =>
    new DiplomaHttpException(HttpStatus.CONFLICT, 'course_in_use', 'A course a batch used cannot leave the diploma', { courseIds }),
  diplomaHasBatches: (batchCount: number) =>
    new DiplomaHttpException(HttpStatus.CONFLICT, 'diploma_has_batches', 'A diploma with batches is archived, never deleted', { batchCount }),
  diplomaNotDeletable: (status: string) => new DiplomaHttpException(HttpStatus.CONFLICT, 'diploma_not_deletable', 'Only a draft diploma is deleted', { status }),
  diplomaWithoutCourses: () => new DiplomaHttpException(HttpStatus.CONFLICT, 'diploma_without_courses', 'Add the diploma’s courses first'),
  diplomaNotPublished: (status: string) =>
    new DiplomaHttpException(HttpStatus.CONFLICT, 'diploma_not_published', 'The diploma is not published', { status }),
  invalidTransition: (from: string, action: string, allowed: readonly string[]) =>
    new DiplomaHttpException(HttpStatus.CONFLICT, 'invalid_transition', `Action ${action} does not apply to ${from}`, { from, action, allowed }),
  courseWithoutLessons: (courseIds: readonly string[]) =>
    new DiplomaHttpException(HttpStatus.CONFLICT, 'course_without_lessons', 'A course of the diploma has no published lesson yet', { courseIds }),
  teachersInvalid: (courseIds: readonly string[]) =>
    new DiplomaHttpException(HttpStatus.BAD_REQUEST, 'teachers_invalid', 'The teachers name a course twice or a course outside the diploma', { courseIds }),
  batchNotEnrollable: (status: string) =>
    new DiplomaHttpException(HttpStatus.CONFLICT, 'batch_not_enrollable', 'The batch takes no enrollment in this state', { status }),
  batchFull: (capacity: number) => new DiplomaHttpException(HttpStatus.CONFLICT, 'batch_full', 'The batch has no free seat', { capacity }),
  alreadyEnrolled: (diplomaEnrollmentId: string) =>
    new DiplomaHttpException(HttpStatus.CONFLICT, 'already_enrolled', 'The student already has an open enrollment in this diploma', { diplomaEnrollmentId }),
  paymentRequired: (details: { invoiceId: string; paymentState: string; total: string; paid: string; balance: string }) =>
    new DiplomaHttpException(HttpStatus.CONFLICT, 'payment_required', 'The diploma invoice still has a balance; record the payment first', { ...details }),
  rejectionReasonRequired: () => new DiplomaHttpException(HttpStatus.BAD_REQUEST, 'rejection_reason_required', 'A rejection states its reason'),
  requestHasPayments: (invoiceId: string) =>
    new DiplomaHttpException(HttpStatus.CONFLICT, 'request_has_payments', 'The request has a completed payment; reverse it first', { invoiceId }),
  feePlanNotFound: (feePlanId: string) => new DiplomaHttpException(HttpStatus.NOT_FOUND, 'fee_plan_not_found', 'No fee plan with this id', { feePlanId }),
  feePlanInactive: (feePlanId: string) => new DiplomaHttpException(HttpStatus.CONFLICT, 'fee_plan_inactive', 'A deactivated fee plan prices no diploma', { feePlanId }),
  batchHasStudents: (students: number) =>
    new DiplomaHttpException(HttpStatus.CONFLICT, 'batch_has_students', 'The batch has requests or students; complete it instead', { students }),
  managedByDiploma: (classId: string) =>
    new DiplomaHttpException(HttpStatus.CONFLICT, 'managed_by_diploma', 'This class belongs to a diploma batch; change it from the diploma pages', { classId }),
  nothingToUpdate: () => new DiplomaHttpException(HttpStatus.BAD_REQUEST, 'nothing_to_update', 'The request body contains no field to update'),
};
