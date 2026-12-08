// MOD-21 — the locks of the school writes, and keeping the hidden classes in
// step with the structure, inside the caller's transaction.
//
// Lock order of every write: the names lock (only a write that names hidden
// courses and classes: a rename, a new subject of a section) → grade rows (id
// order) → section rows (id order) → class rows (id order). Placing students and linking subjects share the grade
// row (`FOR SHARE`) and lock the section (`FOR NO KEY UPDATE`); a change of the
// grade itself locks it (`FOR NO KEY UPDATE`) and waits for them. The class
// lock is the one every enrollment writer of MOD-05 takes first, so these
// writes and the class's own writes (final grades, exams) run one after the
// other.
//
// A member of a section is `active` in the class of every subject taught in
// it. Leaving the section withdraws them. A subject that stops being taught
// (it, its section or its grade deactivated) completes its class and its
// active enrollments; when it is taught again the class runs and the current
// members are active again. Nothing is ever deleted, so lessons, progress,
// attendance, exam results and final grades stay with what they belong to.
import { ELIGIBLE_USER_STATUSES, STUDENT_ROLE_KEY, TEACHER_ROLE_KEY } from '../classes/classes.policy.js';
import { classesError } from '../classes/classes.errors.js';
import { readLocalizedText, sameLocalizedText } from '../authorization/localized-text.js';
import type { LocalizedText } from '../authorization/localized-text.js';
import { Prisma } from '../generated/prisma/client.js';
import type { EnrollmentSource } from '../generated/prisma/client.js';
import { calendarDateIn } from '../schedule/schedule.time.js';
import { isTaught, sectionSubjectName } from './school.policy.js';

type Tx = Prisma.TransactionClient;

/** Rows per statement: a section's students × its subjects can pass PostgreSQL's 65,535 parameters. */
const ENROLLMENT_CHUNK = 1000;

/** Stored on the withdrawn enrollment; the office reads it in the student's enrollments. */
export const SCHOOL_WITHDRAWAL_REASONS = {
  transferred: 'نُقل الطالب إلى شعبة أخرى',
  removed: 'أُخرج الطالب من الشعبة',
  /** TSK-097: moved up to the next grade (by hand — a closing completes the classes instead). */
  promoted: 'رُفِّع الطالب إلى الصف التالي',
} as const;

/** Stored on a future session cancelled because its subject stopped being taught. */
const STOPPED_LESSON_REASON = 'أُوقفت المادة في الشعبة قبل موعد هذه الحصة';

function textOf(value: Prisma.JsonValue, fallback = ''): LocalizedText {
  return readLocalizedText(value) ?? { ar: fallback };
}

function uuidList(ids: readonly string[]): Prisma.Sql {
  return Prisma.join([...new Set(ids)].sort().map((id) => Prisma.sql`${id}::uuid`));
}

// ---------------------------------------------------------------------------
// Locks
// ---------------------------------------------------------------------------

/**
 * Taken FIRST by every write that composes the name of a hidden course and class — a rename of a grade, a section or
 * a subject, and adding a subject to a section. They run one after the other, so each reads the names the previous
 * one committed and none writes a stale name; it also holds a subject's state still while it is being added.
 */
