// MOD-21 — the questions other modules ask about the school, as plain database
// helpers (no Nest provider, so the courses, classes, enrollments, learning and
// certificates modules use them without importing SchoolModule).
import type { Prisma } from '../generated/prisma/client.js';
import { TEACHER_ROLE_KEY } from '../classes/classes.policy.js';
import { diplomaError } from '../diplomas/diplomas.errors.js';
import { TAUGHT_SUBJECT } from './school.policy.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { schoolError } from './school.errors.js';

type Db = PrismaService['db'] | Prisma.TransactionClient;

/** True when the course is the hidden curriculum of a subject of a school section. */
export async function isSchoolCourse(db: Db, courseId: string): Promise<boolean> {
  return (await db.sectionSubject.findUnique({ where: { courseId }, select: { id: true } })) !== null;
}

/** True when the class teaches a subject of a school section, now or in a closed school year (TSK-097). */
export async function isSchoolClass(db: Db, classId: string): Promise<boolean> {
  if ((await db.sectionSubject.findUnique({ where: { classId }, select: { id: true } })) !== null) return true;
  return (await db.schoolYearClass.findUnique({ where: { classId }, select: { classId: true } })) !== null;
}

/** 409 managed_by_school when the course belongs to the school (its name, state, price and deletion are the school's). */
export async function assertNotSchoolCourse(db: Db, courseId: string): Promise<void> {
  if (await isSchoolCourse(db, courseId)) throw schoolError.managedBySchool('course', courseId);
}

/** 409 managed_by_school when the class belongs to the school (its name, state, deletion and enrollments are the school's). */
export async function assertNotSchoolClass(db: Db, classId: string): Promise<void> {
  if (await isSchoolClass(db, classId)) throw schoolError.managedBySchool('class', classId);
}

/**
 * TSK-098: 409 managed_by_diploma when the class is a course class of a diploma batch — its name, state, teacher and
 * students are the diploma's (the diploma pages, API-391..API-398). Called next to assertNotSchoolClass().
 */
export async function assertNotDiplomaClass(db: Db, classId: string): Promise<void> {
  const link = await db.diplomaBatchClass.findUnique({ where: { classId }, select: { classId: true } });
  if (link) throw diplomaError.managedByDiploma(classId);
}

/**
 * Classes this user teaches and may still teach: an assignment outlives the `teacher` role (PUT /api/users/:id/roles
 * never touches it), and the school pages and the curriculum ask for no teacher's key, so they ask for the role.
 */
export function schoolTeacherWhere(userId: string): Prisma.ClassWhereInput {
  return { teachers: { some: { teacherUserId: userId, teacher: { roles: { some: { role: { key: TEACHER_ROLE_KEY } } } } } } };
}

/**
 * The teacher of a school subject writes its curriculum (API-227/228) without `courses.manage`: true when the caller
 * teaches (lead or assistant) the class of a section subject of this very course, and that subject is taught now —
 * it, its section and its grade are active.
 */
export async function teachesSchoolCourse(db: Db, userId: string, courseId: string): Promise<boolean> {
  const row = await db.sectionSubject.findFirst({
    where: {
      ...TAUGHT_SUBJECT,
      courseId,
      class: schoolTeacherWhere(userId),
    },
    select: { id: true },
  });
  return row !== null;
}
