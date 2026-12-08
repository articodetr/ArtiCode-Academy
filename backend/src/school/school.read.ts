// MOD-21 — the shared reads of the school: the selects, the DTO mappers, the
// counts of a subject of a section, and the order of every school list.
import { readLocalizedText } from '../authorization/localized-text.js';
import type { LocalizedText } from '../authorization/localized-text.js';
import { ROSTER_STUDENT_SELECT, toRosterStudentDto } from '../enrollments/roster-student.js';
import type { Prisma } from '../generated/prisma/client.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import type { UsersProjection } from '../users/users.service.js';
import type {
  SchoolGradeRefDto,
  SchoolSectionDetailDto,
  SchoolSectionDto,
  SchoolSectionRefDto,
  SchoolSubjectRefDto,
  SectionSubjectDto,
  SectionSubjectStatsDto,
} from './school.dto.js';
import { schoolError } from './school.errors.js';
import { isTaught } from './school.policy.js';

type Db = PrismaService['db'] | Prisma.TransactionClient;

export function text(value: Prisma.JsonValue, fallback = ''): LocalizedText {
  return readLocalizedText(value) ?? { ar: fallback };
}

export function optionalText(value: Prisma.JsonValue | null): LocalizedText | null {
  return value === null ? null : readLocalizedText(value);
}

/** A membership that counts: the student is in the section now and the account was not soft-deleted. */
export const CURRENT_MEMBER = { leftAt: null, status: 'active', student: { deletedAt: null } } as const satisfies Prisma.SectionStudentWhereInput;

const GRADE_REF_SELECT = { id: true, name: true, isActive: true, sortOrder: true } satisfies Prisma.SchoolGradeSelect;

export const SECTION_REF_SELECT = {
  id: true,
  name: true,
  isActive: true,
  grade: { select: GRADE_REF_SELECT },
} satisfies Prisma.SchoolSectionSelect;

type SectionRefRow = Prisma.SchoolSectionGetPayload<{ select: typeof SECTION_REF_SELECT }>;

export const SUBJECT_REF_SELECT = { id: true, code: true, name: true, description: true, sortOrder: true } satisfies Prisma.SubjectSelect;

type SubjectRefRow = Prisma.SubjectGetPayload<{ select: typeof SUBJECT_REF_SELECT }>;

function toGradeRef(row: { id: string; name: Prisma.JsonValue; isActive: boolean }): SchoolGradeRefDto {
  return { id: row.id, name: text(row.name), isActive: row.isActive };
}

export function toSectionRef(row: SectionRefRow): SchoolSectionRefDto {
  return { id: row.id, name: text(row.name), isActive: row.isActive, grade: toGradeRef(row.grade) };
}

export function toSubjectRef(row: SubjectRefRow): SchoolSubjectRefDto {
  return { id: row.id, code: row.code, name: text(row.name, row.code), description: optionalText(row.description) };
}

// --- The subjects of a section ------------------------------------------------

export const SECTION_SUBJECT_SELECT = {
  id: true,
  courseId: true,
  classId: true,
  isActive: true,
  createdAt: true,
  subject: { select: SUBJECT_REF_SELECT },
  section: { select: SECTION_REF_SELECT },
  class: {
    select: {
      status: true,
      teachers: { where: { role: 'lead' }, take: 1, select: { teacherUserId: true, teacher: { select: { fullName: true, displayName: true } } } },
    },
  },
} satisfies Prisma.SectionSubjectSelect;

export type SectionSubjectRow = Prisma.SectionSubjectGetPayload<{ select: typeof SECTION_SUBJECT_SELECT }>;

const NO_STATS: SectionSubjectStatsDto = { students: 0, lessons: 0, lessonsPublished: 0, exams: 0 };

function toSectionSubjectDto(row: SectionSubjectRow, stats: ReadonlyMap<string, SectionSubjectStatsDto>): SectionSubjectDto {
  const lead = row.class.teachers[0];
  return {
    id: row.id,
    subject: toSubjectRef(row.subject),
    section: toSectionRef(row.section),
    isActive: row.isActive,
    isTaught: isTaught(row, row.section, row.section.grade),
    teacher: lead ? { userId: lead.teacherUserId, fullName: lead.teacher.fullName, displayName: lead.teacher.displayName } : null,
    courseId: row.courseId,
    classId: row.classId,
    classStatus: row.class.status,
    stats: stats.get(row.id) ?? NO_STATS,
    createdAt: row.createdAt.toISOString(),
  };
}

function compareNames(a: Prisma.JsonValue, b: Prisma.JsonValue): number {
  return text(a).ar.localeCompare(text(b).ar, 'ar', { numeric: true });
}

