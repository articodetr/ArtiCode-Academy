// TSK-098 (roadmap §4x, D-R230, D-R235) — the learner's side: «My diplomas» (the student, and read-only a guardian's
// children), the catalog of published diplomas with their open batches, and the transcript of one diploma enrollment.
// API-399, API-400, API-402, API-404. Every read here is computed from the final grades (DiplomaProgressService).
import { Injectable } from '@nestjs/common';
import { authError } from '../auth/auth.errors.js';
import type { AuthPrincipal } from '../auth/principal.js';
import { relationOf, seesChildren } from '../enrollments/my-classes.policy.js';
import { rosterProjectionOf, toRosterStudentDto } from '../enrollments/roster-student.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { text } from '../school/school.read.js';
import { invoiceState } from '../school/school-years.service.js';
import { courseLines, DIPLOMA_OF_STANDING_SELECT, DiplomaProgressService, STANDING_SELECT } from './diploma-progress.service.js';
import type { Standing, StandingDiploma } from './diploma-progress.service.js';
import type { CatalogDiplomaDto, CatalogDiplomaListDto, DiplomaStandingDto, DiplomaTranscriptDto, MyDiplomasDto, MyDiplomaStudentDto } from './diplomas.dto.js';
import { diplomaError } from './diplomas.errors.js';
import { batchEnrollable, MANAGE_BATCHES_PERMISSION, MANAGE_DIPLOMA_ENROLLMENTS_PERMISSION, MANAGE_DIPLOMAS_PERMISSION } from './diplomas.policy.js';
import type { BatchStatus } from './diplomas.policy.js';
import { batchCounts, DIPLOMA_SELECT, feePlanRefs, toBatchRef, toDiplomaCourses, toDiplomaRef, toTeacherRef } from './diplomas.read.js';
import type { Db } from './diplomas.read.js';

/** A guardian reads their child's diplomas; a request that was cancelled or rejected stays on the student's page. */
const SHOWN_STATUSES = ['pending', 'active', 'completed', 'withdrawn', 'cancelled'] as const;

