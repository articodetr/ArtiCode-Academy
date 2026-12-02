import { Injectable } from '@nestjs/common';
import type { AuthPrincipal } from '../auth/principal.js';
import { ROSTER_STUDENT_SELECT, rosterProjectionOf, toRosterStudentDto } from '../enrollments/roster-student.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { SectionFinalGradeDto, SectionResultRowDto, SectionResultsDto } from './school.dto.js';
import { schoolError } from './school.errors.js';
import { totalResults } from './school.policy.js';
import { CURRENT_MEMBER, SUBJECT_REF_SELECT, text, toSubjectRef } from './school.read.js';

interface StoredResult {
  status: 'scored' | 'absent' | 'excused';
  score: number | null;
  maxScore: number;
}

/**
 * MOD-21 — the results of a section for the office (`classes.manage` + `grades.read_all`): one row per student and
 * one cell per subject, with the exam results recorded or counted in that subject added up (an absence is 0, an
 * excused exam is left out) and the final grade its teacher fixed (MOD-09). A student who left the section stays in
 * the sheet while they hold a result or a final grade there. Computed on read from `exam_results` and
 * `final_grades`; nothing is stored and no read is audited. The weighted average of one subject is its gradebook
 * (API-126), which the subject's page shows.
 */
@Injectable()
export class SchoolResultsService {
  constructor(private readonly prisma: PrismaService) {}

  async section(sectionId: string, caller: AuthPrincipal): Promise<SectionResultsDto> {
    const db = this.prisma.db;
    const section = await db.schoolSection.findUnique({ where: { id: sectionId }, select: { id: true } });
    if (!section) throw schoolError.sectionNotFound(sectionId);

    const links = await db.sectionSubject.findMany({ where: { sectionId }, select: { id: true, classId: true, isActive: true, subject: { select: SUBJECT_REF_SELECT } } });
    links.sort((a, b) => Number(b.isActive) - Number(a.isActive) || a.subject.sortOrder - b.subject.sortOrder || a.id.localeCompare(b.id));
    const classIds = links.map((link) => link.classId);

    const members = await db.sectionStudent.findMany({ where: { sectionId, ...CURRENT_MEMBER }, select: { studentUserId: true } });
    const memberIds = new Set(members.map((member) => member.studentUserId));
    const results = await db.examResult.findMany({
      where: { exam: { classId: { in: classIds }, status: { not: 'draft' } } },
      select: { studentUserId: true, status: true, score: true, exam: { select: { classId: true, maxScore: true } } },
    });
    const finals = await db.finalGrade.findMany({
      where: { enrollment: { classId: { in: classIds } } },
      select: { percent: true, bandLabel: true, bandLetter: true, isPass: true, enrollment: { select: { classId: true, studentUserId: true } } },
    });

    const key = (classId: string, studentId: string) => `${classId}|${studentId}`;
    const resultsOf = new Map<string, StoredResult[]>();
    for (const row of results) {
      const at = key(row.exam.classId, row.studentUserId);
      const list = resultsOf.get(at) ?? [];
      list.push({ status: row.status, score: row.score === null ? null : row.score.toNumber(), maxScore: row.exam.maxScore.toNumber() });
      resultsOf.set(at, list);
    }
    const finalOf = new Map<string, SectionFinalGradeDto>(
      finals.map((row) => [
        key(row.enrollment.classId, row.enrollment.studentUserId),
        { percent: row.percent.toNumber(), label: text(row.bandLabel), letter: row.bandLetter, isPass: row.isPass },
      ]),
    );

    const studentIds = new Set([...memberIds, ...results.map((row) => row.studentUserId), ...finals.map((row) => row.enrollment.studentUserId)]);
    const students = await db.user.findMany({ where: { id: { in: [...studentIds] } }, select: ROSTER_STUDENT_SELECT });
    students.sort((a, b) => Number(memberIds.has(b.id)) - Number(memberIds.has(a.id)) || a.fullName.localeCompare(b.fullName, 'ar') || a.id.localeCompare(b.id));
    const view = rosterProjectionOf(caller);
    const rows: SectionResultRowDto[] = students.map((student) => ({
      student: toRosterStudentDto(student, view),
      isMember: memberIds.has(student.id),
      results: links.map((link) => ({
        sectionSubjectId: link.id,
        ...totalResults(resultsOf.get(key(link.classId, student.id)) ?? []),
        final: finalOf.get(key(link.classId, student.id)) ?? null,
      })),
    }));
    return { subjects: links.map((link) => ({ id: link.id, subject: toSubjectRef(link.subject), isActive: link.isActive })), students: rows };
  }
}