/** Grade order, then the section's Arabic name, then the order of the subjects list. */
export function compareSectionSubjects(a: Pick<SectionSubjectRow, 'id' | 'section' | 'subject'>, b: Pick<SectionSubjectRow, 'id' | 'section' | 'subject'>): number {
  return (
    a.section.grade.sortOrder - b.section.grade.sortOrder ||
    compareNames(a.section.name, b.section.name) ||
    a.section.id.localeCompare(b.section.id) ||
    a.subject.sortOrder - b.subject.sortOrder ||
    a.id.localeCompare(b.id)
  );
}

/** The counts of each subject of a section, from its class and its course: one grouped query per count. */
async function statsOf(db: Db, rows: ReadonlyArray<{ id: string; classId: string; courseId: string }>): Promise<Map<string, SectionSubjectStatsDto>> {
  if (rows.length === 0) return new Map();
  const classIds = rows.map((row) => row.classId);
  const courseIds = rows.map((row) => row.courseId);
  const students = await db.enrollment.groupBy({ by: ['classId'], where: { classId: { in: classIds }, status: 'active' }, _count: { _all: true } });
  const lessons = await db.courseSyllabusItem.groupBy({ by: ['courseId', 'isPublished'], where: { courseId: { in: courseIds } }, _count: { _all: true } });
  const exams = await db.exam.groupBy({ by: ['classId'], where: { classId: { in: classIds } }, _count: { _all: true } });
  const studentsBy = new Map(students.map((row) => [row.classId, row._count._all]));
  const examsBy = new Map(exams.map((row) => [row.classId, row._count._all]));
  const lessonCount = (courseId: string, published: boolean) => lessons.find((row) => row.courseId === courseId && row.isPublished === published)?._count._all ?? 0;
  return new Map(
    rows.map((row) => {
      const lessonsPublished = lessonCount(row.courseId, true);
      return [
        row.id,
        {
          students: studentsBy.get(row.classId) ?? 0,
          lessons: lessonsPublished + lessonCount(row.courseId, false),
          lessonsPublished,
          exams: examsBy.get(row.classId) ?? 0,
        },
      ];
    }),
  );
}

export async function readSectionSubjects(db: Db, where: Prisma.SectionSubjectWhereInput): Promise<SectionSubjectDto[]> {
  const rows = await db.sectionSubject.findMany({ where, select: SECTION_SUBJECT_SELECT });
  rows.sort(compareSectionSubjects);
  const stats = await statsOf(db, rows);
  return rows.map((row) => toSectionSubjectDto(row, stats));
}

// --- Sections -------------------------------------------------------------------

export const SECTION_SELECT = {
  ...SECTION_REF_SELECT,
  createdAt: true,
  updatedAt: true,
  _count: { select: { members: { where: CURRENT_MEMBER } } },
  subjects: { where: { isActive: true }, select: { class: { select: { teachers: { where: { role: 'lead' }, take: 1, select: { teacherUserId: true } } } } } },
} satisfies Prisma.SchoolSectionSelect;

type SectionRow = Prisma.SchoolSectionGetPayload<{ select: typeof SECTION_SELECT }>;

export function toSectionDto(row: SectionRow): SchoolSectionDto {
  const teachers = new Set(row.subjects.flatMap((link) => link.class.teachers.map((teacher) => teacher.teacherUserId)));
  return {
    ...toSectionRef(row),
    counts: { students: row._count.members, subjects: row.subjects.length, teachers: teachers.size },
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/** Grade order, then the Arabic name («الشعبة أ» before «الشعبة ب»), then creation. */
export function compareSections(a: SectionRefRow, b: SectionRefRow): number {
  return a.grade.sortOrder - b.grade.sortOrder || compareNames(a.name, b.name) || a.id.localeCompare(b.id);
}

/** One section with its subjects (the active ones first) and its current students (by name). */
export async function readSectionDetail(db: Db, sectionId: string, view: UsersProjection): Promise<SchoolSectionDetailDto> {
  const row = await db.schoolSection.findUnique({ where: { id: sectionId }, select: SECTION_SELECT });
  if (!row) throw schoolError.sectionNotFound(sectionId);
  const subjects = await readSectionSubjects(db, { sectionId });
  const members = await db.sectionStudent.findMany({
    where: { sectionId, ...CURRENT_MEMBER },
    select: { id: true, joinedAt: true, student: { select: ROSTER_STUDENT_SELECT } },
  });
  members.sort((a, b) => a.student.fullName.localeCompare(b.student.fullName, 'ar') || a.id.localeCompare(b.id));
  return {
    ...toSectionDto(row),
    subjects: [...subjects.filter((subject) => subject.isActive), ...subjects.filter((subject) => !subject.isActive)],
    students: members.map((member) => ({ joinedAt: member.joinedAt.toISOString(), student: toRosterStudentDto(member.student, view) })),
  };
}
