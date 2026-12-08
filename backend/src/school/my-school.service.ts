import { Injectable } from '@nestjs/common';
import type { AuthPrincipal } from '../auth/principal.js';
import { relationOf, seesChildren } from '../enrollments/my-classes.policy.js';
import type { Prisma } from '../generated/prisma/client.js';
import { buildCurriculum } from '../learning/learning.curriculum.js';
import { progressOf } from '../learning/learning.progress.js';
import { loadCurriculumRows, loadLessonStates, stateOf } from '../learning/learning.read.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { schoolTeacherWhere } from './school.access.js';
import { TAUGHT_SUBJECT } from './school.policy.js';
import type { MySchoolDto, MySchoolStudentDto, MySchoolSubjectDto, TeachingSubjectListDto } from './school.dto.js';
import { invoiceState } from './school-years.service.js';
import { compareSectionSubjects, readSectionSubjects, SECTION_SUBJECT_SELECT, text, toSubjectRef } from './school.read.js';

/**
 * MOD-21 — the two «mine» reads of the school, by ownership and without a permission key:
 *
 * - «مدرستي» (GET /api/me/school): the caller's current section and grade and the subjects taught in it — each with
 *   its lead teacher by name, the course whose lessons they open (MOD-20, through their own enrollment) and the
 *   class that narrows «my exams» and «my grades», its published lessons and exams, and the caller's own progress
 *   (MOD-20's computation). Never another student, a contact field or anything of another section.
 * - «موادي الدراسية» (GET /api/me/school/teaching): the subjects taught now whose class the caller teaches (lead or
 *   assistant), with their counts. Teaching itself goes through the class (/api/classes/:id …, its exams, its
 *   gradebook) and the curriculum of the course (API-226..228).
 */
@Injectable()
export class MySchoolService {
  constructor(private readonly prisma: PrismaService) {}

  async mySchool(caller: AuthPrincipal, studentId?: string): Promise<MySchoolDto> {
    const db = this.prisma.db;
    const students = await this.readableStudents(caller);
    const student = studentId === undefined ? (students[0] ?? null) : (students.find((row) => row.id === studentId) ?? null);
    if (!student) return { students, student: null, section: null, subjects: [] };
    const membership = await db.sectionStudent.findFirst({
      where: { studentUserId: student.id, leftAt: null },
      select: {
        joinedAt: true,
        status: true,
        invoice: { select: { id: true, number: true, status: true, totalAmount: true, paidAmount: true, currency: true } },
        section: { select: { id: true, name: true, isActive: true, grade: { select: { name: true, isActive: true } } } },
      },
    });
    if (!membership) return { students, student, section: null, subjects: [] };
    const { section } = membership;
    const isActive = section.isActive && section.grade.isActive;
    // TSK-097 (D-R225): a waiting student sees the notice and what they owe, nothing of the new grade.
    const waiting = membership.status === 'waiting';
    const invoice = waiting && membership.invoice ? invoiceState(membership.invoice) : null;
    return {
      students,
      student,
      section: {
        id: section.id,
        name: text(section.name),
        gradeName: text(section.grade.name),
        isActive,
        joinedAt: membership.joinedAt.toISOString(),
        status: membership.status,
        payment: invoice
          ? { number: invoice.number, paymentState: invoice.paymentState, total: invoice.total, paid: invoice.paid, balance: invoice.balance, currency: invoice.currency }
          : null,
      },
      subjects: isActive && !waiting ? await this.subjectsOf(section.id, student.id) : [],
    };
  }

  /**
   * Whose school the caller may read: themselves while they have an open section, and — while they hold the
   * `guardian` role (links alone grant nothing, the API-060 rule) — each linked, not soft-deleted child with an open
   * section. Self first, then by name. Read-only: a guardian sees the child's subjects, teachers by name and progress;
   * the lessons themselves stay the student's (API-229..234 are by the caller's own enrollment).
   */
  private async readableStudents(caller: AuthPrincipal): Promise<MySchoolStudentDto[]> {
    const owners: Prisma.UserWhereInput[] = [{ id: caller.id }];
    if (seesChildren(caller.roles)) owners.push({ deletedAt: null, guardians: { some: { guardianUserId: caller.id } } });
    const rows = await this.prisma.db.user.findMany({
      where: { OR: owners, sectionMemberships: { some: { leftAt: null } } },
      select: { id: true, fullName: true, displayName: true },
    });
    return rows
      .map((row) => ({ ...row, relation: relationOf(row.id, caller.id) }))
      .sort((a, b) => Number(a.relation === 'child') - Number(b.relation === 'child') || a.fullName.localeCompare(b.fullName, 'ar') || a.id.localeCompare(b.id));
  }

  private async subjectsOf(sectionId: string, studentId: string): Promise<MySchoolSubjectDto[]> {
    const db = this.prisma.db;
    const rows = await db.sectionSubject.findMany({
      where: { sectionId, isActive: true, class: { enrollments: { some: { studentUserId: studentId, status: 'active' } } } },
      select: SECTION_SUBJECT_SELECT,
    });
    if (rows.length === 0) return [];
    rows.sort(compareSectionSubjects);
    const courseIds = rows.map((row) => row.courseId);
    const curricula = await loadCurriculumRows(db, courseIds);
    const items = [...curricula.values()].flatMap((curriculum) => curriculum.items);
    const states = await loadLessonStates(db, [studentId], courseIds, items);
    const exams = await db.exam.groupBy({
      by: ['classId'],
      where: { classId: { in: rows.map((row) => row.classId) }, status: { in: ['scheduled', 'published'] } },
      _count: { _all: true },
    });
    const examsOf = new Map(exams.map((row) => [row.classId, row._count._all]));
    return rows.map((row) => {
      const curriculum = curricula.get(row.courseId) ?? { sections: [], items: [] };
      const published = buildCurriculum(curriculum.sections, curriculum.items, { learner: true }).flatMap((group) => group.items);
      const progress = progressOf(published, new Map(published.map((item) => [item.id, stateOf(states, studentId, item.id)])));
      const lead = row.class.teachers[0];
      return {
        id: row.id,
        subject: toSubjectRef(row.subject),
        teacher: lead ? { fullName: lead.teacher.fullName, displayName: lead.teacher.displayName } : null,
        courseId: row.courseId,
        classId: row.classId,
        lessonsPublished: published.length,
        exams: examsOf.get(row.classId) ?? 0,
        progress: { percent: progress.percent, completed: progress.completedRequired, required: progress.required },
      };
    });
  }

  async teaching(caller: AuthPrincipal): Promise<TeachingSubjectListDto> {
    const items = await readSectionSubjects(this.prisma.db, {
      ...TAUGHT_SUBJECT,
      class: schoolTeacherWhere(caller.id),
    });
    return { items };
  }
}
