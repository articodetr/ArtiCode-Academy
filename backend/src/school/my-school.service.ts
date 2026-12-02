import { Injectable } from '@nestjs/common';
import type { AuthPrincipal } from '../auth/principal.js';
import { buildCurriculum } from '../learning/learning.curriculum.js';
import { progressOf } from '../learning/learning.progress.js';
import { loadCurriculumRows, loadLessonStates, stateOf } from '../learning/learning.read.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { schoolTeacherWhere } from './school.access.js';
import { TAUGHT_SUBJECT } from './school.policy.js';
import type { MySchoolDto, MySchoolSubjectDto, TeachingSubjectListDto } from './school.dto.js';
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

  async mySchool(caller: AuthPrincipal): Promise<MySchoolDto> {
    const db = this.prisma.db;
    const membership = await db.sectionStudent.findFirst({
      where: { studentUserId: caller.id, leftAt: null },
      select: { joinedAt: true, section: { select: { id: true, name: true, isActive: true, grade: { select: { name: true, isActive: true } } } } },
    });
    if (!membership) return { section: null, subjects: [] };
    const { section } = membership;
    const isActive = section.isActive && section.grade.isActive;
    return {
      section: { id: section.id, name: text(section.name), gradeName: text(section.grade.name), isActive, joinedAt: membership.joinedAt.toISOString() },
      subjects: isActive ? await this.subjectsOf(section.id, caller.id) : [],
    };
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