@Injectable()
export class MyDiplomasService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly progress: DiplomaProgressService,
  ) {}

  /** API-402 — the caller's diplomas, or (with `studentId`) a linked child's while the caller holds `guardian`. */
  async mine(caller: AuthPrincipal, studentId: string | undefined): Promise<MyDiplomasDto> {
    const students = await this.readableStudents(caller);
    const student = studentId ? students.find((row) => row.id === studentId) : students[0];
    if (!student) return { students, studentId: null, items: [] };
    const rows = await this.prisma.db.diplomaEnrollment.findMany({
      where: { studentUserId: student.id, status: { in: [...SHOWN_STATUSES] } },
      orderBy: { id: 'desc' },
      select: STANDING_SELECT,
    });
    const items: DiplomaStandingDto[] = [];
    for (const row of rows) {
      const diploma = await this.prisma.db.diploma.findUniqueOrThrow({ where: { id: row.diplomaId }, select: DIPLOMA_OF_STANDING_SELECT });
      items.push(await this.toStanding(this.prisma.db, await this.progress.build(this.prisma.db, row, diploma), caller));
    }
    return { students, studentId: student.id, items };
  }

  /** API-399 — the published diplomas with their open and running batches, and the caller's own open enrollment. */
  async catalog(caller: AuthPrincipal): Promise<CatalogDiplomaListDto> {
    const rows = await this.prisma.db.diploma.findMany({ where: { status: 'published' }, orderBy: { code: 'asc' }, select: DIPLOMA_SELECT });
    return { items: await this.toCatalog(rows, caller) };
  }

  /** API-400 — one published diploma of the catalog. */
  async catalogOne(id: string, caller: AuthPrincipal): Promise<CatalogDiplomaDto> {
    const row = await this.prisma.db.diploma.findFirst({ where: { id, status: 'published' }, select: DIPLOMA_SELECT });
    if (!row) throw diplomaError.diplomaNotFound(id);
    const [item] = await this.toCatalog([row], caller);
    return item;
  }

  /**
   * API-404 — the transcript of one diploma enrollment: for its student, a linked guardian (holding the role), the
   * office (`enrollments.manage`, `courses.manage` or `classes.manage`) and the teachers of the batch's classes.
   * Anyone else gets 404 — the enrollment's existence is not told.
   */
  async transcript(id: string, caller: AuthPrincipal): Promise<DiplomaTranscriptDto> {
    const db = this.prisma.db;
    const row = await db.diplomaEnrollment.findUnique({ where: { id }, select: STANDING_SELECT });
    if (!row || !(await this.mayRead(row.studentUserId, row.batch.classes.map((link) => link.classId), caller))) throw diplomaError.enrollmentNotFound(id);
    const diploma = await db.diploma.findUniqueOrThrow({ where: { id: row.diplomaId }, select: DIPLOMA_OF_STANDING_SELECT });
    const standing = await this.toStanding(db, await this.progress.build(db, row, diploma), caller);
    const academy = await db.academy.findFirst({ select: { name: true } });
    return { ...standing, academy: academy ? text(academy.name) : { ar: '' } };
  }

  /** The guard of the learner routes: the `student` role, or `guardian` to read a child. */
  assertLearner(caller: AuthPrincipal): void {
    if (!caller.roles.includes('student') && !seesChildren(caller.roles)) throw authError.permissionDenied(['student', 'guardian']);
  }

  // -------------------------------------------------------------------------

  private async mayRead(studentId: string, classIds: readonly string[], caller: AuthPrincipal): Promise<boolean> {
    if (studentId === caller.id) return true;
    const held = new Set(caller.permissions);
    if (held.has(MANAGE_DIPLOMA_ENROLLMENTS_PERMISSION) || held.has(MANAGE_DIPLOMAS_PERMISSION) || held.has(MANAGE_BATCHES_PERMISSION)) return true;
    if (seesChildren(caller.roles)) {
      const link = await this.prisma.db.guardianStudent.findFirst({
        where: { guardianUserId: caller.id, studentUserId: studentId, student: { deletedAt: null } },
        select: { studentUserId: true },
      });
      if (link) return true;
    }
    if (classIds.length === 0) return false;
    const teaches = await this.prisma.db.classTeacher.findFirst({ where: { classId: { in: [...classIds] }, teacherUserId: caller.id }, select: { classId: true } });
    return teaches !== null;
  }

  /** Self (while they hold a diploma enrollment) first, then each linked, not soft-deleted child of a guardian. */
  private async readableStudents(caller: AuthPrincipal): Promise<MyDiplomaStudentDto[]> {
    const owners: Prisma.UserWhereInput[] = [{ id: caller.id }];
    if (seesChildren(caller.roles)) owners.push({ deletedAt: null, guardians: { some: { guardianUserId: caller.id } } });
    const rows = await this.prisma.db.user.findMany({
      where: { OR: owners, diplomaEnrollments: { some: { status: { in: [...SHOWN_STATUSES] } } } },
      select: { id: true, fullName: true, displayName: true },
    });
    const students = rows
      .map((row) => ({ ...row, relation: relationOf(row.id, caller.id) }))
      .sort((a, b) => Number(a.relation === 'child') - Number(b.relation === 'child') || a.fullName.localeCompare(b.fullName, 'ar') || a.id.localeCompare(b.id));
    // A student without any diploma still opens the page as themselves (the catalog is one click away).
    if (caller.roles.includes('student') && !students.some((row) => row.id === caller.id)) {
      const self = await this.prisma.db.user.findUnique({ where: { id: caller.id }, select: { id: true, fullName: true, displayName: true } });
      if (self) students.unshift({ ...self, relation: 'self' });
    }
    return students;
  }

  private async toStanding(db: Db, standing: Standing, caller: AuthPrincipal): Promise<DiplomaStandingDto> {
    const row = standing.row;
    const teacherOf = new Map(row.batch.classes.map((link) => [link.courseId, toTeacherRef(link.class.teachers[0]?.teacher)]));
    const courses = courseLines(standing).map((line) => ({ ...line, teacher: teacherOf.get(line.courseId) ?? null }));
    const band = await this.progress.band(db, standing.average);
    const certificate = row.certificates[0];
    const diploma: StandingDiploma = standing.diploma;
    return {
      id: row.id,
      diploma: toDiplomaRef(diploma),
      coverImageUrl: diploma.coverImageUrl,
      sequential: diploma.sequential,
      batch: toBatchRef(row.batch),
      student: toRosterStudentDto(row.student, rosterProjectionOf(caller)),
      status: row.status,
      courses,
      passed: courses.filter((line) => line.state === 'passed').length,
      average: standing.average,
      label: band?.label ?? null,
      letter: band?.letter ?? null,
      invoice: row.status === 'pending' && row.invoice ? invoiceState(row.invoice) : null,
      certificate: certificate ? { id: certificate.id, serial: certificate.serial, status: certificate.status, issuedAt: certificate.issuedAt.toISOString() } : null,
      requestedAt: row.requestedAt.toISOString(),
      completedAt: row.completedAt?.toISOString() ?? null,
    };
  }

  private async toCatalog(rows: Prisma.DiplomaGetPayload<{ select: typeof DIPLOMA_SELECT }>[], caller: AuthPrincipal): Promise<CatalogDiplomaDto[]> {
    if (rows.length === 0) return [];
    const db = this.prisma.db;
    const ids = rows.map((row) => row.id);
    const [plans, batches, mine] = await Promise.all([
      feePlanRefs(db, rows.map((row) => row.enrollmentFeePlanId)),
      db.diplomaBatch.findMany({
        where: { diplomaId: { in: ids }, status: { in: ['open', 'running'] } },
        orderBy: [{ startsOn: 'asc' }, { id: 'asc' }],
        select: { id: true, diplomaId: true, code: true, name: true, startsOn: true, status: true, capacity: true },
      }),
      db.diplomaEnrollment.findMany({ where: { diplomaId: { in: ids }, studentUserId: caller.id, status: { in: ['pending', 'active'] } }, select: { id: true, diplomaId: true } }),
    ]);
    const counts = await batchCounts(db, batches.map((batch) => batch.id));
    const myOf = new Map(mine.map((row) => [row.diplomaId, row.id]));
    return rows.map((row) => ({
      id: row.id,
      code: row.code,
      name: text(row.name, row.code),
      description: row.description === null ? null : text(row.description),
      coverImageUrl: row.coverImageUrl,
      sequential: row.sequential,
      feePlan: row.enrollmentFeePlanId ? (plans.get(row.enrollmentFeePlanId) ?? null) : null,
      courses: toDiplomaCourses(row),
      batches: batches
        .filter((batch) => batch.diplomaId === row.id && batchEnrollable(batch.status as BatchStatus))
        .map((batch) => ({
          ...toBatchRef(batch),
          seatsLeft: batch.capacity === null ? null : Math.max(0, batch.capacity - (counts.get(batch.id)?.enrolled ?? 0)),
        })),
      myEnrollmentId: myOf.get(row.id) ?? null,
    }));
  }
}
