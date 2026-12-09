// MOD-21 — the pure rules of the school structure (grades → sections →
// subjects), unit-tested in school.policy.spec.ts. Types only, no framework.
//
// Permissions (no new key — the catalog already covers the school):
//   - `classes.manage`          builds and reads the structure: grades, sections, the subjects of a section;
//   - `classes.teachers.assign` gives a subject of a section its teacher or changes it;
//   - `enrollments.manage`      places students in sections, transfers and removes them;
//   - `grades.read_all`         (with `classes.manage`) reads the results of a section.
//   The seeded `academy_admin` holds them all, `staff` the first and the third. A teacher holds neither of the
//   first three: they read their own subjects by ownership (class_teachers) and teach through the class of each
//   subject; a student reads their own section by ownership (an open section_students row).
//
// State: a subject of a section is taught while it, its section and its grade are all active. Otherwise its class
// is `completed` (read-only for the teacher, its records kept) and it leaves the teachers' and the students' school
// pages; activating everything again brings it back with its content, exams and grades. An inactive grade or
// section takes no new section, student or subject.
import type { LocalizedText } from '../authorization/localized-text.js';
import type { Prisma } from '../generated/prisma/client.js';

export const MANAGE_SCHOOL_PERMISSION = 'classes.manage';
export const ASSIGN_SCHOOL_TEACHERS_PERMISSION = 'classes.teachers.assign';
export const MANAGE_SCHOOL_STUDENTS_PERMISSION = 'enrollments.manage';
export const READ_SCHOOL_RESULTS_PERMISSION = 'grades.read_all';

/** Students placed or transferred in one request. */
export const SCHOOL_STUDENTS_BATCH_MAX = 200;
/** Subjects given to a section when it is created. */
export const SCHOOL_SECTION_SUBJECTS_MAX = 50;
/** The seat count of a section subject's class — a section is not limited by seats (the smallint maximum). */
export const SCHOOL_CLASS_CAPACITY = 32767;
/** The prefix of the codes of the hidden courses and classes. */
export const SCHOOL_CODE_PREFIX = 'SCH-';

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CODE_LENGTH = 10;

/** `SCH-` + ten characters from an unambiguous alphabet of 32 (50 bits) — the code of a hidden course and its class. */
export function schoolCode(randomBytes: (size: number) => Uint8Array): string {
  let code = SCHOOL_CODE_PREFIX;
  for (const byte of randomBytes(CODE_LENGTH)) code += CODE_ALPHABET[byte % CODE_ALPHABET.length];
  return code;
}

function joinLocale(parts: readonly LocalizedText[], locale: 'en' | 'tr'): string | undefined {
  if (!parts.every((part) => typeof part[locale] === 'string' && part[locale] !== '')) return undefined;
  return parts.map((part) => part[locale] as string).join(' — ');
}

/**
 * The name of the hidden course and class of a subject of a section: «القرآن الكريم — الصف الأول — الشعبة أ».
 * English and Turkish only when all three parts carry that locale. It is what every list that shows the class reads
 * (exams, sessions, the timetable, the gradebook), so a teacher of two sections tells them apart.
 */
export function sectionSubjectName(subject: LocalizedText, grade: LocalizedText, section: LocalizedText): LocalizedText {
  const parts = [subject, grade, section];
  const name: LocalizedText = { ar: parts.map((part) => part.ar).join(' — ') };
  const en = joinLocale(parts, 'en');
  if (en !== undefined) name.en = en;
  const tr = joinLocale(parts, 'tr');
  if (tr !== undefined) name.tr = tr;
  return name;
}

/** A subject of a section is taught while it, its section and its grade are all active. */
export function isTaught(link: { isActive: boolean }, section: { isActive: boolean }, grade: { isActive: boolean }): boolean {
  return link.isActive && section.isActive && grade.isActive;
}

/** Distinct ids in first-seen order (a batch that names an id twice is the same as once). */
export function distinct(ids: readonly string[]): string[] {
  return [...new Set(ids)];
}

/** What a subject of a section holds; deleting it needs every count to be zero (deactivate it otherwise). */
export interface SectionSubjectRecords {
  /** Curriculum levels and lessons (MOD-20), class sessions (MOD-06) and weekly slots (MOD-07). */
  lessons: number;
  exams: number;
  assignments: number;
  /** Final grades and certificates. */
  grades: number;
  /** Invoices of its enrollments and fee plans that price it (MOD-11). */
  finance: number;
  /** Learners' progress rows. */
  progress: number;
}

export function hasRecords(records: SectionSubjectRecords): boolean {
  return Object.values(records).some((count) => count > 0);
}

