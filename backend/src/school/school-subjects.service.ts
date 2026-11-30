import { Injectable } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { AuditService } from '../audit/audit.service.js';
import type { AuthPrincipal, RequestContext } from '../auth/principal.js';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { calendarDateIn } from '../schedule/schedule.time.js';
import { calendarDateToDate } from '../users/users.validation.js';
import type { AddSubjectDto, SectionSubjectDto, SetSectionSubjectTeacherDto, UpdateSectionSubjectDto } from './school.dto.js';
import { isUniqueViolation, violates } from './school.db.js';
import { schoolError } from './school.errors.js';
import { schoolTeacherWhere } from './school.access.js';
import { hasRecords, MANAGE_SCHOOL_PERMISSION, SCHOOL_CLASS_CAPACITY, schoolCode, sectionSubjectName, TAUGHT_SUBJECT } from './school.policy.js';
import type { SectionSubjectRecords } from './school.policy.js';
import { readSectionSubjects, text } from './school.read.js';
import { SCHOOL_AUDIT_ACTIONS, SCHOOL_ENTITY_TYPES } from './school.audit.js';
import { assertEligibleTeacher, currentMembers, enrollInClasses, lockClasses, lockGrade, lockSchoolNames, lockSection, lockSectionsOfGrade, syncTeaching } from './school.sync.js';
import type { LockedSection } from './school.sync.js';

type Tx = Prisma.TransactionClient;

/** A code is random; three tries make a clash with an existing course or class code practically impossible. */
const CODE_ATTEMPTS = 3;
/**
 * More than Prisma's default 5 s: adding a subject to a grade writes a course and a class for every section, and any
 * write here may wait for the locks of one that does.
 */
const SUBJECTS_TX = { maxWait: 10_000, timeout: 60_000 } as const;

/**
 * MOD-21 — the subjects of a section. Adding one (`classes.manage`) creates, in one transaction, the hidden course
 * that holds this section's own curriculum (published, free, kept out of every catalog and course list) and its
 * class (running from today in the academy's zone, no seat limit, closed to self-service), puts the teacher in as
 * its lead and enrolls every current student of the section. The teacher is changed with `classes.teachers.assign`:
 * the previous lead leaves the class at once, and everything they wrote stays. Deactivating a subject keeps every
 * record and activating it brings them back; a subject that holds no record at all can be deleted with its course
 * and class. Exactly one `school.subjects.*` event per effective write.
 */
