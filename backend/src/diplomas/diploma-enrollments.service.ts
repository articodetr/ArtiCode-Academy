// TSK-098 (roadmap §4x, D-R227, D-R228, D-R231, D-R237) — joining a diploma batch and the request's life: a free
// diploma is active at once; a paid one waits with one invoice until the office approves it after payment (refused
// with payment_required before). Approval enrolls the due batch classes (DiplomaProgressService). API-396..API-398,
// API-401, API-403. Lock order: the diploma row, the batch row, the diploma enrollment row, the invoice, the classes.
import { Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import type { AuthPrincipal, RequestContext } from '../auth/principal.js';
import { ROSTER_STUDENT_SELECT, rosterProjectionOf, toRosterStudentDto } from '../enrollments/roster-student.js';
import { InvoicesService } from '../finance/invoices.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import type { NotificationBatch } from '../notifications/notifications.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { text } from '../school/school.read.js';
import { assertEnrollableStudents, lockClasses, withdrawFromClasses } from '../school/school.sync.js';
import { invoiceState } from '../school/school-years.service.js';
import { DiplomaProgressService, INVOICE_SELECT } from './diploma-progress.service.js';
import { DIPLOMA_AUDIT_ACTIONS, DIPLOMA_ENTITY_TYPES } from './diplomas.audit.js';
import type { DiplomaEnrollmentActionDto, DiplomaEnrollmentDto, DiplomaEnrollmentListDto, ListDiplomaEnrollmentsQueryDto } from './diplomas.dto.js';
import { diplomaError } from './diplomas.errors.js';
import { batchEnrollable, DIPLOMA_WITHDRAWAL_REASON } from './diplomas.policy.js';
import type { BatchStatus } from './diplomas.policy.js';
import { toBatchRef, toDiplomaRef } from './diplomas.read.js';
import type { Db } from './diplomas.read.js';

type Tx = Prisma.TransactionClient;

/** Approving enrolls several classes and may issue a certificate at once (prior credit): more than 5 s on a busy day. */
const ENROLL_TX = { maxWait: 10_000, timeout: 30_000 } as const;

const ENROLLMENT_SELECT = {
  id: true,
  status: true,
  requestedAt: true,
  activatedAt: true,
  completedAt: true,
  withdrawnAt: true,
  rejectedAt: true,
  rejectionReason: true,
  student: { select: ROSTER_STUDENT_SELECT },
  batch: { select: { id: true, code: true, name: true, startsOn: true, status: true, diploma: { select: { id: true, code: true, name: true } } } },
  invoice: { select: INVOICE_SELECT },
} satisfies Prisma.DiplomaEnrollmentSelect;

type EnrollmentRow = Prisma.DiplomaEnrollmentGetPayload<{ select: typeof ENROLLMENT_SELECT }>;

/** A pending request may be approved once its invoice is settled (or it has none). */
function settled(invoice: EnrollmentRow['invoice']): boolean {
  if (!invoice) return true;
  const state = invoiceState(invoice).paymentState;
  return state === 'paid' || state === 'not_required';
}

@Injectable()
export class DiplomaEnrollmentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly invoices: InvoicesService,
    private readonly progress: DiplomaProgressService,
  ) {}

  /** API-396 — the office's list of requests and students, newest first. */
  async list(query: ListDiplomaEnrollmentsQueryDto, caller: AuthPrincipal): Promise<DiplomaEnrollmentListDto> {
    const where: Prisma.DiplomaEnrollmentWhereInput = {
      ...(query.diplomaId ? { diplomaId: query.diplomaId } : {}),
      ...(query.batchId ? { batchId: query.batchId } : {}),
      ...(query.status && query.status !== 'all' ? { status: query.status } : {}),
    };
    const rows = await this.prisma.db.diplomaEnrollment.findMany({ where, orderBy: { id: 'desc' }, take: 500, select: ENROLLMENT_SELECT });
    return { items: rows.map((row) => this.toDto(row, caller)) };
  }

  /** API-401 (self, `enrollments.self_enroll` + the student role) and API-397 (the office) — one writer. */
  async join(batchId: string, studentId: string, source: 'self' | 'admin', caller: AuthPrincipal, ctx: RequestContext): Promise<DiplomaEnrollmentDto> {
    const batches: NotificationBatch[] = [];
    const id = await this.prisma.db.$transaction(async (tx) => {
      const batch = await this.lockBatch(tx, batchId, source === 'self');
      const diploma = await tx.diploma.findUniqueOrThrow({ where: { id: batch.diplomaId }, select: { status: true, name: true, code: true, enrollmentFeePlanId: true } });
      if (diploma.status !== 'published') {
        if (source === 'self') throw diplomaError.batchNotFound(batchId);
        throw diplomaError.diplomaNotPublished(diploma.status);
      }
      if (!batchEnrollable(batch.status as BatchStatus)) throw diplomaError.batchNotEnrollable(batch.status);
      await assertEnrollableStudents(tx, [studentId]);
      // The unique index decides; reading first gives the existing request's id.
      const open = await tx.diplomaEnrollment.findFirst({ where: { diplomaId: batch.diplomaId, studentUserId: studentId, status: { in: ['pending', 'active'] } }, select: { id: true } });
      if (open) throw diplomaError.alreadyEnrolled(open.id);
      await this.assertSeat(tx, batchId, batch.capacity);
      const plan = diploma.enrollmentFeePlanId ? await tx.feePlan.findUnique({ where: { id: diploma.enrollmentFeePlanId }, select: { id: true, isActive: true } }) : null;
      const paid = plan?.isActive === true;
      const now = new Date();
      const created = await tx.diplomaEnrollment.create({
        data: { batchId, diplomaId: batch.diplomaId, studentUserId: studentId, status: paid ? 'pending' : 'active', requestedAt: now, activatedAt: paid ? null : now, createdById: caller.id },
        select: { id: true },
      });
      const diplomaName = text(diploma.name, diploma.code);
      if (paid) {
        const issued = await this.invoices.issueForRequest(tx, { studentId, enrollmentId: null, feePlanId: plan.id, callerId: caller.id, now });
        await tx.diplomaEnrollment.update({ where: { id: created.id }, data: { invoiceId: issued.invoiceId }, select: { id: true } });
        await this.record(tx, DIPLOMA_AUDIT_ACTIONS.enrollmentRequested, created.id, { batchId, diplomaId: batch.diplomaId, studentId, source, invoiceId: issued.invoiceId }, caller, ctx);
        batches.push(
          await this.notifications.notifyStudents(tx, 'diploma.requested', [
            { studentId, params: { diplomaEnrollmentId: created.id, diplomaName, total: issued.total, currency: issued.currency } },
          ]),
        );
      } else {
        await this.record(tx, DIPLOMA_AUDIT_ACTIONS.enrollmentActivated, created.id, { batchId, diplomaId: batch.diplomaId, studentId, source }, caller, ctx);
        batches.push(...(await this.progress.advance(tx, created.id, caller.id)));
        batches.push(await this.notifications.notifyStudents(tx, 'diploma.activated', [{ studentId, params: { diplomaEnrollmentId: created.id, diplomaName } }]));
      }
      return created.id;
    }, ENROLL_TX);
    for (const batch of batches) this.notifications.dispatch(batch);
    return this.read(this.prisma.db, id, caller);
  }

  /** API-398 — approve (refused while unpaid), reject (a reason; unpaid invoice cancelled), withdraw an active student. */
  async act(id: string, input: DiplomaEnrollmentActionDto, caller: AuthPrincipal, ctx: RequestContext): Promise<DiplomaEnrollmentDto> {
    if (input.action === 'reject' && !input.reason) throw diplomaError.rejectionReasonRequired();
    const batches: NotificationBatch[] = [];
    await this.prisma.db.$transaction(async (tx) => {
      const enrollment = await this.lockEnrollment(tx, id);
      const diplomaName = text(enrollment.batch.diploma.name, enrollment.batch.diploma.code);
      const now = new Date();
      if (input.action === 'approve') {
        if (enrollment.status !== 'pending') throw diplomaError.invalidTransition(enrollment.status, 'approve', enrollment.status === 'active' ? ['withdraw'] : []);
        await this.lockInvoice(tx, enrollment.invoiceId);
        const invoice = enrollment.invoiceId ? await tx.invoice.findUnique({ where: { id: enrollment.invoiceId }, select: INVOICE_SELECT }) : null;
        if (invoice && !settled(invoice)) {
          const state = invoiceState(invoice);
          throw diplomaError.paymentRequired({ invoiceId: invoice.id, paymentState: state.paymentState, total: state.total, paid: state.paid, balance: state.balance });
        }
        await assertEnrollableStudents(tx, [enrollment.studentUserId]);
        if (!batchEnrollable(enrollment.batch.status as BatchStatus)) throw diplomaError.batchNotEnrollable(enrollment.batch.status);
        await this.assertSeat(tx, enrollment.batchId, enrollment.batch.capacity);
        await tx.diplomaEnrollment.update({ where: { id }, data: { status: 'active', activatedAt: now }, select: { id: true } });
        await this.record(tx, DIPLOMA_AUDIT_ACTIONS.enrollmentActivated, id, { batchId: enrollment.batchId, studentId: enrollment.studentUserId, invoiceId: enrollment.invoiceId }, caller, ctx);
        batches.push(...(await this.progress.advance(tx, id, caller.id)));
        batches.push(await this.notifications.notifyStudents(tx, 'diploma.activated', [{ studentId: enrollment.studentUserId, params: { diplomaEnrollmentId: id, diplomaName } }]));
        return;
      }
      if (input.action === 'reject') {
        if (enrollment.status !== 'pending') throw diplomaError.invalidTransition(enrollment.status, 'reject', enrollment.status === 'active' ? ['withdraw'] : []);
        await this.cancelInvoice(tx, enrollment.invoiceId, caller.id, input.reason!, now);
        await tx.diplomaEnrollment.update({
          where: { id },
          data: { status: 'cancelled', rejectedAt: now, rejectedById: caller.id, rejectionReason: input.reason! },
          select: { id: true },
        });
        await this.record(tx, DIPLOMA_AUDIT_ACTIONS.enrollmentRejected, id, { batchId: enrollment.batchId, studentId: enrollment.studentUserId, reason: input.reason }, caller, ctx);
        batches.push(await this.notifications.notifyStudents(tx, 'diploma.rejected', [{ studentId: enrollment.studentUserId, params: { diplomaEnrollmentId: id, diplomaName } }]));
        return;
      }
      // withdraw
      if (enrollment.status !== 'active') throw diplomaError.invalidTransition(enrollment.status, 'withdraw', enrollment.status === 'pending' ? ['approve', 'reject'] : []);
      const classIds = (await tx.diplomaBatchClass.findMany({ where: { batchId: enrollment.batchId }, select: { classId: true } })).map((row) => row.classId);
      await lockClasses(tx, classIds);
      const withdrawn = await withdrawFromClasses(tx, classIds, [enrollment.studentUserId], input.reason ?? DIPLOMA_WITHDRAWAL_REASON);
      await tx.diplomaEnrollment.update({ where: { id }, data: { status: 'withdrawn', withdrawnAt: now, withdrawalReason: input.reason ?? null }, select: { id: true } });
      await this.record(tx, DIPLOMA_AUDIT_ACTIONS.enrollmentWithdrawn, id, { batchId: enrollment.batchId, studentId: enrollment.studentUserId, withdrawn, reason: input.reason ?? null }, caller, ctx);
    }, ENROLL_TX);
    for (const batch of batches) this.notifications.dispatch(batch);
    return this.read(this.prisma.db, id, caller);
  }

  /** API-403 — the student cancels their own pending request (its unpaid invoice is cancelled). */
  async cancelOwn(id: string, caller: AuthPrincipal, ctx: RequestContext): Promise<DiplomaEnrollmentDto> {
    await this.prisma.db.$transaction(async (tx) => {
      const owned = await tx.diplomaEnrollment.findFirst({ where: { id, studentUserId: caller.id }, select: { id: true } });
      if (!owned) throw diplomaError.enrollmentNotFound(id);
      const enrollment = await this.lockEnrollment(tx, id);
      if (enrollment.status !== 'pending') throw diplomaError.invalidTransition(enrollment.status, 'cancel', []);
      const now = new Date();
      await this.cancelInvoice(tx, enrollment.invoiceId, caller.id, 'ألغى الطالب طلب التسجيل في الدبلوم', now);
      await tx.diplomaEnrollment.update({ where: { id }, data: { status: 'cancelled' }, select: { id: true } });
      await this.record(tx, DIPLOMA_AUDIT_ACTIONS.enrollmentCancelled, id, { batchId: enrollment.batchId, studentId: caller.id }, caller, ctx);
    });
    return this.read(this.prisma.db, id, caller);
  }

  // -------------------------------------------------------------------------

  async read(db: Db, id: string, caller: AuthPrincipal): Promise<DiplomaEnrollmentDto> {
    const row = await db.diplomaEnrollment.findUnique({ where: { id }, select: ENROLLMENT_SELECT });
    if (!row) throw diplomaError.enrollmentNotFound(id);
    return this.toDto(row, caller);
  }

  private toDto(row: EnrollmentRow, caller: AuthPrincipal): DiplomaEnrollmentDto {
    return {
      id: row.id,
      diploma: toDiplomaRef(row.batch.diploma),
      batch: toBatchRef(row.batch),
      student: toRosterStudentDto(row.student, rosterProjectionOf(caller)),
      status: row.status,
      requestedAt: row.requestedAt.toISOString(),
      activatedAt: row.activatedAt?.toISOString() ?? null,
      completedAt: row.completedAt?.toISOString() ?? null,
      withdrawnAt: row.withdrawnAt?.toISOString() ?? null,
      rejectedAt: row.rejectedAt?.toISOString() ?? null,
      rejectionReason: row.rejectionReason,
      invoice: row.invoice ? invoiceState(row.invoice) : null,
      approvable: row.status === 'pending' && settled(row.invoice) && batchEnrollable(row.batch.status as BatchStatus),
    };
  }

  /** The seats a batch has given: active and completed students (a request holds no seat, as in MOD-19). */
  private async assertSeat(tx: Tx, batchId: string, capacity: number | null): Promise<void> {
    if (capacity === null) return;
    const taken = await tx.diplomaEnrollment.count({ where: { batchId, status: { in: ['active', 'completed'] } } });
    if (taken >= capacity) throw diplomaError.batchFull(capacity);
  }

  /** The diploma row, then the batch row; a learner sees no batch that is not open or running. */
  private async lockBatch(tx: Tx, batchId: string, learner: boolean) {
    const found = await tx.diplomaBatch.findUnique({ where: { id: batchId }, select: { diplomaId: true, status: true } });
    if (!found || (learner && !batchEnrollable(found.status as BatchStatus))) throw diplomaError.batchNotFound(batchId);
    await tx.$queryRaw`SELECT id FROM diplomas WHERE id = ${found.diplomaId}::uuid FOR NO KEY UPDATE`;
    await tx.$queryRaw`SELECT id FROM diploma_batches WHERE id = ${batchId}::uuid FOR NO KEY UPDATE`;
    return tx.diplomaBatch.findUniqueOrThrow({ where: { id: batchId }, select: { id: true, diplomaId: true, status: true, capacity: true } });
  }

  private async lockEnrollment(tx: Tx, id: string) {
    const found = await tx.diplomaEnrollment.findUnique({ where: { id }, select: { batchId: true } });
    if (!found) throw diplomaError.enrollmentNotFound(id);
    await this.lockBatch(tx, found.batchId, false);
    await tx.$queryRaw`SELECT id FROM diploma_enrollments WHERE id = ${id}::uuid FOR NO KEY UPDATE`;
    return tx.diplomaEnrollment.findUniqueOrThrow({
      where: { id },
      select: {
        id: true,
        status: true,
        batchId: true,
        studentUserId: true,
        invoiceId: true,
        batch: { select: { status: true, capacity: true, diploma: { select: { code: true, name: true } } } },
      },
    });
  }

  /** FOR NO KEY UPDATE: a payment (FOR UPDATE on the invoice) waits for this read, and this waits for it. */
  private async lockInvoice(tx: Tx, invoiceId: string | null): Promise<void> {
    if (invoiceId) await tx.$queryRaw`SELECT id FROM invoices WHERE id = ${invoiceId}::uuid FOR NO KEY UPDATE`;
  }

  /** Cancels the request's issued invoice; refused when a payment was completed on it. */
  private async cancelInvoice(tx: Tx, invoiceId: string | null, callerId: string, reason: string, now: Date): Promise<void> {
    if (!invoiceId) return;
    await this.lockInvoice(tx, invoiceId);
    if ((await this.invoices.completedPaymentCount(tx, [invoiceId])) > 0) throw diplomaError.requestHasPayments(invoiceId);
    await this.invoices.cancelForRequest(tx, [invoiceId], callerId, reason, now);
  }

  private record(tx: Tx, action: string, id: string, metadata: Record<string, unknown>, caller: AuthPrincipal, ctx: RequestContext) {
    return this.audit.record({ action, actorUserId: caller.id, entityType: DIPLOMA_ENTITY_TYPES.enrollment, entityId: id, metadata, ...ctx }, tx);
  }
}