/** One student's counted results in one subject: what they scored out of the marks of the exams that count. */
export interface ResultTotals {
  exams: number;
  score: number;
  maxScore: number;
  percent: number | null;
}

/**
 * The exam results of one student in one subject, added up: a scored result counts its score, an absence counts 0
 * and an excused exam is left out (the gradebook's own reading — D-R45). Half-up to two decimals.
 */
export function totalResults(results: ReadonlyArray<{ status: 'scored' | 'absent' | 'excused'; score: number | null; maxScore: number }>): ResultTotals {
  const counted = results.filter((result) => result.status !== 'excused');
  const round = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;
  const score = round(counted.reduce((sum, result) => sum + (result.status === 'scored' ? (result.score ?? 0) : 0), 0));
  const maxScore = round(counted.reduce((sum, result) => sum + result.maxScore, 0));
  return { exams: counted.length, score, maxScore, percent: maxScore > 0 ? round((score * 100) / maxScore) : null };
}

// --- Keeping the school apart from the courses ---------------------------------
// A hidden course or class is reached through its section subject; these filters keep it out of the catalogs, the
// office's course list and «دوراتي».

/** Courses that are not the hidden curriculum of a section subject. */
export const NOT_SCHOOL_COURSE = { sectionSubject: { is: null } } as const satisfies Prisma.CourseWhereInput;
/** Classes that do not teach a section subject, now or in a closed school year (TSK-097, D-R223). */
export const NOT_SCHOOL_CLASS = { sectionSubjects: { none: {} }, schoolYears: { none: {} } } as const satisfies Prisma.ClassWhereInput;
/** Classes that teach a section subject, now or in a closed school year. */
export const SCHOOL_CLASS = { OR: [{ sectionSubjects: { some: {} } }, { schoolYears: { some: {} } }] } as const satisfies Prisma.ClassWhereInput;

/** A subject of a section that is taught now (isTaught() as a filter). */
export const TAUGHT_SUBJECT = { isActive: true, section: { isActive: true, grade: { isActive: true } } } as const satisfies Prisma.SectionSubjectWhereInput;

/**
 * Classes their teachers and students may open: every class of a course, and a school class only while its subject is
 * taught. The one rule behind «a deactivated subject is hidden»: the teacher's visibility (D-R16) and the learner's
 * access (D-R132) both add it, so the API refuses what the pages hide. The office (`classes.manage`) is not bound by
 * it, and the students' own results stay in «my exams» and «my grades».
 */
export const OPEN_CLASS: Prisma.ClassWhereInput = { OR: [NOT_SCHOOL_CLASS, { sectionSubjects: { some: TAUGHT_SUBJECT } }] };

/** The classes a teacher reaches (lead or assistant). */
export function taughtClassWhere(userId: string): Prisma.ClassWhereInput {
  return { AND: [{ teachers: { some: { teacherUserId: userId } } }, OPEN_CLASS] };
}

/** The same rule on the teacher's own assignment rows. */
export function teachingRowWhere(userId: string): Prisma.ClassTeacherWhereInput {
  return { teacherUserId: userId, class: OPEN_CLASS };
}

/** Which classes a list returns: the courses' alone, the school's alone, or both (the default). */
export const SCHOOL_SCOPES = ['include', 'exclude', 'only'] as const;
export type SchoolScope = (typeof SCHOOL_SCOPES)[number];

/** Classes that are not a course class of a diploma batch (TSK-098 — they belong to «My diplomas»). */
export const NOT_DIPLOMA_CLASS = { diplomaBatchClasses: { none: {} } } as const satisfies Prisma.ClassWhereInput;

/** `exclude` = the course classes alone: neither the school's nor a diploma batch's (TSK-098). */
export function classScopeWhere(scope: SchoolScope | undefined): Prisma.ClassWhereInput {
  if (scope === 'only') return SCHOOL_CLASS;
  if (scope === 'exclude') return { AND: [NOT_SCHOOL_CLASS, NOT_DIPLOMA_CLASS] };
  return {};
}

/**
 * The courses a caller without `courses.manage` may read by id (API-043/048): every course that is not the school's,
 * and a hidden course only for a teacher (who still holds that role) of its class while it is taught — its lesson titles are that section's content, so another
 * section's teacher or student gets 404. Its students read it through MOD-20 (API-230), by their enrollment.
 */
export function readableCourseWhere(userId: string): Prisma.CourseWhereInput {
  const teacher: Prisma.ClassWhereInput = { teachers: { some: { teacherUserId: userId, teacher: { roles: { some: { role: { key: 'teacher' } } } } } } };
  return { OR: [NOT_SCHOOL_COURSE, { classes: { some: { AND: [teacher, OPEN_CLASS] } } }] };
}