export async function lockSchoolNames(tx: Tx): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('articode.school.names'))`;
}

export interface LockedGrade {
  id: string;
  name: LocalizedText;
  isActive: boolean;
}

export interface LockedSection {
  id: string;
  name: LocalizedText;
  isActive: boolean;
  grade: LockedGrade;
}

interface GradeRow {
  id: string;
  name: Prisma.JsonValue;
  is_active: boolean;
}

interface SectionRow extends GradeRow {
  grade_id: string;
}

/** Locks a grade for its own change; null for an unknown grade. */
export async function lockGrade(tx: Tx, gradeId: string): Promise<LockedGrade | null> {
  const rows = await tx.$queryRaw<GradeRow[]>`SELECT id, name, is_active FROM school_grades WHERE id = ${gradeId}::uuid FOR NO KEY UPDATE`;
  const row = rows[0];
  return row ? { id: row.id, name: textOf(row.name), isActive: row.is_active } : null;
}

/** Locks every section of a locked grade, in id order. */
export async function lockSectionsOfGrade(tx: Tx, grade: LockedGrade): Promise<LockedSection[]> {
  const rows = await tx.$queryRaw<SectionRow[]>`
    SELECT id, name, is_active, grade_id FROM school_sections WHERE grade_id = ${grade.id}::uuid ORDER BY id FOR NO KEY UPDATE`;
  return rows.map((row) => ({ id: row.id, name: textOf(row.name), isActive: row.is_active, grade }));
}

/**
 * Shares the grades of these sections, then locks the sections, both in id order: the grade is always taken before
 * the section, so this never waits in a cycle with lockGrade() + lockSectionsOfGrade(). A section never changes its
 * grade. Unknown ids are simply missing from the answer.
 */
export async function lockSections(tx: Tx, sectionIds: readonly string[]): Promise<Map<string, LockedSection>> {
  const locked = new Map<string, LockedSection>();
  const found = await tx.schoolSection.findMany({ where: { id: { in: [...sectionIds] } }, select: { id: true, gradeId: true } });
  if (found.length === 0) return locked;
  const grades = await tx.$queryRaw<GradeRow[]>`
    SELECT id, name, is_active FROM school_grades WHERE id IN (${uuidList(found.map((row) => row.gradeId))}) ORDER BY id FOR SHARE`;
  const gradeOf = new Map(grades.map((row) => [row.id, { id: row.id, name: textOf(row.name), isActive: row.is_active }]));
  const sections = await tx.$queryRaw<SectionRow[]>`
    SELECT id, name, is_active, grade_id FROM school_sections WHERE id IN (${uuidList(found.map((row) => row.id))}) ORDER BY id FOR NO KEY UPDATE`;
  for (const row of sections) {
    const grade = gradeOf.get(row.grade_id);
    if (grade) locked.set(row.id, { id: row.id, name: textOf(row.name), isActive: row.is_active, grade });
  }
  return locked;
}

export async function lockSection(tx: Tx, sectionId: string): Promise<LockedSection | null> {
  return (await lockSections(tx, [sectionId])).get(sectionId) ?? null;
}

/** Locks the class rows in id order (nothing for none). */
export async function lockClasses(tx: Tx, classIds: readonly string[]): Promise<void> {
  if (classIds.length === 0) return;
  await tx.$queryRaw`SELECT id FROM classes WHERE id IN (${uuidList(classIds)}) ORDER BY id FOR NO KEY UPDATE`;
}

// ---------------------------------------------------------------------------
// Enrollments
// ---------------------------------------------------------------------------

/**
 * Makes every student `active` in every class (the caller holds the class locks): a missing enrollment is created, a
 * withdrawn, completed or cancelled one is active again with its records, an active one is left alone. Returns how
 * many enrollments it created or brought back. A school course has no price, so this is never a MOD-19 request.
 * `source`: how the students join; `resume` = they never left — their subject is taught again — so an enrollment
 * brought back keeps its source and its dates.
 */
export async function enrollInClasses(
  tx: Tx,
  classIds: readonly string[],
  studentIds: readonly string[],
  source: Extract<EnrollmentSource, 'admin' | 'transfer'> | 'resume',
  actorId: string,
): Promise<number> {
  if (classIds.length === 0 || studentIds.length === 0) return 0;
  const joining = source === 'resume' ? null : source;
  const existing = await tx.enrollment.findMany({
    where: { classId: { in: [...classIds] }, studentUserId: { in: [...studentIds] } },
    select: { id: true, classId: true, studentUserId: true, status: true },
  });
  const byPair = new Map(existing.map((row) => [`${row.classId}:${row.studentUserId}`, row]));
  const now = new Date();
  const create: Prisma.EnrollmentCreateManyInput[] = [];
  const revive: string[] = [];
  for (const classId of classIds) {
    for (const studentUserId of studentIds) {
      const row = byPair.get(`${classId}:${studentUserId}`);
      if (!row) create.push({ classId, studentUserId, status: 'active', source: joining ?? 'admin', enrolledAt: now, activatedAt: now, createdById: actorId });
      else if (row.status !== 'active') revive.push(row.id);
    }
  }
  for (let at = 0; at < create.length; at += ENROLLMENT_CHUNK) await tx.enrollment.createMany({ data: create.slice(at, at + ENROLLMENT_CHUNK) });
  for (let at = 0; at < revive.length; at += ENROLLMENT_CHUNK) {
    await tx.enrollment.updateMany({
      where: { id: { in: revive.slice(at, at + ENROLLMENT_CHUNK) } },
      data: {
        status: 'active',
        ...(joining ? { source: joining, activatedAt: now } : {}),
        completedAt: null,
        withdrawnAt: null,
        withdrawalReason: null,
        requestedAt: null,
        rejectedAt: null,
        rejectedById: null,
        rejectionReason: null,
      },
    });
  }
  return create.length + revive.length;
}

/**
 * Withdraws the students from the classes (the caller holds the class locks): their active enrollments and the
 * completed ones of a subject that is not taught now — after leaving a section a student reads nothing of it.
 * Returns how many it withdrew.
 */
export async function withdrawFromClasses(tx: Tx, classIds: readonly string[], studentIds: readonly string[], reason: string): Promise<number> {
  if (classIds.length === 0 || studentIds.length === 0) return 0;
  const moved = await tx.enrollment.updateMany({
    where: { classId: { in: [...classIds] }, studentUserId: { in: [...studentIds] }, status: { in: ['active', 'completed'] } },
    data: { status: 'withdrawn', withdrawnAt: new Date(), withdrawalReason: reason },
  });
  return moved.count;
}

// ---------------------------------------------------------------------------
// Taught or not
// ---------------------------------------------------------------------------

/** A subject of a section with the state that decides whether it is taught. */
export interface SyncLink {
  classId: string;
  sectionId: string;
  isActive: boolean;
}

export interface SyncResult {
  /** Classes that stopped (completed) and that run again. */
  stopped: number;
  resumed: number;
}

/** The subjects of these sections, as syncTeaching() needs them. */
export async function linksOf(tx: Tx, sectionIds: readonly string[]): Promise<SyncLink[]> {
  if (sectionIds.length === 0) return [];
  return tx.sectionSubject.findMany({ where: { sectionId: { in: [...sectionIds] } }, select: { classId: true, sectionId: true, isActive: true } });
}

/**
 * Brings the hidden classes of these links in step with the structure (the caller holds the grade and section locks
 * and has already written the new states; `sections` carries them). A subject that is not taught: its class is
 * completed as MOD-05's `complete` does it — active enrollments completed, open weekly slots end today, sessions
 * still to come cancelled. A taught one: its class runs and the section's current members are active in it.
 */
export async function syncTeaching(tx: Tx, links: readonly SyncLink[], sections: ReadonlyMap<string, LockedSection>, actorId: string): Promise<SyncResult> {
  if (links.length === 0) return { stopped: 0, resumed: 0 };
  await lockClasses(
    tx,
    links.map((link) => link.classId),
  );
  const taught: SyncLink[] = [];
  const untaught: SyncLink[] = [];
  for (const link of links) {
    const section = sections.get(link.sectionId);
    if (section && isTaught(link, section, section.grade)) taught.push(link);
    else untaught.push(link);
  }
  const stopped = await stopClasses(
    tx,
    untaught.map((link) => link.classId),
  );
  const resumed = await resumeClasses(tx, taught, actorId);
  return { stopped, resumed };
}

/** Stored on a future session of a class whose school year closed (TSK-097). */
export const YEAR_CLOSED_LESSON_REASON = 'أُغلق العام الدراسي قبل موعد هذه الحصة';

/**
 * Completes classes as MOD-05's `complete` does: active enrollments completed, open weekly slots end today, sessions
 * still to come cancelled with `reason`. Returns how many classes it completed (those not already closed).
 */
export async function stopClasses(tx: Tx, classIds: readonly string[], reason: string = STOPPED_LESSON_REASON): Promise<number> {
  if (classIds.length === 0) return 0;
  const now = new Date();
  const stopped = await tx.class.updateMany({
    where: { id: { in: [...classIds] }, status: { in: ['planned', 'open', 'running'] } },
    data: { status: 'completed' },
  });
  await tx.enrollment.updateMany({ where: { classId: { in: [...classIds] }, status: 'active' }, data: { status: 'completed', completedAt: now } });
  const academy = await tx.academy.findFirst({ select: { timezone: true } });
  const today = calendarDateIn(academy?.timezone ?? 'UTC');
  await tx.$executeRaw`
    UPDATE class_schedules
    SET effective_to = GREATEST(${today}::date, effective_from)
    WHERE class_id IN (${uuidList(classIds)})
      AND (effective_to IS NULL OR effective_to > GREATEST(${today}::date, effective_from))`;
  await tx.lesson.updateMany({
    where: { classId: { in: [...classIds] }, status: 'scheduled', startsAt: { gt: now } },
    data: { status: 'cancelled', cancellationReason: reason },
  });
  return stopped.count;
}

async function resumeClasses(tx: Tx, links: readonly SyncLink[], actorId: string): Promise<number> {
  if (links.length === 0) return 0;
  const resumed = await tx.class.updateMany({
    where: { id: { in: links.map((link) => link.classId) }, status: { in: ['planned', 'open', 'completed'] } },
    data: { status: 'running' },
  });
  const classesOf = new Map<string, string[]>();
  for (const link of links) classesOf.set(link.sectionId, [...(classesOf.get(link.sectionId) ?? []), link.classId]);
  const members = await currentMembers(tx, [...classesOf.keys()]);
  for (const [sectionId, classIds] of classesOf) await enrollInClasses(tx, classIds, members.get(sectionId) ?? [], 'resume', actorId);
  return resumed.count;
}

/** The current students of each section (soft-deleted accounts and memberships waiting for activation left out). */
export async function currentMembers(tx: Tx, sectionIds: readonly string[]): Promise<Map<string, string[]>> {
  const rows = await tx.sectionStudent.findMany({
    where: { sectionId: { in: [...sectionIds] }, leftAt: null, status: 'active', student: { deletedAt: null } },
    select: { sectionId: true, studentUserId: true },
  });
  const out = new Map<string, string[]>();
  for (const row of rows) out.set(row.sectionId, [...(out.get(row.sectionId) ?? []), row.studentUserId]);
  return out;
}

// ---------------------------------------------------------------------------
// Names
// ---------------------------------------------------------------------------

/**
 * Rewrites the names of the hidden courses and classes that match `where` — after a grade, a section or a subject is
 * renamed, in the same transaction, so every list that shows the class names the new structure. Returns how many it
 * renamed.
 */
export async function refreshNames(tx: Tx, where: Prisma.SectionSubjectWhereInput): Promise<number> {
  const rows = await tx.sectionSubject.findMany({
    where,
    orderBy: { classId: 'asc' },
    select: {
      courseId: true,
      classId: true,
      subject: { select: { code: true, name: true } },
      section: { select: { name: true, grade: { select: { name: true } } } },
      class: { select: { name: true } },
    },
  });
  let renamed = 0;
  for (const row of rows) {
    const name = sectionSubjectName(textOf(row.subject.name, row.subject.code), textOf(row.section.grade.name), textOf(row.section.name));
    if (sameLocalizedText(textOf(row.class.name), name)) continue;
    await tx.course.update({ where: { id: row.courseId }, data: { name: name as Prisma.InputJsonValue }, select: { id: true } });
    await tx.class.update({ where: { id: row.classId }, data: { name: name as Prisma.InputJsonValue }, select: { id: true } });
    renamed += 1;
  }
  return renamed;
}

// ---------------------------------------------------------------------------
// People
// ---------------------------------------------------------------------------

/**
 * The checks of a class enrollment (MOD-05 T04 order) for a batch, in request order: unknown or soft-deleted
 * 404 user_not_found, not invited/active 422 user_not_eligible, no `student` role 422 not_a_student.
 */
export async function assertEnrollableStudents(tx: Tx, studentIds: readonly string[]): Promise<void> {
  const users = await tx.user.findMany({
    where: { id: { in: [...studentIds] } },
    select: { id: true, status: true, deletedAt: true, roles: { where: { role: { key: STUDENT_ROLE_KEY } }, select: { roleId: true } } },
  });
  const byId = new Map(users.map((user) => [user.id, user]));
  for (const studentId of studentIds) {
    const user = byId.get(studentId);
    if (!user || user.deletedAt !== null) throw classesError.userNotFound(studentId);
    if (!(ELIGIBLE_USER_STATUSES as readonly string[]).includes(user.status)) throw classesError.userNotEligible(studentId, user.status);
    if (user.roles.length === 0) throw classesError.notAStudent(studentId);
  }
}

/** The checks of a class teacher (MOD-05 T03): 404 user_not_found, 422 user_not_eligible, 422 not_a_teacher. */
export async function assertEligibleTeacher(tx: Tx, userId: string): Promise<void> {
  const user = await tx.user.findUnique({
    where: { id: userId },
    select: { status: true, deletedAt: true, roles: { where: { role: { key: TEACHER_ROLE_KEY } }, select: { roleId: true } } },
  });
  if (!user || user.deletedAt !== null) throw classesError.userNotFound(userId);
  if (!(ELIGIBLE_USER_STATUSES as readonly string[]).includes(user.status)) throw classesError.userNotEligible(userId, user.status);
  if (user.roles.length === 0) throw classesError.notATeacher(userId);
}