@Injectable()
export class SchoolSubjectsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /** For a holder of `classes.manage`, or a teacher of its class while it is taught; anyone else gets 404. */
  async get(id: string, caller: AuthPrincipal): Promise<SectionSubjectDto> {
    const where: Prisma.SectionSubjectWhereInput = caller.permissions.includes(MANAGE_SCHOOL_PERMISSION)
      ? { id }
      : { ...TAUGHT_SUBJECT, id, class: schoolTeacherWhere(caller.id) };
    const [item] = await readSectionSubjects(this.prisma.db, where);
    if (!item) throw schoolError.sectionSubjectNotFound(id);
    return item;
  }

  async add(sectionId: string, input: AddSubjectDto, caller: AuthPrincipal, ctx: RequestContext): Promise<SectionSubjectDto> {
    const id = await this.retryingCodes(() =>
      this.prisma.db.$transaction(async (tx) => {
        await lockSchoolNames(tx);
        const section = await lockSection(tx, sectionId);
        if (!section) throw schoolError.sectionNotFound(sectionId);
        if (!section.isActive) throw schoolError.unitNotActive('section', sectionId);
        if (!section.grade.isActive) throw schoolError.unitNotActive('grade', section.grade.id);
        const created = await this.addTo(tx, section, input.subjectId, input.teacherUserId ?? null, caller.id);
        await this.audit.record(
          {
            action: SCHOOL_AUDIT_ACTIONS.subjectAdded,
            actorUserId: caller.id,
            entityType: SCHOOL_ENTITY_TYPES.sectionSubject,
            entityId: created.id,
            metadata: { sectionId, subjectId: input.subjectId, classId: created.classId, teacherUserId: input.teacherUserId ?? null, enrolled: created.enrolled },
            ...ctx,
          },
          tx,
        );
        return created.id;
      }, SUBJECTS_TX),
    ).catch(async (error: unknown) => {
      // Two requests adding the same subject at once: the unique answers the second like the friendly check.
      if (!violates(error, 'uq_section_subjects_section_subject')) throw error;
      const linked = await this.prisma.db.sectionSubject.findFirst({ where: { sectionId, subjectId: input.subjectId }, select: { id: true } });
      throw schoolError.subjectAlreadyLinked(linked?.id ?? '');
    });
    return this.get(id, caller);
  }

  /** Adds a subject to every active section of an active grade that does not have it yet — one event for the write. */
  async addToGrade(gradeId: string, input: AddSubjectDto, caller: AuthPrincipal, ctx: RequestContext): Promise<{ added: number; skipped: number }> {
    return this.retryingCodes(() =>
      this.prisma.db.$transaction(async (tx) => {
        await lockSchoolNames(tx);
        const grade = await lockGrade(tx, gradeId);
        if (!grade) throw schoolError.gradeNotFound(gradeId);
        if (!grade.isActive) throw schoolError.unitNotActive('grade', gradeId);
        const sections = (await lockSectionsOfGrade(tx, grade)).filter((section) => section.isActive);
        if (sections.length === 0) throw schoolError.gradeWithoutSections(gradeId);
        await this.usableSubject(tx, input.subjectId);
        if (input.teacherUserId !== undefined) await assertEligibleTeacher(tx, input.teacherUserId);
        const linked = await tx.sectionSubject.findMany({
          where: { subjectId: input.subjectId, sectionId: { in: sections.map((section) => section.id) } },
          select: { sectionId: true },
        });
        const has = new Set(linked.map((row) => row.sectionId));
        const missing = sections.filter((section) => !has.has(section.id));
        const sectionSubjectIds: string[] = [];
        for (const section of missing) sectionSubjectIds.push((await this.addTo(tx, section, input.subjectId, input.teacherUserId ?? null, caller.id)).id);
        if (missing.length > 0) {
          await this.audit.record(
            {
              action: SCHOOL_AUDIT_ACTIONS.gradeSubjectAdded,
              actorUserId: caller.id,
              entityType: SCHOOL_ENTITY_TYPES.grade,
              entityId: gradeId,
              metadata: { subjectId: input.subjectId, teacherUserId: input.teacherUserId ?? null, sectionSubjectIds, skipped: has.size },
              ...ctx,
            },
            tx,
          );
        }
        return { added: missing.length, skipped: has.size };
      }, SUBJECTS_TX),
    );
  }

  /**
   * Creates the hidden course, class and link of one subject in a locked, active section, with its teacher and its
   * current students. The caller holds the names lock and records the event.
   */
  async addTo(tx: Tx, section: LockedSection, subjectId: string, teacherUserId: string | null, actorId: string): Promise<{ id: string; classId: string; enrolled: number }> {
    const subject = await this.usableSubject(tx, subjectId);
    const linked = await tx.sectionSubject.findUnique({ where: { sectionId_subjectId: { sectionId: section.id, subjectId } }, select: { id: true } });
    if (linked) throw schoolError.subjectAlreadyLinked(linked.id);
    if (teacherUserId !== null) await assertEligibleTeacher(tx, teacherUserId);

    const name = sectionSubjectName(text(subject.name, subject.code), section.grade.name, section.name) as Prisma.InputJsonValue;
    const code = schoolCode((size) => randomBytes(size));
    const academy = await tx.academy.findFirst({ select: { timezone: true } });
    const startsOn = calendarDateToDate(calendarDateIn(academy?.timezone ?? 'UTC'));
    const course = await tx.course.create({ data: { code, name, status: 'published', subjectId, createdById: actorId }, select: { id: true } });
    const klass = await tx.class.create({
      data: { courseId: course.id, code, name, capacity: SCHOOL_CLASS_CAPACITY, status: 'running', startsOn, selfEnrollment: false, createdById: actorId },
      select: { id: true },
    });
    if (teacherUserId !== null) await tx.classTeacher.create({ data: { classId: klass.id, teacherUserId, role: 'lead', assignedById: actorId } });
    const created = await tx.sectionSubject.create({
      data: { sectionId: section.id, subjectId, courseId: course.id, classId: klass.id, createdById: actorId },
      select: { id: true },
    });
    const members = (await currentMembers(tx, [section.id])).get(section.id) ?? [];
    const enrolled = await enrollInClasses(tx, [klass.id], members, 'admin', actorId);
    return { id: created.id, classId: klass.id, enrolled };
  }

  /** Activates or deactivates the subject in its section; the same value again writes and records nothing. */
  async update(id: string, input: UpdateSectionSubjectDto, caller: AuthPrincipal, ctx: RequestContext): Promise<SectionSubjectDto> {
    await this.prisma.db.$transaction(async (tx) => {
      if (input.isActive) await lockSchoolNames(tx);
      const { section, link } = await this.lockLink(tx, id);
      if (link.isActive === input.isActive) return;
      if (input.isActive) await this.usableSubject(tx, link.subjectId);
      await tx.sectionSubject.update({ where: { id }, data: { isActive: input.isActive }, select: { id: true } });
      const synced = await syncTeaching(
        tx,
        [{ classId: link.classId, sectionId: section.id, isActive: input.isActive }],
        new Map([[section.id, section]]),
        caller.id,
      );
      await this.audit.record(
        {
          action: SCHOOL_AUDIT_ACTIONS.subjectUpdated,
          actorUserId: caller.id,
          entityType: SCHOOL_ENTITY_TYPES.sectionSubject,
          entityId: id,
          metadata: { sectionId: section.id, classId: link.classId, isActive: input.isActive, ...synced },
          ...ctx,
        },
        tx,
      );
    }, SUBJECTS_TX);
    return this.get(id, caller);
  }

  /**
   * The new lead teacher of the subject's class (null = none). The previous lead leaves the class and loses access at
   * once (their weekly slots fall back to the class lead, as in MOD-05-T03); the lessons, exams, grades and marks
   * they wrote stay, and the new teacher continues with them. A school class has no other teacher (API-056 refuses it).
   */
  async setTeacher(id: string, input: SetSectionSubjectTeacherDto, caller: AuthPrincipal, ctx: RequestContext): Promise<SectionSubjectDto> {
    await this.prisma.db.$transaction(async (tx) => {
      const { link } = await this.lockLink(tx, id);
      const classId = link.classId;
      await lockClasses(tx, [classId]);
      const teachers = await tx.classTeacher.findMany({ where: { classId }, select: { teacherUserId: true, role: true } });
      const lead = teachers.find((teacher) => teacher.role === 'lead')?.teacherUserId ?? null;
      const next = input.teacherUserId;
      if (lead === next) return;
      if (next !== null) await assertEligibleTeacher(tx, next);

      // The order the partial unique uq_class_teachers_lead (immediate) needs: the old lead goes first.
      let clearedSlots = 0;
      if (lead !== null) {
        await tx.classTeacher.delete({ where: { classId_teacherUserId: { classId, teacherUserId: lead } } });
        clearedSlots = (await tx.classSchedule.updateMany({ where: { classId, teacherUserId: lead }, data: { teacherUserId: null } })).count;
      }
      if (next !== null) {
        if (teachers.some((teacher) => teacher.teacherUserId === next)) {
          await tx.classTeacher.update({ where: { classId_teacherUserId: { classId, teacherUserId: next } }, data: { role: 'lead' }, select: { classId: true } });
        } else {
          await tx.classTeacher.create({ data: { classId, teacherUserId: next, role: 'lead', assignedById: caller.id } });
        }
      }
      await this.audit.record(
        {
          action: SCHOOL_AUDIT_ACTIONS.subjectTeacherChanged,
          actorUserId: caller.id,
          entityType: SCHOOL_ENTITY_TYPES.sectionSubject,
          entityId: id,
          metadata: { classId, from: lead, to: next, ...(clearedSlots > 0 ? { clearedSlots } : {}) },
          ...ctx,
        },
        tx,
      );
    }, SUBJECTS_TX);
    return this.getAny(id);
  }

  /**
   * Deletes a subject of a section that holds nothing: no curriculum level or lesson, session, weekly slot, exam,
   * assignment, final grade, certificate, invoice, fee plan or progress (409 section_subject_in_use { records }
   * otherwise — deactivate it): the delete would cascade to them. Its enrollments hold
   * no record then and go with its class and course; a question bank filed under the course stays with its author.
   */
  async remove(id: string, caller: AuthPrincipal, ctx: RequestContext): Promise<void> {
    await this.prisma.db.$transaction(async (tx) => {
      // A rename of the subject reads the names it rewrites under this lock: it must not meet this delete half-way.
      await lockSchoolNames(tx);
      const { section, link } = await this.lockLink(tx, id);
      const { classId, courseId } = link;
      // FOR UPDATE (a delete): a lesson, exam or enrollment being inserted holds FOR KEY SHARE on these rows.
      await tx.$queryRaw`SELECT id FROM courses WHERE id = ${courseId}::uuid FOR UPDATE`;
      await tx.$queryRaw`SELECT id FROM classes WHERE id = ${classId}::uuid FOR UPDATE`;
      const records = await this.recordsOf(tx, classId, courseId);
      if (hasRecords(records)) throw schoolError.sectionSubjectInUse(records);
      await tx.sectionSubject.delete({ where: { id }, select: { id: true } });
      await tx.enrollment.deleteMany({ where: { classId } });
      await tx.class.delete({ where: { id: classId }, select: { id: true } });
      await tx.course.delete({ where: { id: courseId }, select: { id: true } });
      await this.audit.record(
        {
          action: SCHOOL_AUDIT_ACTIONS.subjectRemoved,
          actorUserId: caller.id,
          entityType: SCHOOL_ENTITY_TYPES.sectionSubject,
          entityId: id,
          metadata: { sectionId: section.id, subjectId: link.subjectId, classId },
          ...ctx,
        },
        tx,
      );
    }, SUBJECTS_TX);
  }

  /** Runs a write that creates generated codes again when one clashed with an existing course or class code. */
  async retryingCodes<T>(write: () => Promise<T>): Promise<T> {
    for (let attempt = 1; ; attempt += 1) {
      try {
        return await write();
      } catch (error) {
        const clash = isUniqueViolation(error) && (violates(error, 'courses_code_key') || violates(error, 'classes_code_key'));
        if (!clash || attempt === CODE_ATTEMPTS) throw error;
      }
    }
  }

  private async getAny(id: string): Promise<SectionSubjectDto> {
    const [item] = await readSectionSubjects(this.prisma.db, { id });
    if (!item) throw schoolError.sectionSubjectNotFound(id);
    return item;
  }

  /** The link with its section locked; the link is read again after the lock, so a concurrent delete is seen. */
  private async lockLink(tx: Tx, id: string) {
    const found = await tx.sectionSubject.findUnique({ where: { id }, select: { sectionId: true } });
    const section = found ? await lockSection(tx, found.sectionId) : null;
    const link = section ? await tx.sectionSubject.findUnique({ where: { id }, select: { subjectId: true, classId: true, courseId: true, isActive: true } }) : null;
    if (!section || !link) throw schoolError.sectionSubjectNotFound(id);
    return { section, link };
  }

  private async usableSubject(tx: Tx, subjectId: string) {
    const subject = await tx.subject.findUnique({ where: { id: subjectId }, select: { code: true, name: true, isActive: true } });
    if (!subject) throw schoolError.subjectNotFound(subjectId);
    if (!subject.isActive) throw schoolError.subjectInactive(subjectId);
    return subject;
  }

  private async recordsOf(tx: Tx, classId: string, courseId: string): Promise<SectionSubjectRecords> {
    const curriculum = (await tx.courseSyllabusItem.count({ where: { courseId } })) + (await tx.courseSection.count({ where: { courseId } }));
    const sessions = await tx.lesson.count({ where: { classId } });
    const slots = await tx.classSchedule.count({ where: { classId } });
    const exams = await tx.exam.count({ where: { classId } });
    const assignments = await tx.assignment.count({ where: { classId } });
    const finalGrades = await tx.finalGrade.count({ where: { enrollment: { classId } } });
    const certificates = await tx.certificate.count({ where: { OR: [{ classId }, { courseId }] } });
    const invoices = await tx.invoice.count({ where: { enrollment: { classId } } });
    const feePlans = await tx.feePlan.count({ where: { OR: [{ classId }, { courseId }] } });
    const progress = await tx.learningProgress.count({ where: { courseId } });
    return { lessons: curriculum + sessions + slots, exams, assignments, grades: finalGrades + certificates, finance: invoices + feePlans, progress };
  }
}
