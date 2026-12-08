// TSK-098 — the audit events of diplomas (master doc 12.4). One event per effective write; reads and refusals record
// nothing. Metadata carries ids, counts, states and field names — never a reason's text beyond the rejection or
// withdrawal reason the office typed, and never an amount.
export const DIPLOMA_AUDIT_ACTIONS = {
  created: 'diplomas.created',
  updated: 'diplomas.updated',
  coursesChanged: 'diplomas.courses.changed',
  statusChanged: 'diplomas.status.changed',
  deleted: 'diplomas.deleted',
  batchCreated: 'diplomas.batches.created',
  batchUpdated: 'diplomas.batches.updated',
  batchStatusChanged: 'diplomas.batches.status.changed',
  batchTeachersChanged: 'diplomas.batches.teachers.changed',
  enrollmentRequested: 'diplomas.enrollments.requested',
  enrollmentActivated: 'diplomas.enrollments.activated',
  enrollmentRejected: 'diplomas.enrollments.rejected',
  enrollmentCancelled: 'diplomas.enrollments.cancelled',
  enrollmentWithdrawn: 'diplomas.enrollments.withdrawn',
  enrollmentAdvanced: 'diplomas.enrollments.advanced',
  enrollmentCompleted: 'diplomas.enrollments.completed',
} as const;

export const DIPLOMA_ENTITY_TYPES = {
  diploma: 'diplomas',
  batch: 'diploma_batches',
  enrollment: 'diploma_enrollments',
} as const;
