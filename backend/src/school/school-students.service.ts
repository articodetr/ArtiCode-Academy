import { Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import type { AuthPrincipal, RequestContext } from '../auth/principal.js';
import { STUDENT_ROLE_KEY } from '../classes/classes.policy.js';
import { decodeKeysetCursor, encodeKeysetCursor } from '../common/keyset-cursor.js';
import { ROSTER_STUDENT_SELECT, rosterProjectionOf, toRosterStudentDto } from '../enrollments/roster-student.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { escapeLikePattern } from '../users/users.validation.js';
import { violates } from './school.db.js';
import { SCHOOL_STUDENTS_PAGE_DEFAULT } from './school.dto.js';
import type { ListSchoolStudentsQueryDto, PlaceSectionStudentsDto, SchoolSectionDetailDto, SchoolStudentListDto, TransferResultDto, TransferSectionStudentsDto } from './school.dto.js';
import { schoolError } from './school.errors.js';
import { distinct } from './school.policy.js';
import { readSectionDetail, SECTION_REF_SELECT, toSectionRef } from './school.read.js';
import { SCHOOL_AUDIT_ACTIONS, SCHOOL_ENTITY_TYPES } from './school.audit.js';
import { assertEnrollableStudents, enrollInClasses, lockClasses, lockSection, lockSections, SCHOOL_WITHDRAWAL_REASONS, withdrawFromClasses } from './school.sync.js';
import type { LockedSection } from './school.sync.js';

type Tx = Prisma.TransactionClient;

const STUDENTS_SORT = 'createdAt';
const STUDENTS_ORDER = 'asc';
/** 200 students × every subject of a section: more than Prisma's default 5 s. */
const STUDENTS_TX = { maxWait: 10_000, timeout: 60_000 } as const;

/** A section takes new students only while it and its grade are active. */
function assertActive(section: LockedSection): void {
  if (!section.isActive) throw schoolError.unitNotActive('section', section.id);
  if (!section.grade.isActive) throw schoolError.unitNotActive('grade', section.grade.id);
}

/** The classes of the section's subjects: those taught now (an inactive subject's class is completed), or all of them. */
async function classIdsOf(tx: Tx, sectionId: string, which: 'active' | 'all'): Promise<string[]> {
  const rows = await tx.sectionSubject.findMany({ where: { sectionId, ...(which === 'active' ? { isActive: true } : {}) }, select: { classId: true } });
  return rows.map((row) => row.classId);
}

/**
 * MOD-21 — the students of the sections (`enrollments.manage`). A student is in at most one section at a time
 * (`uq_section_students_open`). Placing them opens a membership and makes them active in the class of every active
 * subject of the section, so the subjects appear in «مدرستي» and the teachers' rosters at once. A transfer ends the
 * membership (`transferred`, with the target), withdraws them from every class of the old section — they read
 * nothing of it any more — and places them in the new one; a removal ends the membership (`removed`) and withdraws.
 * Nothing is deleted: the old membership, enrollments, attendance, exam results and final grades stay for the
 * office and the teachers, and coming back to a section brings the student's own records back. Exactly one
 * `school.students.*` event per effective write; placing a student who is already in the section changes nothing.
 */
@Injectable()
export class SchoolStudentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(query: ListSchoolStudentsQueryDto, caller: AuthPrincipal): Promise<SchoolStudentListDto> {
    const view = rosterProjectionOf(caller);
    const limit = query.limit ?? SCHOOL_STUDENTS_PAGE_DEFAULT;
    const filters: Prisma.UserWhereInput[] = [{ deletedAt: null }, { roles: { some: { role: { key: STUDENT_ROLE_KEY } } } }];
    if (query.q) {
      const pattern = escapeLikePattern(query.q);
      const or: Prisma.UserWhereInput[] = [
        { fullName: { contains: pattern, mode: 'insensitive' } },
        { displayName: { contains: pattern, mode: 'insensitive' } },
        { fullNameLatin: { contains: pattern, mode: 'insensitive' } },
      ];
      if (view === 'full') or.push({ email: { contains: pattern, mode: 'insensitive' } });
      filters.push({ OR: or });
    }
    const open: Prisma.SectionStudentWhereInput = { leftAt: null };
    if (query.sectionId) open.sectionId = query.sectionId;
    if (query.gradeId) open.section = { gradeId: query.gradeId };
    if (query.sectionId || query.gradeId || query.placement === 'placed') filters.push({ sectionMemberships: { some: open } });
    if (query.placement === 'unplaced') filters.push({ sectionMemberships: { none: { leftAt: null } } });
    if (query.cursor) {
      const cursor = decodeKeysetCursor(query.cursor, STUDENTS_SORT, STUDENTS_ORDER, false, () => schoolError.cursorInvalid());
      filters.push({ id: { gt: cursor.id } });
    }
    const rows = await this.prisma.db.user.findMany({
      where: { AND: filters },
      orderBy: [{ id: 'asc' }],
      take: limit + 1,
      select: {
        ...ROSTER_STUDENT_SELECT,
        sectionMemberships: { where: { leftAt: null }, take: 1, select: { joinedAt: true, status: true, section: { select: SECTION_REF_SELECT } } },
      },
    });
    const page = rows.slice(0, limit);
    const last = page.at(-1);
    return {
      items: page.map((row) => {
        const membership = row.sectionMemberships[0] ?? null;
        return {
          student: toRosterStudentDto(row, view),
          section: membership ? toSectionRef(membership.section) : null,
          joinedAt: membership ? membership.joinedAt.toISOString() : null,
          waiting: membership?.status === 'waiting',
        };
      }),
      nextCursor: rows.length > limit && last ? encodeKeysetCursor({ sort: STUDENTS_SORT, order: STUDENTS_ORDER, key: null, id: last.id }) : null,
    };
  }

  async place(sectionId: string, input: PlaceSectionStudentsDto, caller: AuthPrincipal, ctx: RequestContext): Promise<SchoolSectionDetailDto> {
    const studentIds = distinct(input.studentIds);
    try {
      await this.prisma.db.$transaction(async (tx) => {
        const section = await lockSection(tx, sectionId);
        if (!section) throw schoolError.sectionNotFound(sectionId);
        assertActive(section);
        await assertEnrollableStudents(tx, studentIds);
        const open = await tx.sectionStudent.findMany({ where: { studentUserId: { in: studentIds }, leftAt: null }, select: { studentUserId: true, sectionId: true } });
        const elsewhere = open.filter((row) => row.sectionId !== sectionId);
        if (elsewhere.length > 0) {
          throw schoolError.studentInOtherSection(elsewhere.map((row) => ({ studentId: row.studentUserId, sectionId: row.sectionId })));
        }
        const already = new Set(open.map((row) => row.studentUserId));
        // In id order, so two placements of the same students meet on `uq_section_students_open` without a deadlock.
        const joining = studentIds.filter((id) => !already.has(id)).sort();
        if (joining.length === 0) return;
        await tx.sectionStudent.createMany({ data: joining.map((studentUserId) => ({ sectionId, studentUserId, addedById: caller.id })) });
        const classIds = await classIdsOf(tx, sectionId, 'active');
        await lockClasses(tx, classIds);
        const enrolled = await enrollInClasses(tx, classIds, joining, 'admin', caller.id);
        await this.record(tx, SCHOOL_AUDIT_ACTIONS.studentsPlaced, sectionId, { studentIds: joining, enrolled }, caller, ctx);
      }, STUDENTS_TX);
    } catch (error) {
      throw await this.translate(error, studentIds);
    }
    return readSectionDetail(this.prisma.db, sectionId, rosterProjectionOf(caller));
  }

  async transfer(sectionId: string, input: TransferSectionStudentsDto, caller: AuthPrincipal, ctx: RequestContext): Promise<TransferResultDto> {
    const toId = input.toSectionId;
    if (toId === sectionId) throw schoolError.transferSameSection();
    const studentIds = distinct(input.studentIds);
    try {
      await this.prisma.db.$transaction(async (tx) => {
        const locked = await lockSections(tx, [sectionId, toId]);
        const target = locked.get(toId);
        if (!locked.has(sectionId)) throw schoolError.sectionNotFound(sectionId);
        if (!target) throw schoolError.sectionNotFound(toId);
        assertActive(target);
        // A membership waiting for activation (TSK-097) moves through activation, not a transfer.
        const memberships = await tx.sectionStudent.findMany({ where: { sectionId, studentUserId: { in: studentIds }, leftAt: null, status: 'active' }, select: { id: true, studentUserId: true } });
        const members = new Set(memberships.map((row) => row.studentUserId));
        const missing = studentIds.filter((id) => !members.has(id));
        if (missing.length > 0) throw schoolError.studentNotInSection(missing);
        await assertEnrollableStudents(tx, studentIds);

        await tx.sectionStudent.updateMany({
          where: { id: { in: memberships.map((row) => row.id) } },
          data: { leftAt: new Date(), endReason: 'transferred', transferredToId: toId, endedById: caller.id },
        });
        const oldClasses = await classIdsOf(tx, sectionId, 'all');
        const newClasses = await classIdsOf(tx, toId, 'active');
        await lockClasses(tx, [...oldClasses, ...newClasses]);
        const withdrawn = await withdrawFromClasses(tx, oldClasses, studentIds, SCHOOL_WITHDRAWAL_REASONS.transferred);
        await tx.sectionStudent.createMany({ data: [...studentIds].sort().map((studentUserId) => ({ sectionId: toId, studentUserId, addedById: caller.id })) });
        const enrolled = await enrollInClasses(tx, newClasses, studentIds, 'transfer', caller.id);
        await this.record(tx, SCHOOL_AUDIT_ACTIONS.studentsTransferred, sectionId, { toSectionId: toId, studentIds, withdrawn, enrolled }, caller, ctx);
      }, STUDENTS_TX);
    } catch (error) {
      throw await this.translate(error, studentIds);
    }
    const view = rosterProjectionOf(caller);
    return { from: await readSectionDetail(this.prisma.db, sectionId, view), to: await readSectionDetail(this.prisma.db, toId, view) };
  }

  async remove(sectionId: string, studentId: string, caller: AuthPrincipal, ctx: RequestContext): Promise<SchoolSectionDetailDto> {
    await this.prisma.db.$transaction(async (tx) => {
      const section = await lockSection(tx, sectionId);
      if (!section) throw schoolError.sectionNotFound(sectionId);
      const membership = await tx.sectionStudent.findFirst({ where: { sectionId, studentUserId: studentId, leftAt: null }, select: { id: true } });
      if (!membership) throw schoolError.studentNotInSection([studentId]);
      await tx.sectionStudent.update({
        where: { id: membership.id },
        data: { leftAt: new Date(), endReason: 'removed', endedById: caller.id },
        select: { id: true },
      });
      const classIds = await classIdsOf(tx, sectionId, 'all');
      await lockClasses(tx, classIds);
      const withdrawn = await withdrawFromClasses(tx, classIds, [studentId], SCHOOL_WITHDRAWAL_REASONS.removed);
      await this.record(tx, SCHOOL_AUDIT_ACTIONS.studentRemoved, sectionId, { studentId, withdrawn }, caller, ctx);
    }, STUDENTS_TX);
    return readSectionDetail(this.prisma.db, sectionId, rosterProjectionOf(caller));
  }

  /** A placement that raced another one for the same student meets `uq_section_students_open`: answer like the friendly check. */
  private async translate(error: unknown, studentIds: readonly string[]): Promise<unknown> {
    if (!violates(error, 'uq_section_students_open') && !violates(error, 'student_user_id')) return error;
    const open = await this.prisma.db.sectionStudent.findMany({ where: { studentUserId: { in: [...studentIds] }, leftAt: null }, select: { studentUserId: true, sectionId: true } });
    return schoolError.studentInOtherSection(open.map((row) => ({ studentId: row.studentUserId, sectionId: row.sectionId })));
  }

  private record(tx: Tx, action: string, sectionId: string, metadata: Record<string, unknown>, caller: AuthPrincipal, ctx: RequestContext) {
    return this.audit.record({ action, actorUserId: caller.id, entityType: SCHOOL_ENTITY_TYPES.section, entityId: sectionId, metadata, ...ctx }, tx);
  }
}
