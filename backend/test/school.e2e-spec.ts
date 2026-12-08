// TEST-362 — MOD-21, the school structure, through the real API and database (the scenarios of the owner's spec,
// §14): the office builds a grade, its sections and subjects with a teacher each and places students; the teacher
// sees their own subjects only, writes lessons and an online exam; the student reads their section's subjects in
// «مدرستي», studies, takes the exam and sees their result; another section's teacher and students reach nothing;
// a transfer, a new teacher, a deactivation and a rename keep every lesson, result and grade; the free and paid
// courses go on as before. Skipped when no database is reachable. Fixtures carry a unique prefix and are deleted at
// the end (the hidden courses and classes are found through their section subjects).
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { PrismaPg } from '@prisma/adapter-pg';
import { config as loadDotenv } from 'dotenv';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { APP_CREATE_OPTIONS, configureApp } from '../src/app.setup.js';
import { PasswordService } from '../src/auth/password.service.js';
import { postgresUrlFromEnv } from '../src/config/database-url.js';
import { ENV_FILE_PATHS } from '../src/config/env-files.js';
import { PrismaClient } from '../src/generated/prisma/client.js';

loadDotenv({ path: [...ENV_FILE_PATHS], quiet: true });

const DATABASE_URL = process.env['DATABASE_URL'] || postgresUrlFromEnv(process.env, 'app');
const RUN = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`.toUpperCase();
const PREFIX = `SCH${RUN}`;
const PASSWORD = 'Correct-Horse-Battery-9';
const USER_AGENT = 'TEST-362 supertest';
const NIL_ID = '00000000-0000-0000-0000-000000000000';

async function canConnect(url: string): Promise<boolean> {
  const client = new PrismaClient({ adapter: new PrismaPg({ connectionString: url, connectionTimeoutMillis: 3000 }) });
  try {
    await client.$queryRaw`SELECT 1`;
    return true;
  } catch {
    return false;
  } finally {
    await client.$disconnect();
  }
}

const available = DATABASE_URL ? await canConnect(DATABASE_URL) : false;

interface SectionSubject {
  id: string;
  courseId: string;
  classId: string;
  classStatus: string;
  isActive: boolean;
  isTaught: boolean;
  teacher: { userId: string } | null;
  subject: { id: string; name: { ar: string } };
  section: { id: string };
  stats: { students: number; lessons: number; lessonsPublished: number; exams: number };
}

type Method = 'get' | 'post' | 'put' | 'patch' | 'delete';

describe.skipIf(!available)('MOD-21 — the school: grades, sections, subjects, students (e2e, TEST-362)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaClient;
  let passwords: PasswordService;
  const userIds: string[] = [];
  const roleIds: string[] = [];
  const subjectIds: string[] = [];
  const courseIds: string[] = [];
  const planIds: string[] = [];
  const bankIds: string[] = [];
  const fx: Record<string, string> = {};
  const tokens: Record<string, string> = {};
  // Filled as the journey goes.
  const ids: Record<string, string> = {};
  const links: Record<string, SectionSubject> = {};

  const email = (name: string) => `${name.toLowerCase()}-${RUN.toLowerCase()}@example.test`;
  const id = (name: string) => fx[name]!;
  const call = (who: string, method: Method, path: string, body?: object) => {
    const req = request(app.getHttpServer())[method](path).set({ Authorization: `Bearer ${tokens[who]}`, 'User-Agent': USER_AGENT });
    return body === undefined ? req : req.send(body);
  };
  const section = (key: string, path = '') => `/api/school/sections/${ids[key]}${path}`;
  const link = (key: string, path = '') => `/api/school/section-subjects/${links[key]!.id}${path}`;
  const events = (actor: string, action: string) => prisma.auditLog.count({ where: { actorUserId: id(actor), action } });
  const enrollmentOf = (key: string, student: string) =>
    prisma.enrollment.findUnique({ where: { classId_studentUserId: { classId: links[key]!.classId, studentUserId: id(student) } }, select: { id: true, status: true, source: true } });

  async function createUser(name: string, roleKeys: string[], extraRoleIds: string[] = [], login = true): Promise<void> {
    const roles = await prisma.role.findMany({ where: { key: { in: roleKeys } }, select: { id: true } });
    const user = await prisma.user.create({
      data: {
        email: email(name),
        fullName: `${PREFIX} ${name}`,
        passwordHash: login ? await passwords.hash(PASSWORD) : null,
        status: 'active',
        roles: { create: [...roles.map((role) => role.id), ...extraRoleIds].map((roleId) => ({ roleId })) },
      },
      select: { id: true },
    });
    userIds.push(user.id);
    fx[name] = user.id;
    if (!login) return;
    const res = await request(app.getHttpServer()).post('/api/auth/login').set({ 'User-Agent': USER_AGENT }).send({ identifier: email(name), password: PASSWORD }).expect(200);
    tokens[name] = res.body.accessToken as string;
  }

  async function customRole(suffix: string, keys: string[]): Promise<string> {
    const role = await prisma.role.create({
      data: { key: `test_sch_${suffix}_${RUN.toLowerCase()}`, label: { ar: `دور ${suffix}` }, permissions: { create: keys.map((permissionKey) => ({ permissionKey })) } },
      select: { id: true },
    });
    roleIds.push(role.id);
    return role.id;
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication<NestExpressApplication>(APP_CREATE_OPTIONS);
    configureApp(app);
    await app.init();
    prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: DATABASE_URL! }) });
    passwords = new PasswordService();

    await createUser('admin', ['academy_admin']);
    // Builds and places, and neither assigns teachers nor reads results.
    await createUser('registrar', [], [await customRole('registrar', ['classes.manage', 'enrollments.manage', 'courses.read'])]);
    await createUser('teacherQ', ['teacher']);
    await createUser('teacherI', ['teacher']);
    await createUser('teacherB', ['teacher']);
    await createUser('s1', ['student']);
    await createUser('s2', ['student']);
    await createUser('s3', ['student']);
    await createUser('free', ['student']);
    await createUser('guardian', ['guardian'], [], false);
    // «مدرستي» of a parent: linked to s1 and to `free` (no section); `kin` is linked to s1 without the guardian role.
    await createUser('parent', ['guardian']);
    await createUser('kin', []);
    await prisma.guardianStudent.createMany({
      data: [
        { guardianUserId: id('parent'), studentUserId: id('s1'), relationship: 'father' },
        { guardianUserId: id('parent'), studentUserId: id('free'), relationship: 'father' },
        { guardianUserId: id('kin'), studentUserId: id('s1'), relationship: 'other' },
      ],
    });
    // Writes every curriculum with the one key it always took, without `courses.read`.
    await createUser('author', [], [await customRole('author', ['courses.manage'])]);
    await createUser('race1', ['student'], [], false);
    await createUser('race2', ['student'], [], false);
  }, 60_000);

  afterAll(async () => {
    try {
      if (prisma) {
        const ofRun = { name: { path: ['ar'], string_starts_with: PREFIX } };
        const sections = await prisma.schoolSection.findMany({ where: { grade: ofRun }, select: { id: true } });
        const sectionIds = sections.map((row) => row.id);
        const rows = await prisma.sectionSubject.findMany({ where: { sectionId: { in: sectionIds } }, select: { courseId: true, classId: true } });
        const classIds = rows.map((row) => row.classId);
        const hidden = rows.map((row) => row.courseId);
        await prisma.sectionSubject.deleteMany({ where: { sectionId: { in: sectionIds } } });
        await prisma.questionBank.deleteMany({ where: { OR: [{ id: { in: bankIds } }, { courseId: { in: hidden } }], questions: { none: { examQuestions: { some: {} } } } } });
        const fixtureClasses = await prisma.class.findMany({ where: { courseId: { in: courseIds } }, select: { id: true } });
        const allClasses = [...classIds, ...fixtureClasses.map((row) => row.id)];
        await prisma.exam.deleteMany({ where: { classId: { in: allClasses } } });
        await prisma.questionBank.deleteMany({ where: { OR: [{ id: { in: bankIds } }, { courseId: { in: hidden } }] } });
        await prisma.learningProgress.deleteMany({ where: { courseId: { in: hidden } } });
        await prisma.payment.deleteMany({ where: { invoice: { studentUserId: { in: userIds } } } });
        await prisma.invoice.deleteMany({ where: { studentUserId: { in: userIds } } });
        await prisma.enrollment.deleteMany({ where: { classId: { in: allClasses } } });
        await prisma.class.deleteMany({ where: { id: { in: allClasses } } });
        await prisma.course.deleteMany({ where: { id: { in: [...hidden, ...courseIds] } } });
        await prisma.feePlan.deleteMany({ where: { id: { in: planIds } } });
        await prisma.sectionStudent.deleteMany({ where: { OR: [{ sectionId: { in: sectionIds } }, { transferredToId: { in: sectionIds } }] } });
        await prisma.schoolSection.deleteMany({ where: { id: { in: sectionIds } } });
        await prisma.schoolGrade.deleteMany({ where: ofRun });
        await prisma.subject.deleteMany({ where: { id: { in: subjectIds } } });
      }
    } finally {
      if (userIds.length > 0) {
        await prisma.notification.deleteMany({ where: { recipientUserId: { in: userIds } } });
        await prisma.user.deleteMany({ where: { id: { in: userIds } } });
      }
      if (roleIds.length > 0) await prisma.role.deleteMany({ where: { id: { in: roleIds } } });
      await prisma?.$disconnect();
      await app?.close();
    }
  }, 60_000);

  // --- 1..6: the office builds the structure -------------------------------------------------------------------

  it('1–2: builds grades and sections by name, refuses duplicates and bad input, moves a grade', async () => {
    const g1 = await call('admin', 'post', '/api/school/grades', { name: { ar: `${PREFIX} الصف الأول`, en: `${PREFIX} Grade 1` }, description: { ar: 'المرحلة الأولى' } }).expect(201);
    const g2 = await call('registrar', 'post', '/api/school/grades', { name: { ar: `${PREFIX} الصف الثاني` } }).expect(201);
    ids['g1'] = g1.body.id as string;
    ids['g2'] = g2.body.id as string;
    expect(g1.body).toMatchObject({ isActive: true, description: { ar: 'المرحلة الأولى' }, counts: { sections: 0, students: 0, subjects: 0 } });
    expect(g2.body.sortOrder).toBe(g1.body.sortOrder + 1);

    // The same Arabic name twice (the spaces around it do not make it new), and a name that is no name.
    expect((await call('admin', 'post', '/api/school/grades', { name: { ar: ` ${PREFIX} الصف الأول ` } }).expect(409)).body).toMatchObject({ code: 'grade_name_taken' });
    await call('admin', 'post', '/api/school/grades', { name: { ar: '   ' } }).expect(400);
    await call('admin', 'post', '/api/school/grades', { name: { en: 'Grade' } }).expect(400);
    await call('admin', 'post', '/api/school/grades', { name: { ar: 'س' }, capacity: 30 }).expect(400);
    await call('admin', 'post', '/api/school/grades', { name: { ar: 'س' }, isActive: 'false' }).expect(400);

    for (const [key, grade, ar] of [
      ['secB', 'g1', 'الشعبة ب'],
      ['secA', 'g1', 'الشعبة أ'],
      ['sec2A', 'g2', 'الشعبة أ'],
    ] as const) {
      const res = await call('admin', 'post', '/api/school/sections', { gradeId: ids[grade], name: { ar } }).expect(201);
      ids[key] = res.body.id as string;
      expect(res.body).toMatchObject({ isActive: true, grade: { id: ids[grade] }, subjects: [], students: [] });
    }
    // «الشعبة أ» exists in two grades, never twice in one.
    expect((await call('admin', 'post', '/api/school/sections', { gradeId: ids['g1'], name: { ar: 'الشعبة أ ' } }).expect(409)).body).toMatchObject({ code: 'section_name_taken' });
    expect((await call('admin', 'post', '/api/school/sections', { gradeId: NIL_ID, name: { ar: 'س' } }).expect(404)).body).toMatchObject({ code: 'grade_not_found' });

    const grade = await call('admin', 'get', `/api/school/grades/${ids['g1']}`).expect(200);
    expect(grade.body.sections.map((row: { name: { ar: string } }) => row.name.ar)).toEqual(['الشعبة أ', 'الشعبة ب']);
    expect(grade.body.counts).toEqual({ sections: 2, students: 0, subjects: 0 });

    // The second grade goes up and comes back; at the top nothing moves and nothing is recorded.
    const order = async () =>
      ((await call('admin', 'get', '/api/school/grades').expect(200)).body.items as { id: string }[]).map((row) => row.id).filter((value) => value === ids['g1'] || value === ids['g2']);
    expect(await order()).toEqual([ids['g1'], ids['g2']]);
    await call('admin', 'post', `/api/school/grades/${ids['g2']}/move`, { direction: 'up' }).expect(200);
    expect(await order()).toEqual([ids['g2'], ids['g1']]);
    await call('admin', 'post', `/api/school/grades/${ids['g2']}/move`, { direction: 'down' }).expect(200);
    expect(await order()).toEqual([ids['g1'], ids['g2']]);
    expect(await events('admin', 'school.grades.moved')).toBe(2);
    expect(await events('admin', 'school.grades.created')).toBe(1);
    expect(await events('registrar', 'school.grades.created')).toBe(1);
    expect(await events('admin', 'school.sections.created')).toBe(3);
  });

  it('3: the subjects list — a name and a description, a generated code, reusable in every section', async () => {
    for (const [key, ar] of [
      ['quran', 'القرآن الكريم'],
      ['islamic', 'التربية الإسلامية'],
      ['national', 'التربية الوطنية'],
    ] as const) {
      const res = await call('admin', 'post', '/api/subjects', { name: { ar: `${PREFIX} ${ar}` }, description: { ar: `وصف ${ar}` } }).expect(201);
      ids[key] = res.body.id as string;
      subjectIds.push(res.body.id as string);
      expect(res.body).toMatchObject({ description: { ar: `وصف ${ar}` }, courseCount: 0, sectionCount: 0, isActive: true });
      expect(res.body.code).toMatch(/^SUB-\d{5,}$/);
    }
    expect((await call('admin', 'patch', `/api/subjects/${ids['quran']}`, { description: { ar: 'حفظ وتلاوة' } }).expect(200)).body.description).toEqual({ ar: 'حفظ وتلاوة' });
    // Only `courses.manage` writes the list.
    await call('registrar', 'post', '/api/subjects', { name: { ar: 'س' } }).expect(403);
    await call('teacherQ', 'post', '/api/subjects', { name: { ar: 'س' } }).expect(403);
  });

  it('4–5: adds subjects to a section and to a whole grade, each with its own teacher and content', async () => {
    const add = async (key: string, sectionKey: string, subjectKey: string, teacher?: string) => {
      const res = await call('admin', 'post', section(sectionKey, '/subjects'), { subjectId: ids[subjectKey], ...(teacher ? { teacherUserId: id(teacher) } : {}) }).expect(201);
      links[key] = res.body as SectionSubject;
      return links[key];
    };
    const quranA = await add('quranA', 'secA', 'quran', 'teacherQ');
    expect(quranA).toMatchObject({ isActive: true, isTaught: true, classStatus: 'running', teacher: { userId: id('teacherQ') }, stats: { students: 0, lessons: 0, exams: 0 } });
    expect((await call('admin', 'post', section('secA', '/subjects'), { subjectId: ids['quran'] }).expect(409)).body).toMatchObject({ code: 'subject_already_linked', sectionSubjectId: quranA.id });

    // The same subject in the other section is another course and another class, with another teacher.
    const quranB = await add('quranB', 'secB', 'quran', 'teacherB');
    expect(quranB.courseId).not.toBe(quranA.courseId);
    expect(quranB.classId).not.toBe(quranA.classId);

    // A whole grade at once: section A has no «التربية الإسلامية» yet, neither does B.
    const bulk = await call('admin', 'post', `/api/school/grades/${ids['g1']}/subjects`, { subjectId: ids['islamic'], teacherUserId: id('teacherI') }).expect(200);
    expect(bulk.body).toMatchObject({ added: 2, skipped: 0, grade: { counts: { subjects: 2 } } });
    const again = await call('admin', 'post', `/api/school/grades/${ids['g1']}/subjects`, { subjectId: ids['islamic'] }).expect(200);
    expect(again.body).toMatchObject({ added: 0, skipped: 2 });
    expect(await events('admin', 'school.grades.subject.added')).toBe(1);

    // A new section starts with the subjects it is given.
    const secC = await call('registrar', 'post', '/api/school/sections', { gradeId: ids['g1'], name: { ar: 'الشعبة ج' }, subjectIds: [ids['quran'], ids['national'], ids['quran']] }).expect(201);
    ids['secC'] = secC.body.id as string;
    expect(secC.body.subjects.map((row: SectionSubject) => row.subject.id).sort()).toEqual([ids['quran'], ids['national']].sort());

    const detailA = await call('admin', 'get', section('secA')).expect(200);
    links['islamicA'] = detailA.body.subjects.find((row: SectionSubject) => row.subject.id === ids['islamic']);
    const detailB = await call('admin', 'get', section('secB')).expect(200);
    links['islamicB'] = detailB.body.subjects.find((row: SectionSubject) => row.subject.id === ids['islamic']);
    // One teacher, two sections; the counts follow.
    expect(links['islamicA']!.teacher).toMatchObject({ userId: id('teacherI') });
    expect(links['islamicB']!.teacher).toMatchObject({ userId: id('teacherI') });
    expect(detailA.body.counts).toEqual({ students: 0, subjects: 2, teachers: 2 });

    // Refusals: a guardian does not teach, an unknown subject, and no teacher without `classes.teachers.assign`.
    expect((await call('admin', 'post', section('sec2A', '/subjects'), { subjectId: ids['quran'], teacherUserId: id('guardian') }).expect(422)).body).toMatchObject({ code: 'not_a_teacher' });
    expect((await call('admin', 'post', section('sec2A', '/subjects'), { subjectId: NIL_ID }).expect(404)).body).toMatchObject({ code: 'subject_not_found' });
    expect((await call('registrar', 'post', section('sec2A', '/subjects'), { subjectId: ids['quran'], teacherUserId: id('teacherQ') }).expect(403)).body).toMatchObject({
      code: 'permission_denied',
      missing: ['classes.teachers.assign'],
    });
    expect(await prisma.sectionSubject.count({ where: { sectionId: ids['sec2A'] } })).toBe(0);
    expect(await events('admin', 'school.subjects.added')).toBe(2);

    // A subject the school uses is never deleted from the list.
    const subject = ((await call('admin', 'get', '/api/subjects').expect(200)).body.items as { id: string; courseCount: number; sectionCount: number }[]).find((row) => row.id === ids['quran'])!;
    expect(subject).toMatchObject({ courseCount: 0, sectionCount: 3 });
    expect((await call('admin', 'delete', `/api/subjects/${ids['quran']}`).expect(409)).body).toMatchObject({ code: 'subject_in_use' });
  });

  it('6: places students — one section at a time — and enrolls them in every subject of it', async () => {
    const placed = await call('registrar', 'post', section('secA', '/students'), { studentIds: [id('s1'), id('s2'), id('s1')] }).expect(200);
    expect(placed.body.counts).toMatchObject({ students: 2, subjects: 2 });
    expect(placed.body.students.map((row: { student: { id: string } }) => row.student.id).sort()).toEqual([id('s1'), id('s2')].sort());
    // Without `users.read_contact` the roster shows no contact field.
    expect(placed.body.students[0].student.email).toBeNull();
    await call('admin', 'post', section('secB', '/students'), { studentIds: [id('s3')] }).expect(200);
    for (const [key, student] of [
      ['quranA', 's1'],
      ['islamicA', 's1'],
      ['quranB', 's3'],
    ] as const) {
      expect(await enrollmentOf(key, student)).toMatchObject({ status: 'active', source: 'admin' });
    }
    expect(await enrollmentOf('quranB', 's1')).toBeNull();

    // Already there: nothing changes. In another section: transfer instead. No student: refused, and nothing written.
    await call('registrar', 'post', section('secA', '/students'), { studentIds: [id('s1')] }).expect(200);
    expect((await call('admin', 'post', section('secB', '/students'), { studentIds: [id('free'), id('s1')] }).expect(409)).body).toMatchObject({
      code: 'student_in_other_section',
      students: [{ studentId: id('s1'), sectionId: ids['secA'] }],
    });
    expect((await call('admin', 'post', section('secB', '/students'), { studentIds: [id('teacherQ')] }).expect(422)).body).toMatchObject({ code: 'not_a_student' });
    expect(await prisma.sectionStudent.count({ where: { studentUserId: id('free') } })).toBe(0);
    expect(await events('registrar', 'school.students.placed')).toBe(1);
    expect(await events('admin', 'school.students.placed')).toBe(1);

    // A subject added later enrolls the students already there.
    links['nationalA'] = (await call('admin', 'post', section('secA', '/subjects'), { subjectId: ids['national'], teacherUserId: id('teacherB') }).expect(201)).body as SectionSubject;
    expect(links['nationalA'].stats.students).toBe(2);

    // Two requests placing one student in two sections at once: one wins, the other is told where they are.
    const [first, second] = await Promise.all([
      call('admin', 'post', section('secB', '/students'), { studentIds: [id('free')] }),
      call('registrar', 'post', section('sec2A', '/students'), { studentIds: [id('free')] }),
    ]);
    expect([first.status, second.status].sort()).toEqual([200, 409]);
    expect(await prisma.sectionStudent.count({ where: { studentUserId: id('free'), leftAt: null } })).toBe(1);
    const at = (await prisma.sectionStudent.findFirstOrThrow({ where: { studentUserId: id('free'), leftAt: null }, select: { sectionId: true } })).sectionId;
    await call('admin', 'delete', `/api/school/sections/${at}/students/${id('free')}`).expect(200);

    // Two batches naming the same students in opposite orders: one wins, and neither ends in a deadlock (a 500).
    for (let round = 0; round < 3; round += 1) {
      const batches = await Promise.all([
        call('admin', 'post', section('secB', '/students'), { studentIds: [id('race1'), id('race2')] }),
        call('registrar', 'post', section('sec2A', '/students'), { studentIds: [id('race2'), id('race1')] }),
      ]);
      expect(batches.map((batch) => batch.status).sort()).toEqual([200, 409]);
      const open = await prisma.sectionStudent.findMany({ where: { studentUserId: { in: [id('race1'), id('race2')] }, leftAt: null }, select: { sectionId: true, studentUserId: true } });
      expect(open).toHaveLength(2);
      expect(new Set(open.map((row) => row.sectionId)).size).toBe(1);
      for (const row of open) await call('admin', 'delete', `/api/school/sections/${row.sectionId}/students/${row.studentUserId}`).expect(200);
    }

    // The list for placing them: who is where, by name.
    const unplaced = await call('registrar', 'get', `/api/school/students?placement=unplaced&q=${encodeURIComponent(PREFIX)}`).expect(200);
    expect(unplaced.body.items.map((row: { student: { id: string } }) => row.student.id)).toEqual([id('free'), id('race1'), id('race2')]);
    const inA = await call('registrar', 'get', `/api/school/students?sectionId=${ids['secA']}`).expect(200);
    expect(inA.body.items).toHaveLength(2);
    expect(inA.body.items[0]).toMatchObject({ section: { id: ids['secA'], grade: { id: ids['g1'] } } });
    const page = await call('registrar', 'get', `/api/school/students?gradeId=${ids['g1']}&limit=1`).expect(200);
    const next = await call('registrar', 'get', `/api/school/students?gradeId=${ids['g1']}&limit=100&cursor=${page.body.nextCursor}`).expect(200);
    expect([...page.body.items, ...next.body.items]).toHaveLength(3);
    await call('registrar', 'get', '/api/school/students?cursor=nope').expect(400);

    const overview = await call('admin', 'get', '/api/school/overview').expect(200);
    expect(overview.body.grades).toBeGreaterThanOrEqual(2);
    expect(overview.body.students).toBeGreaterThanOrEqual(3);
    expect(overview.body.teachers).toBeGreaterThanOrEqual(3);
  });

  // --- Who may do what -----------------------------------------------------------------------------------------

  it('keeps the administration out of the reach of teachers and students, on the server itself', async () => {
    const admin: [Method, string, object?][] = [
      ['get', '/api/school/overview'],
      ['get', '/api/school/grades'],
      ['post', '/api/school/grades', { name: { ar: 'س' } }],
      ['get', `/api/school/grades/${ids['g1']}`],
      ['patch', `/api/school/grades/${ids['g1']}`, { isActive: false }],
      ['post', `/api/school/grades/${ids['g1']}/move`, { direction: 'up' }],
      ['delete', `/api/school/grades/${ids['g1']}`],
      ['post', `/api/school/grades/${ids['g1']}/subjects`, { subjectId: ids['national'] }],
      ['post', '/api/school/sections', { gradeId: ids['g1'], name: { ar: 'س' } }],
      ['get', section('secA')],
      ['patch', section('secA'), { name: { ar: 'س' } }],
      ['delete', section('secA')],
      ['post', section('secA', '/subjects'), { subjectId: ids['national'] }],
      ['post', section('secA', '/students'), { studentIds: [id('free')] }],
      ['post', section('secA', '/students/transfer'), { studentIds: [id('s1')], toSectionId: ids['secB'] }],
      ['delete', section('secA', `/students/${id('s1')}`)],
      ['get', section('secA', '/results')],
      ['patch', link('quranA'), { isActive: false }],
      ['put', link('quranA', '/teacher'), { teacherUserId: id('teacherQ') }],
      ['delete', link('quranA')],
      ['get', '/api/school/students'],
    ];
    for (const who of ['teacherQ', 's1']) {
      for (const [method, path, body] of admin) {
        const res = await call(who, method, path, body);
        expect(`${who} ${method} ${path} ${res.status}`).toBe(`${who} ${method} ${path} 403`);
      }
    }
    // The registrar builds and places, and neither assigns a teacher nor reads the results.
    await call('registrar', 'put', link('quranA', '/teacher'), { teacherUserId: id('teacherB') }).expect(403);
    await call('registrar', 'get', section('secA', '/results')).expect(403);
    await request(app.getHttpServer()).get('/api/school/grades').expect(401);
    await request(app.getHttpServer()).get('/api/me/school').expect(401);
  });

  // --- 7..12: the teacher teaches, the student learns -----------------------------------------------------------

  it('7: a teacher sees the subjects assigned to them, and nothing of another section', async () => {
    const mine = (await call('teacherQ', 'get', '/api/me/school/teaching').expect(200)).body.items as SectionSubject[];
    expect(mine.map((row) => row.id)).toEqual([links['quranA']!.id]);
    expect(mine[0]).toMatchObject({ stats: { students: 2 }, section: { id: ids['secA'] } });
    const islamic = (await call('teacherI', 'get', '/api/me/school/teaching').expect(200)).body.items as SectionSubject[];
    expect(islamic.map((row) => row.id)).toEqual([links['islamicA']!.id, links['islamicB']!.id]);
    expect((await call('s1', 'get', '/api/me/school/teaching').expect(200)).body.items).toEqual([]);

    // The link, the class and its roster open for their teacher alone.
    await call('teacherQ', 'get', link('quranA')).expect(200);
    await call('teacherQ', 'get', `/api/classes/${links['quranA']!.classId}`).expect(200);
    const roster = await call('teacherQ', 'get', `/api/classes/${links['quranA']!.classId}/enrollments`).expect(200);
    expect(roster.body.items.map((row: { student: { id: string } }) => row.student.id).sort()).toEqual([id('s1'), id('s2')].sort());

    // «فصولي» keeps the courses' classes; the school's are asked for by themselves.
    const classes = async (school?: string) =>
      ((await call('teacherQ', 'get', `/api/classes?limit=100${school ? `&school=${school}` : ''}`).expect(200)).body.items as { id: string }[]).map((row) => row.id);
    expect(await classes()).toContain(links['quranA']!.classId);
    expect(await classes('only')).toEqual([links['quranA']!.classId]);
    expect(await classes('exclude')).not.toContain(links['quranA']!.classId);
    await call('teacherQ', 'get', '/api/classes?school=all').expect(400);
  });

  it('8: the teacher writes their subject’s lessons — text, video, image and file — orders, publishes and deletes them', async () => {
    const { courseId } = links['quranA']!;
    const path = `/api/courses/${courseId}/curriculum`;
    expect((await call('teacherQ', 'get', path).expect(200)).body).toMatchObject({ canManage: true, sections: [], looseItems: [] });

    const lesson = (ar: string, over: object = {}) => ({ title: { ar }, isRequired: true, isPublished: false, ...over });
    const saved = await call('teacherQ', 'put', path, {
      sections: [{ title: { ar: 'الوحدة الأولى' }, items: [lesson('سورة الفاتحة'), lesson('سورة الإخلاص'), lesson('مسودة زائدة')] }],
      looseItems: [],
    }).expect(200);
    const unit = saved.body.sections[0];
    const [fatiha, ikhlas, extra] = unit.items as { id: string; title: { ar: string } }[];
    ids['fatiha'] = fatiha!.id;
    ids['ikhlas'] = ikhlas!.id;

    const content = (itemId: string) => `${path}/items/${itemId}/content`;
    await call('teacherQ', 'put', content(fatiha!.id), {
      kind: 'text',
      content: { body: { ar: 'نص الدرس الأول' } },
      resources: [{ title: { ar: 'ملف الدرس' }, url: 'https://files.example.test/fatiha.pdf' }],
    }).expect(200);
    await call('teacherQ', 'put', content(ikhlas!.id), { kind: 'video', content: { provider: 'youtube', url: 'https://youtu.be/dQw4w9WgXcQ' }, resources: [] }).expect(200);
    await call('teacherQ', 'put', content(extra!.id), { kind: 'image', content: { url: 'https://files.example.test/page.png', alt: { ar: 'صفحة' } }, resources: [] }).expect(200);

    // The order changes, the first two are published, the third goes.
    const next = await call('teacherQ', 'put', path, {
      sections: [{ id: unit.id, title: { ar: 'الوحدة الأولى' }, items: [lesson('سورة الإخلاص', { id: ikhlas!.id, isPublished: true }), lesson('سورة الفاتحة', { id: fatiha!.id, isPublished: true })] }],
      looseItems: [],
    }).expect(200);
    expect(next.body.sections[0].items.map((item: { title: { ar: string } }) => item.title.ar)).toEqual(['سورة الإخلاص', 'سورة الفاتحة']);
    // Its students hear of it, with the school's own page.
    const told = await prisma.notification.findMany({ where: { recipientUserId: id('s1'), eventKey: 'school.lessons_published' }, select: { data: true, title: true } });
    expect(told).toHaveLength(1);
    expect(told[0]).toMatchObject({ data: { link: '/my-school', courseId } });
    expect(told[0]!.title).toContain('القرآن الكريم');
    expect(await prisma.notification.count({ where: { recipientUserId: id('s3'), eventKey: 'school.lessons_published' } })).toBe(0);
    expect((await call('admin', 'get', link('quranA')).expect(200)).body.stats).toMatchObject({ lessons: 2, lessonsPublished: 2 });
    // The other section's copy of the subject is untouched.
    expect((await call('admin', 'get', `/api/courses/${links['quranB']!.courseId}/curriculum`).expect(200)).body).toMatchObject({ sections: [], looseItems: [] });
  });

  it('13: a teacher reaches nothing of a subject that is not theirs, by any route', async () => {
    const other = links['quranB']!;
    const own = links['quranA']!;
    const itemId = ids['fatiha']!;
    // teacherQ → section B's Quran: 404 for what exists there, 403 for a write they have no key for.
    expect((await call('teacherQ', 'get', link('quranB')).expect(404)).body).toMatchObject({ code: 'section_subject_not_found' });
    await call('teacherQ', 'get', `/api/classes/${other.classId}`).expect(404);
    await call('teacherQ', 'get', `/api/classes/${other.classId}/enrollments`).expect(404);
    await call('teacherQ', 'get', `/api/classes/${other.classId}/gradebook`).expect(404);
    await call('teacherQ', 'post', `/api/classes/${other.classId}/exams`, { title: { ar: 'س' }, type: 'quiz', maxScore: 10 }).expect(404);
    await call('teacherQ', 'post', `/api/classes/${other.classId}/lessons`, { title: { ar: 'س' }, startsAt: '2027-01-01T08:00:00Z', endsAt: '2027-01-01T09:00:00Z' }).expect(404);
    await call('teacherQ', 'get', `/api/courses/${other.courseId}/curriculum`).expect(404);
    await call('teacherQ', 'put', `/api/courses/${other.courseId}/curriculum`, { sections: [], looseItems: [] }).expect(403);
    expect((await call('teacherQ', 'get', `/api/lessons?classId=${other.classId}`).expect(200)).body.items).toEqual([]);
    expect((await call('teacherQ', 'get', `/api/exams?classId=${other.classId}`).expect(200)).body.items).toEqual([]);
    // teacherB (section B) → section A's Quran, whose lessons exist.
    await call('teacherB', 'get', `/api/courses/${own.courseId}/curriculum`).expect(404);
    await call('teacherB', 'put', `/api/courses/${own.courseId}/curriculum`, { sections: [], looseItems: [] }).expect(403);
    await call('teacherB', 'put', `/api/courses/${own.courseId}/curriculum/items/${itemId}/content`, { kind: 'text', content: null, resources: [] }).expect(403);
    // The lesson titles are not readable through the course routes either: 404, as for an unknown course.
    await call('teacherB', 'get', `/api/courses/${own.courseId}`).expect(404);
    await call('teacherB', 'get', `/api/courses/${own.courseId}/syllabus`).expect(404);
    expect((await call('teacherQ', 'get', `/api/courses/${own.courseId}/syllabus`).expect(200)).body.items).toHaveLength(2);
    // Teaching a subject gives no right over the courses: the catalog's curricula stay the office's.
    const course = await prisma.course.create({ data: { code: `${PREFIX}-C0`.slice(0, 32), name: { ar: 'دورة عادية' }, status: 'published' }, select: { id: true } });
    courseIds.push(course.id);
    const klass = await prisma.class.create({
      data: { courseId: course.id, code: `${PREFIX}-K0`.slice(0, 32), name: { ar: 'فصل عادي' }, capacity: 5, status: 'open', teachers: { create: { teacherUserId: id('teacherQ'), role: 'lead' } } },
      select: { id: true },
    });
    expect((await call('teacherQ', 'get', `/api/courses/${course.id}/curriculum`).expect(200)).body.canManage).toBe(false);
    await call('teacherQ', 'put', `/api/courses/${course.id}/curriculum`, { sections: [], looseItems: [] }).expect(403);
    // …and `courses.manage` alone still writes them, as before the school; a student is refused whatever they send.
    const written = await call('author', 'put', `/api/courses/${course.id}/curriculum`, { sections: [], looseItems: [{ title: { ar: 'درس' }, isRequired: true, isPublished: false }] }).expect(200);
    await call('author', 'put', `/api/courses/${course.id}/curriculum/items/${written.body.looseItems[0].id}/content`, { kind: 'text', content: { body: { ar: 'نص' } }, resources: [] }).expect(200);
    expect((await call('s1', 'put', `/api/courses/${course.id}/curriculum`, { sections: [], looseItems: [] }).expect(403)).body).toMatchObject({ missing: ['courses.manage'] });
    expect(((await call('teacherQ', 'get', '/api/classes?school=exclude&limit=100').expect(200)).body.items as { id: string }[]).map((row) => row.id)).toEqual([klass.id]);
  });

  it('an assignment that outlived the teacher role opens nothing of the subject', async () => {
    const { courseId } = links['quranB']!;
    const role = async (key: string) => (await prisma.role.findUniqueOrThrow({ where: { key }, select: { id: true } })).id;
    await call('teacherB', 'get', link('quranB')).expect(200);
    await prisma.userRole.delete({ where: { userId_roleId: { userId: id('teacherB'), roleId: await role('teacher') } } });
    await prisma.userRole.create({ data: { userId: id('teacherB'), roleId: await role('student') } });
    try {
      expect(await prisma.classTeacher.count({ where: { classId: links['quranB']!.classId, teacherUserId: id('teacherB') } })).toBe(1);
      expect((await call('teacherB', 'put', `/api/courses/${courseId}/curriculum`, { sections: [], looseItems: [] }).expect(403)).body).toMatchObject({ missing: ['courses.manage'] });
      await call('teacherB', 'get', `/api/courses/${courseId}/curriculum`).expect(404);
      await call('teacherB', 'get', `/api/courses/${courseId}`).expect(404);
      await call('teacherB', 'get', `/api/courses/${courseId}/syllabus`).expect(404);
      await call('teacherB', 'get', link('quranB')).expect(404);
      expect((await call('teacherB', 'get', '/api/me/school/teaching').expect(200)).body.items).toEqual([]);
    } finally {
      await prisma.userRole.delete({ where: { userId_roleId: { userId: id('teacherB'), roleId: await role('student') } } });
      await prisma.userRole.create({ data: { userId: id('teacherB'), roleId: await role('teacher') } });
    }
    await call('teacherB', 'get', link('quranB')).expect(200);
  });

  it('10: the student opens «مدرستي», reads their own section’s subjects and studies', async () => {
    const mine = (await call('s1', 'get', '/api/me/school').expect(200)).body;
    expect(mine.section).toMatchObject({ id: ids['secA'], name: { ar: 'الشعبة أ' }, gradeName: { ar: `${PREFIX} الصف الأول` }, isActive: true });
    expect(mine.subjects.map((row: { subject: { id: string } }) => row.subject.id)).toEqual([ids['quran'], ids['islamic'], ids['national']]);
    const quran = mine.subjects[0];
    expect(quran).toMatchObject({
      id: links['quranA']!.id,
      subject: { description: { ar: 'حفظ وتلاوة' } },
      teacher: { fullName: `${PREFIX} teacherQ` },
      lessonsPublished: 2,
      exams: 0,
      progress: { percent: 0, completed: 0, required: 2 },
    });
    expect(Object.keys(quran.teacher).sort()).toEqual(['displayName', 'fullName']);
    expect(mine.student).toEqual({ id: id('s1'), fullName: `${PREFIX} s1`, displayName: null, relation: 'self' });
    expect(mine.students).toEqual([mine.student]);
    expect((await call('free', 'get', '/api/me/school').expect(200)).body).toEqual({ students: [], student: null, section: null, subjects: [] });

    // The published lessons open with their content; finishing one moves the progress of «مدرستي».
    const workspace = (await call('s1', 'get', `/api/me/learning/courses/${quran.courseId}`).expect(200)).body;
    expect(workspace.isSchoolSubject).toBe(true);
    expect(workspace.sections[0].items.map((item: { id: string }) => item.id)).toEqual([ids['ikhlas'], ids['fatiha']]);
    const text = (await call('s1', 'get', `/api/me/learning/items/${ids['fatiha']}`).expect(200)).body;
    expect(text).toMatchObject({ kind: 'text', content: { body: { ar: 'نص الدرس الأول' } }, resources: [{ url: 'https://files.example.test/fatiha.pdf' }] });
    await call('s1', 'post', `/api/me/learning/items/${ids['fatiha']}/visit`).expect(200);
    await call('s1', 'post', `/api/me/learning/items/${ids['fatiha']}/complete`).expect(200);
    expect((await call('s1', 'get', '/api/me/school').expect(200)).body.subjects[0].progress).toEqual({ percent: 50, completed: 1, required: 2 });

    // «دوراتي» keeps the courses alone; the school's are read by themselves.
    const learning = async (school: string) => ((await call('s1', 'get', `/api/me/learning?school=${school}`).expect(200)).body.items as { class: { id: string } }[]).map((row) => row.class.id);
    const classes = async (school: string) => ((await call('s1', 'get', `/api/me/classes?school=${school}`).expect(200)).body.items as { class: { id: string } }[]).map((row) => row.class.id);
    const school = [links['quranA']!.classId, links['islamicA']!.classId, links['nationalA']!.classId].sort();
    expect((await learning('only')).sort()).toEqual(school);
    expect((await classes('only')).sort()).toEqual(school);
    expect(await learning('exclude')).toEqual([]);
    expect(await classes('exclude')).toEqual([]);
    expect((await classes('include')).sort()).toEqual(school);
  });

  it('a guardian reads a linked child’s «مدرستي», read-only, and nobody else’s', async () => {
    const own = (await call('s1', 'get', '/api/me/school').expect(200)).body;
    const child = { id: id('s1'), fullName: `${PREFIX} s1`, displayName: null, relation: 'child' };
    // The child with a section is listed and read by default; `free` (no section) is not listed.
    const read = (await call('parent', 'get', '/api/me/school').expect(200)).body;
    expect(read.students).toEqual([child]);
    expect(read.student).toEqual(child);
    expect(read.section).toEqual(own.section);
    expect(read.subjects).toEqual(own.subjects);
    expect((await call('parent', 'get', `/api/me/school?studentId=${id('s1')}`).expect(200)).body.subjects).toEqual(own.subjects);
    // Another student, a linked child without a section, and a bad id.
    for (const other of [id('s2'), id('free')]) {
      expect((await call('parent', 'get', `/api/me/school?studentId=${other}`).expect(200)).body).toEqual({ students: [child], student: null, section: null, subjects: [] });
    }
    await call('parent', 'get', '/api/me/school?studentId=nope').expect(400);
    // A student cannot read another one, and a link without the guardian role grants nothing.
    expect((await call('s2', 'get', `/api/me/school?studentId=${id('s1')}`).expect(200)).body).toMatchObject({ student: null, section: null, subjects: [] });
    expect((await call('kin', 'get', '/api/me/school').expect(200)).body).toEqual({ students: [], student: null, section: null, subjects: [] });
    // The lessons stay the student’s own.
    await call('parent', 'get', `/api/me/learning/courses/${own.subjects[0].courseId}`).expect(403);
  });

  it('14: a student reaches nothing of another section', async () => {
    const own = links['quranA']!;
    expect((await call('s3', 'get', '/api/me/school').expect(200)).body.section).toMatchObject({ id: ids['secB'] });
    expect((await call('s3', 'get', `/api/me/learning/courses/${own.courseId}`).expect(403)).body).toMatchObject({ code: 'not_enrolled' });
    expect((await call('s3', 'get', `/api/me/learning/items/${ids['fatiha']}`).expect(403)).body).toMatchObject({ code: 'not_enrolled' });
    await call('s3', 'post', `/api/me/learning/items/${ids['fatiha']}/complete`).expect(403);
    await call('s3', 'get', `/api/courses/${own.courseId}`).expect(404);
    await call('s3', 'get', `/api/courses/${own.courseId}/syllabus`).expect(404);
    await call('s3', 'get', `/api/courses/${own.courseId}/curriculum`).expect(404);
    await call('s3', 'get', `/api/classes/${own.classId}`).expect(403);
    await call('s3', 'get', link('quranA')).expect(404);
    expect((await call('s3', 'get', `/api/me/exams?classId=${own.classId}`).expect(200)).body.items).toEqual([]);
    expect((await call('s3', 'get', `/api/me/grades?classId=${own.classId}`).expect(200)).body.items).toEqual([]);
    // Not even of their own class: the roster, the gradebook and the sheets are the teachers'.
    await call('s1', 'get', `/api/classes/${own.classId}/enrollments`).expect(403);
    await call('s1', 'get', `/api/classes/${own.classId}/gradebook`).expect(403);
  });

  it('9, 11, 12: the teacher makes an online exam, the student takes it, and each reads what they may', async () => {
    const { classId, courseId } = links['quranA']!;
    const bank = await call('teacherQ', 'post', '/api/question-banks', { name: { ar: 'أسئلة القرآن' }, courseId }).expect(201);
    bankIds.push(bank.body.id as string);
    const question = async (prompt: string, correct: number) =>
      (
        await call('teacherQ', 'post', `/api/question-banks/${bank.body.id}/questions`, {
          type: 'single_choice',
          status: 'ready',
          prompt: { ar: prompt },
          points: 5,
          options: ['أ', 'ب'].map((text, index) => ({ text: { ar: text }, isCorrect: index === correct })),
        }).expect(201)
      ).body.id as string;
    const questions = [await question('السؤال الأول', 0), await question('السؤال الثاني', 1)];

    const exam = (await call('teacherQ', 'post', `/api/classes/${classId}/exams`, { title: { ar: 'اختبار الفاتحة' }, type: 'quiz', maxScore: 10, weight: 1 }).expect(201)).body.id as string;
    ids['exam'] = exam;
    const now = Date.now();
    await call('teacherQ', 'patch', `/api/exams/${exam}`, {
      delivery: 'online',
      resultsRelease: 'on_submit',
      durationMinutes: 30,
      scheduledAt: new Date(now - 60_000).toISOString(),
      closesAt: new Date(now + 3_600_000).toISOString(),
    }).expect(200);
    await call('teacherQ', 'put', `/api/exams/${exam}/questions`, { questions: questions.map((questionId) => ({ questionId })) }).expect(200);
    await call('teacherQ', 'post', `/api/exams/${exam}/status`, { action: 'schedule' }).expect(200);
    expect((await call('s1', 'get', '/api/me/school').expect(200)).body.subjects[0].exams).toBe(1);

    // The student takes it: one right, one wrong.
    const started = (await call('s1', 'post', `/api/me/exams/${exam}/attempts`, {}).expect(201)).body;
    const asked = started.questions as { id: string; options: { id: string; text: { ar: string } }[] }[];
    expect(JSON.stringify(started)).not.toContain('isCorrect');
    await call('s1', 'put', `/api/me/exam-attempts/${started.id}/answers`, { answers: asked.map((entry) => ({ examQuestionId: entry.id, optionId: entry.options[0]!.id })) }).expect(200);
    await call('s1', 'post', `/api/me/exam-attempts/${started.id}/submit`, {}).expect(200);
    const mine = (await call('s1', 'get', `/api/me/exams?classId=${classId}`).expect(200)).body.items;
    expect(mine[0]).toMatchObject({ id: exam, result: { status: 'scored', score: 5 } });
    // A classmate sees the exam, never another student's result; another section sees nothing.
    expect((await call('s2', 'get', `/api/me/exams?classId=${classId}`).expect(200)).body.items[0]).toMatchObject({ id: exam, result: null });
    await call('s2', 'get', `/api/me/exam-attempts/${started.id}`).expect(404);
    await call('s3', 'post', `/api/me/exams/${exam}/attempts`, {}).expect(404);
    expect((await call('teacherB', 'get', `/api/exams/${exam}`).expect(404)).body).toMatchObject({ code: 'exam_not_found' });

    // The teacher reviews the answers, adds a written exam and records — then corrects — its marks.
    expect((await call('teacherQ', 'get', `/api/exam-attempts/${started.id}`).expect(200)).body).toMatchObject({ score: 5, maxScore: 10, correctCount: 1 });
    const oral = (await call('teacherQ', 'post', `/api/classes/${classId}/exams`, { title: { ar: 'تسميع' }, type: 'oral', maxScore: 20 }).expect(201)).body.id as string;
    ids['oral'] = oral;
    await call('teacherQ', 'post', `/api/exams/${oral}/status`, { action: 'schedule' }).expect(200);
    await call('teacherQ', 'put', `/api/exams/${oral}/results`, { results: [{ studentId: id('s1'), status: 'scored', score: 15 }, { studentId: id('s2'), status: 'absent' }] }).expect(200);
    await call('teacherQ', 'put', `/api/exams/${oral}/results`, { results: [{ studentId: id('s1'), status: 'scored', score: 18 }] }).expect(200);
    expect((await call('teacherQ', 'put', `/api/exams/${oral}/results`, { results: [{ studentId: id('s3'), status: 'scored', score: 1 }] }).expect(422)).body).toMatchObject({ code: 'not_enrolled' });
    await call('teacherI', 'put', `/api/exams/${oral}/results`, { results: [{ studentId: id('s1'), status: 'scored', score: 1 }] }).expect(404);

    // The office reads the whole section: 5 + 18 of 30 for s1, 0 of 20 for s2.
    const results = (await call('admin', 'get', section('secA', '/results')).expect(200)).body;
    expect(results.subjects.map((row: { subject: { id: string } }) => row.subject.id)).toEqual([ids['quran'], ids['islamic'], ids['national']]);
    const rowOf = (student: string) => results.students.find((row: { student: { id: string } }) => row.student.id === id(student));
    expect(rowOf('s1')).toMatchObject({ isMember: true });
    expect(rowOf('s1').results[0]).toEqual({ sectionSubjectId: links['quranA']!.id, exams: 2, score: 23, maxScore: 30, percent: 76.67, final: null });
    expect(rowOf('s1').results[1]).toMatchObject({ exams: 0, percent: null });
    expect(rowOf('s2').results[0]).toMatchObject({ exams: 1, score: 0, maxScore: 20, percent: 0 });
    expect(rowOf('s3')).toBeUndefined();
    expect((await call('teacherQ', 'get', `/api/classes/${classId}/gradebook`).expect(200)).body.students).toHaveLength(2);
  });

  it('a school subject earns no course certificate, and its course and class are changed from the school alone', async () => {
    const { classId, courseId } = links['quranA']!;
    // s1 finished a lesson and took every exam of the class: a course would have been certified by now.
    expect(await prisma.certificate.count({ where: { courseId } })).toBe(0);
    const managed = async (method: Method, path: string, body?: object) => {
      const res = await call('admin', method, path, body);
      expect(`${method} ${path}: ${res.status} ${res.body.code}`).toBe(`${method} ${path}: 409 managed_by_school`);
    };
    const enrollment = (await enrollmentOf('quranA', 's1'))!.id;
    await managed('patch', `/api/courses/${courseId}`, { name: { ar: 'اسم آخر' } });
    await managed('post', `/api/courses/${courseId}/status`, { action: 'archive' });
    await managed('delete', `/api/courses/${courseId}`);
    await managed('post', `/api/courses/${courseId}/move`, { direction: 'up' });
    await managed('post', '/api/classes', { courseId, code: `${PREFIX}-K9`.slice(0, 32), name: { ar: 'س' }, capacity: 5 });
    await managed('patch', `/api/classes/${classId}`, { selfEnrollment: true });
    await managed('patch', `/api/classes/${classId}`, { capacity: 1 });
    await managed('post', `/api/classes/${classId}/status`, { action: 'complete' });
    await managed('delete', `/api/classes/${classId}`);
    await managed('post', `/api/classes/${classId}/enrollments`, { studentId: id('free') });
    await managed('post', `/api/enrollments/${enrollment}/status`, { action: 'withdraw' });
    await managed('post', `/api/classes/${classId}/certificates`, {});
    expect(await enrollmentOf('quranA', 's1')).toMatchObject({ status: 'active' });
    // What is not the school's stays editable.
    await call('admin', 'patch', `/api/classes/${classId}`, { notes: 'ملاحظة' }).expect(200);
  });

  // --- 15: changes keep every record ----------------------------------------------------------------------------

  it('15: a new teacher continues with the same lessons, exams and marks, and the old one loses access at once', async () => {
    const { classId, courseId } = links['quranA']!;
    const before = await events('admin', 'school.subjects.teacher.changed');
    const changed = await call('admin', 'put', link('quranA', '/teacher'), { teacherUserId: id('teacherI') }).expect(200);
    expect(changed.body.teacher).toMatchObject({ userId: id('teacherI') });
    await call('admin', 'put', link('quranA', '/teacher'), { teacherUserId: id('teacherI') }).expect(200);
    expect(await events('admin', 'school.subjects.teacher.changed')).toBe(before + 1);
    expect((await call('admin', 'put', link('quranA', '/teacher'), { teacherUserId: id('s1') }).expect(422)).body).toMatchObject({ code: 'not_a_teacher' });
    await call('admin', 'put', link('quranA', '/teacher'), {}).expect(400);

    expect((await call('teacherQ', 'get', '/api/me/school/teaching').expect(200)).body.items).toEqual([]);
    await call('teacherQ', 'get', link('quranA')).expect(404);
    await call('teacherQ', 'get', `/api/classes/${classId}`).expect(404);
    await call('teacherQ', 'put', `/api/courses/${courseId}/curriculum`, { sections: [], looseItems: [] }).expect(403);
    await call('teacherQ', 'get', `/api/exams/${ids['exam']}`).expect(404);

    const curriculum = (await call('teacherI', 'get', `/api/courses/${courseId}/curriculum`).expect(200)).body;
    expect(curriculum).toMatchObject({ canManage: true });
    expect(curriculum.sections[0].items).toHaveLength(2);
    expect((await call('teacherI', 'get', `/api/exams/${ids['oral']}/results`).expect(200)).body.counts).toMatchObject({ scored: 1, absent: 1 });
    expect((await call('s1', 'get', '/api/me/school').expect(200)).body.subjects[0]).toMatchObject({ teacher: { fullName: `${PREFIX} teacherI` }, progress: { completed: 1 } });
    // An online draft built from the old teacher's own bank: the new one reorders and adds to it, and keeps its questions.
    const bankOf = async (who: string) => {
      const bank = (await call(who, 'post', '/api/question-banks', { name: { ar: `بنك ${who}` } }).expect(201)).body.id as string;
      bankIds.push(bank);
      const ask = async (prompt: string) =>
        (
          await call(who, 'post', `/api/question-banks/${bank}/questions`, {
            type: 'true_false',
            status: 'ready',
            prompt: { ar: prompt },
            points: 5,
            correctAnswer: true,
          }).expect(201)
        ).body.id as string;
      return [await ask('سؤال 1'), await ask('سؤال 2')] as const;
    };
    const [kept, unused] = await bankOf('teacherQ');
    const [added] = await bankOf('teacherI');
    const draft = (await call('admin', 'post', `/api/classes/${classId}/exams`, { title: { ar: 'مسودة موروثة' }, type: 'quiz', maxScore: 10 }).expect(201)).body.id as string;
    await call('admin', 'patch', `/api/exams/${draft}`, { delivery: 'online' }).expect(200);
    await call('admin', 'put', `/api/exams/${draft}/questions`, { questions: [{ questionId: kept }] }).expect(200);
    const set = await call('teacherI', 'put', `/api/exams/${draft}/questions`, { questions: [{ questionId: added }, { questionId: kept }] }).expect(200);
    expect((set.body.items as { questionId: string }[]).map((item) => item.questionId)).toEqual([added, kept]);
    expect((await call('teacherI', 'put', `/api/exams/${draft}/questions`, { questions: [{ questionId: kept }, { questionId: unused }] }).expect(404)).body).toMatchObject({
      code: 'question_not_found',
      questionIds: [unused],
    });
    await call('admin', 'delete', `/api/exams/${draft}`).expect(204);

    // The class has the one teacher its section names: nobody is added to it behind the school pages.
    expect((await call('admin', 'put', `/api/classes/${classId}/teachers`, { teachers: [{ userId: id('teacherB'), role: 'assistant' }] }).expect(409)).body).toMatchObject({
      code: 'managed_by_school',
      entity: 'class',
    });

    // Without a teacher the subject stays; then its teacher comes back.
    expect((await call('admin', 'put', link('quranA', '/teacher'), { teacherUserId: null }).expect(200)).body.teacher).toBeNull();
    expect((await call('s1', 'get', '/api/me/school').expect(200)).body.subjects[0].teacher).toBeNull();
    await call('admin', 'put', link('quranA', '/teacher'), { teacherUserId: id('teacherQ') }).expect(200);
    expect((await call('teacherQ', 'get', '/api/me/school/teaching').expect(200)).body.items).toHaveLength(1);
  });

  it('15: renaming a subject, a grade or a section renames what teachers and students see, and loses nothing', async () => {
    const nameOf = async () => (await call('teacherQ', 'get', `/api/classes/${links['quranA']!.classId}`).expect(200)).body;
    expect((await nameOf()).name).toEqual({ ar: `${PREFIX} القرآن الكريم — ${PREFIX} الصف الأول — الشعبة أ` });
    await call('admin', 'patch', `/api/subjects/${ids['quran']}`, { name: { ar: `${PREFIX} القرآن` } }).expect(200);
    await call('admin', 'patch', `/api/school/grades/${ids['g1']}`, { name: { ar: `${PREFIX} الأول` }, description: null }).expect(200);
    await call('registrar', 'patch', section('secA'), { name: { ar: 'شعبة الفجر' } }).expect(200);
    const renamed = await nameOf();
    expect(renamed.name).toEqual({ ar: `${PREFIX} القرآن — ${PREFIX} الأول — شعبة الفجر` });
    expect(renamed.course.name).toEqual(renamed.name);
    const mine = (await call('s1', 'get', '/api/me/school').expect(200)).body;
    expect(mine.section).toMatchObject({ name: { ar: 'شعبة الفجر' }, gradeName: { ar: `${PREFIX} الأول` } });
    expect(mine.subjects[0]).toMatchObject({ subject: { name: { ar: `${PREFIX} القرآن` } }, lessonsPublished: 2, progress: { completed: 1 } });

    expect((await call('admin', 'patch', section('secA'), { name: { ar: 'الشعبة ب' } }).expect(409)).body).toMatchObject({ code: 'section_name_taken' });
    expect((await call('admin', 'patch', `/api/school/grades/${ids['g2']}`, { name: { ar: `${PREFIX} الأول` } }).expect(409)).body).toMatchObject({ code: 'grade_name_taken' });
    expect((await call('admin', 'patch', section('secA'), {}).expect(400)).body).toMatchObject({ code: 'nothing_to_update' });
    // The same values again: no write, no event.
    const updates = await events('registrar', 'school.sections.updated');
    await call('registrar', 'patch', section('secA'), { name: { ar: 'شعبة الفجر' }, isActive: true }).expect(200);
    expect(await events('registrar', 'school.sections.updated')).toBe(updates);
  });

  it('15: deactivating a subject, a section or a grade hides and freezes it, and activating brings everything back', async () => {
    const { classId, courseId } = links['quranA']!;
    const seen = async () => ((await call('s1', 'get', '/api/me/school').expect(200)).body.subjects as { id: string }[]).map((row) => row.id);
    const all = [links['quranA']!.id, links['islamicA']!.id, links['nationalA']!.id];
    const newExam = () => call('teacherQ', 'post', `/api/classes/${classId}/exams`, { title: { ar: 'س' }, type: 'quiz', maxScore: 10 });
    expect(await seen()).toEqual(all);

    // A subject of the section.
    const off = await call('admin', 'patch', link('quranA'), { isActive: false }).expect(200);
    expect(off.body).toMatchObject({ isActive: false, isTaught: false, classStatus: 'completed' });
    expect(await seen()).toEqual([links['islamicA']!.id, links['nationalA']!.id]);
    expect((await call('teacherQ', 'get', '/api/me/school/teaching').expect(200)).body.items).toEqual([]);
    await call('teacherQ', 'put', `/api/courses/${courseId}/curriculum`, { sections: [], looseItems: [] }).expect(403);
    expect((await newExam()).body).toMatchObject({ code: 'class_not_found' });
    await call('teacherQ', 'get', `/api/classes/${classId}`).expect(404);
    await call('teacherQ', 'get', `/api/classes/${classId}/enrollments`).expect(404);
    await call('teacherQ', 'get', `/api/classes/${classId}/gradebook`).expect(404);
    await call('teacherQ', 'get', `/api/classes/${classId}/learning-progress`).expect(404);
    await call('teacherQ', 'get', `/api/courses/${courseId}/syllabus`).expect(404);
    await call('teacherQ', 'get', `/api/exams/${ids['oral']}`).expect(404);
    await call('teacherQ', 'patch', `/api/exams/${ids['oral']}`, { maxScore: 30 }).expect(404);
    await call('teacherQ', 'put', `/api/exams/${ids['oral']}/results`, { results: [{ studentId: id('s1'), status: 'absent' }] }).expect(404);
    await call('teacherQ', 'post', `/api/classes/${classId}/final-grades`, {}).expect(404);
    expect((await call('s1', 'get', `/api/me/learning/courses/${courseId}`).expect(403)).body).toMatchObject({ code: 'not_enrolled' });
    // «my learning» lists only what opens, whatever the scope.
    for (const scope of ['', '?school=only', '?school=include']) {
      const listed = (await call('s1', 'get', `/api/me/learning${scope}`).expect(200)).body.items as { class: { id: string } }[];
      expect(listed.map((row) => row.class.id)).not.toContain(classId);
    }
    await call('s1', 'get', `/api/me/learning/items/${ids['fatiha']}`).expect(403);
    await call('s1', 'post', `/api/me/learning/items/${ids['ikhlas']}/complete`).expect(403);
    expect((await call('admin', 'get', `/api/exams/${ids['oral']}/results`).expect(200)).body.counts).toMatchObject({ scored: 1, absent: 1 });
    expect((await call('admin', 'get', section('secA', '/results')).expect(200)).body.subjects.at(-1)).toMatchObject({ id: links['quranA']!.id, isActive: false });
    expect((await call('admin', 'delete', link('quranA')).expect(409)).body).toMatchObject({ code: 'section_subject_in_use', records: { lessons: 3, exams: 2, finance: 0, progress: 1 } });
    await call('admin', 'patch', link('quranA'), { isActive: false }).expect(200);
    await call('admin', 'patch', link('quranA'), { isActive: 'true' }).expect(400);
    expect((await call('admin', 'patch', link('quranA'), { isActive: true }).expect(200)).body).toMatchObject({ isTaught: true, classStatus: 'running', stats: { students: 2, lessons: 2, exams: 2 } });
    expect(await events('admin', 'school.subjects.updated')).toBe(2);

    // The whole section, then the whole grade: no subject is taught and nothing new is taken.
    for (const [path, unit] of [
      [section('secA'), 'section'],
      [`/api/school/grades/${ids['g1']}`, 'grade'],
    ] as const) {
      await call('admin', 'patch', path, { isActive: false }).expect(200);
      expect((await call('s1', 'get', '/api/me/school').expect(200)).body).toMatchObject({ section: { id: ids['secA'], isActive: false }, subjects: [] });
      expect((await call('teacherQ', 'get', '/api/me/school/teaching').expect(200)).body.items).toEqual([]);
      await call('teacherQ', 'get', link('quranA')).expect(404);
      expect((await newExam()).body).toMatchObject({ code: 'class_not_found' });
      await call('s1', 'get', `/api/me/learning/courses/${courseId}`).expect(403);
      expect((await call('admin', 'post', section('secA', '/students'), { studentIds: [id('free')] }).expect(409)).body).toMatchObject({ code: 'unit_not_active', unit });
      expect((await call('admin', 'post', section('secA', '/subjects'), { subjectId: ids['national'] }).expect(409)).body).toMatchObject({ code: 'unit_not_active', unit });
      await call('admin', 'patch', path, { isActive: true }).expect(200);
      expect(await seen()).toEqual(all);
      expect(await enrollmentOf('quranA', 's1')).toMatchObject({ status: 'active' });
    }
    expect((await call('admin', 'get', `/api/exams/${ids['oral']}/results`).expect(200)).body.counts).toMatchObject({ scored: 1, absent: 1 });
    expect((await call('s1', 'get', '/api/me/school').expect(200)).body.subjects[0].progress).toEqual({ percent: 50, completed: 1, required: 2 });
    await call('teacherQ', 'get', link('quranA')).expect(200);
  });

  it('transfers a student: the old section closes for them, its records stay, and coming back brings them back', async () => {
    expect((await call('admin', 'post', section('secA', '/students/transfer'), { studentIds: [id('s1')], toSectionId: ids['secA'] }).expect(400)).body).toMatchObject({ code: 'transfer_same_section' });
    expect((await call('admin', 'post', section('secA', '/students/transfer'), { studentIds: [id('s3')], toSectionId: ids['secB'] }).expect(422)).body).toMatchObject({
      code: 'student_not_in_section',
      studentIds: [id('s3')],
    });
    const moved = await call('registrar', 'post', section('secA', '/students/transfer'), { studentIds: [id('s1')], toSectionId: ids['secB'] }).expect(200);
    expect(moved.body.from.counts.students).toBe(1);
    expect(moved.body.to.counts.students).toBe(2);
    expect(await enrollmentOf('quranA', 's1')).toMatchObject({ status: 'withdrawn' });
    expect(await enrollmentOf('quranB', 's1')).toMatchObject({ status: 'active', source: 'transfer' });

    expect((await call('s1', 'get', '/api/me/school').expect(200)).body.section).toMatchObject({ id: ids['secB'] });
    await call('s1', 'get', `/api/me/learning/courses/${links['quranA']!.courseId}`).expect(403);
    expect((await call('s1', 'get', `/api/me/exams?classId=${links['quranA']!.classId}`).expect(200)).body.items).toEqual([]);
    // Their marks stay with the old section, for the office and the teacher.
    const results = (await call('admin', 'get', section('secA', '/results')).expect(200)).body;
    const row = results.students.find((entry: { student: { id: string } }) => entry.student.id === id('s1'));
    expect(row).toMatchObject({ isMember: false, results: [{ exams: 2, score: 23, maxScore: 30 }, { exams: 0 }, { exams: 0 }] });
    expect((await call('teacherQ', 'get', `/api/exams/${ids['oral']}/results`).expect(200)).body.items.map((item: { student: { id: string } }) => item.student.id)).toContain(id('s1'));
    const history = await prisma.sectionStudent.findMany({ where: { studentUserId: id('s1') }, orderBy: { id: 'asc' }, select: { sectionId: true, endReason: true, transferredToId: true, leftAt: true } });
    expect(history).toEqual([
      { sectionId: ids['secA'], endReason: 'transferred', transferredToId: ids['secB'], leftAt: expect.any(Date) as Date },
      { sectionId: ids['secB'], endReason: null, transferredToId: null, leftAt: null },
    ]);
    expect(await events('registrar', 'school.students.transferred')).toBe(1);

    // A subject stopped and taught again keeps how its students joined: they never left.
    const joined = await prisma.enrollment.findFirstOrThrow({ where: { classId: links['quranB']!.classId, studentUserId: id('s1') }, select: { activatedAt: true } });
    await call('admin', 'patch', link('quranB'), { isActive: false }).expect(200);
    expect(await enrollmentOf('quranB', 's1')).toMatchObject({ status: 'completed', source: 'transfer' });
    await call('admin', 'patch', link('quranB'), { isActive: true }).expect(200);
    expect(await enrollmentOf('quranB', 's1')).toMatchObject({ status: 'active', source: 'transfer' });
    expect(await prisma.enrollment.findFirstOrThrow({ where: { classId: links['quranB']!.classId, studentUserId: id('s1') }, select: { activatedAt: true } })).toEqual(joined);

    await call('registrar', 'post', section('secB', '/students/transfer'), { studentIds: [id('s1')], toSectionId: ids['secA'] }).expect(200);
    expect((await call('s1', 'get', '/api/me/school').expect(200)).body.subjects[0].progress).toMatchObject({ completed: 1 });
    expect((await call('s1', 'get', `/api/me/exams?classId=${links['quranA']!.classId}`).expect(200)).body.items).toHaveLength(2);

    // Taken out of the school altogether.
    const left = await call('admin', 'delete', section('secA', `/students/${id('s2')}`)).expect(200);
    expect(left.body.counts.students).toBe(1);
    expect((await call('s2', 'get', '/api/me/school').expect(200)).body).toEqual({ students: [], student: null, section: null, subjects: [] });
    expect(await enrollmentOf('quranA', 's2')).toMatchObject({ status: 'withdrawn' });
    expect((await call('admin', 'delete', section('secA', `/students/${id('s2')}`)).expect(422)).body).toMatchObject({ code: 'student_not_in_section' });
  });

  it('deletes only what was never used', async () => {
    expect((await call('admin', 'delete', `/api/school/grades/${ids['g1']}`).expect(409)).body).toMatchObject({ code: 'grade_in_use', sectionCount: 3 });
    expect((await call('admin', 'delete', section('secA')).expect(409)).body).toMatchObject({ code: 'section_in_use' });
    const secC = (await call('admin', 'get', section('secC')).expect(200)).body;
    expect((await call('admin', 'delete', section('secC')).expect(409)).body).toMatchObject({ code: 'section_in_use', memberCount: 0, subjectCount: 2 });
    const spare = (secC.subjects as SectionSubject[])[0]!;
    const refused = async (records: object) => {
      const answer = await call('registrar', 'delete', `/api/school/section-subjects/${spare.id}`).expect(409);
      expect(answer.body).toMatchObject({ code: 'section_subject_in_use', records });
    };
    await call('admin', 'put', `/api/courses/${spare.courseId}/curriculum`, { sections: [{ title: { ar: 'وحدة بلا دروس' }, items: [] }], looseItems: [] }).expect(200);
    await refused({ lessons: 1 });
    await call('admin', 'put', `/api/courses/${spare.courseId}/curriculum`, { sections: [], looseItems: [] }).expect(200);
    const slot = await prisma.classSchedule.create({
      data: { classId: spare.classId, weekday: 1, startTime: new Date('1970-01-01T08:00:00Z'), endTime: new Date('1970-01-01T09:00:00Z'), effectiveFrom: new Date('2026-01-01') },
      select: { id: true },
    });
    await refused({ lessons: 1 });
    await prisma.classSchedule.delete({ where: { id: slot.id } });
    const pricing = await prisma.feePlan.create({ data: { name: { ar: `${PREFIX} خطة فصل` }, lines: [], installments: [], classId: spare.classId }, select: { id: true } });
    await refused({ finance: 1 });
    await prisma.feePlan.delete({ where: { id: pricing.id } });

    for (const row of secC.subjects as SectionSubject[]) {
      await call('registrar', 'delete', `/api/school/section-subjects/${row.id}`).expect(204);
      expect(await prisma.course.count({ where: { id: row.courseId } })).toBe(0);
      expect(await prisma.class.count({ where: { id: row.classId } })).toBe(0);
    }
    expect(await events('registrar', 'school.subjects.removed')).toBe(2);
    await call('admin', 'delete', section('secC')).expect(204);
    await call('admin', 'get', section('secC')).expect(404);

    const empty = await call('admin', 'post', '/api/school/grades', { name: { ar: `${PREFIX} للحذف` } }).expect(201);
    expect((await call('admin', 'post', `/api/school/grades/${empty.body.id}/subjects`, { subjectId: ids['quran'] }).expect(409)).body).toMatchObject({ code: 'grade_without_sections' });
    await call('admin', 'delete', `/api/school/grades/${empty.body.id}`).expect(204);
    expect((await call('admin', 'delete', `/api/school/grades/${empty.body.id}`).expect(404)).body).toMatchObject({ code: 'grade_not_found' });
    expect((await call('admin', 'delete', '/api/school/grades/not-a-uuid')).status).toBe(400);
  });

  // --- 16: the courses go on as before ---------------------------------------------------------------------------

  it('16: free and paid courses, the catalogs and the course list work as before and never show a school subject', async () => {
    const hidden = Object.values(links).map((row) => row.courseId);
    const courseOf = async (suffix: string, feePlanId: string | null) => {
      const course = await prisma.course.create({ data: { code: `${PREFIX}-${suffix}`.slice(0, 32), name: { ar: `${PREFIX} دورة ${suffix}` }, status: 'published', enrollmentFeePlanId: feePlanId }, select: { id: true } });
      courseIds.push(course.id);
      const klass = await prisma.class.create({
        data: { courseId: course.id, code: `${PREFIX}-K${suffix}`.slice(0, 32), name: { ar: 'فصل' }, capacity: 5, status: 'open', selfEnrollment: true },
        select: { id: true },
      });
      return { courseId: course.id, classId: klass.id };
    };
    const plan = (
      await call('admin', 'post', '/api/fee-plans', {
        name: { ar: `${PREFIX} خطة` },
        lines: [{ description: { ar: 'رسوم' }, amount: 100 }],
        installments: [{ percent: 100, dueOffsetDays: 0 }],
      }).expect(201)
    ).body as { id: string };
    planIds.push(plan.id);
    const free = await courseOf('F', null);
    const paid = await courseOf('P', plan.id);

    // Both catalogs' searches by the run's prefix find the two courses and none of the hidden ones.
    const catalog = (await call('s1', 'get', `/api/catalog/courses?limit=50&q=${encodeURIComponent(PREFIX)}`).expect(200)).body.items as { id: string }[];
    expect(catalog.map((row) => row.id)).toEqual(expect.arrayContaining([free.courseId, paid.courseId]));
    for (const course of hidden) expect(catalog.map((row) => row.id)).not.toContain(course);
    await call('s1', 'get', `/api/catalog/courses/${hidden[0]}`).expect(404);
    const list = (await call('admin', 'get', `/api/courses?limit=100&q=${encodeURIComponent(PREFIX)}`).expect(200)).body.items as { id: string }[];
    expect(list.map((row) => row.id)).toEqual(expect.arrayContaining([free.courseId, paid.courseId]));
    for (const course of hidden) expect(list.map((row) => row.id)).not.toContain(course);
    // Moving a course swaps it with the next course the office sees, never with a hidden one between them.
    await call('admin', 'post', `/api/courses/${paid.courseId}/move`, { direction: 'up' }).expect(200);
    const order = ((await call('admin', 'get', `/api/courses?sort=position&limit=100&q=${encodeURIComponent(PREFIX)}`).expect(200)).body.items as { id: string }[]).map((row) => row.id);
    expect(order.indexOf(paid.courseId)).toBeLessThan(order.indexOf(free.courseId));

    // The same student, in a section, enrolls in a free course at once and asks for a paid one.
    expect((await call('s1', 'post', `/api/catalog/classes/${free.classId}/enroll`, {})).body).toMatchObject({ outcome: 'enrolled' });
    expect((await call('s1', 'post', `/api/catalog/classes/${paid.classId}/enroll`, {})).body).toMatchObject({ outcome: 'requested' });
    expect((await call('s1', 'post', `/api/catalog/classes/${links['quranB']!.classId}/enroll`, {})).body).toMatchObject({ statusCode: 404, code: 'class_not_found' });
    const requests = (await call('admin', 'get', `/api/enrollment-requests?state=pending_payment&limit=100`).expect(200)).body.items as { student: { id: string } }[];
    expect(requests.some((row) => row.student.id === id('s1'))).toBe(true);

    // «دوراتي» and «مدرستي» side by side, without mixing.
    const courses = ((await call('s1', 'get', '/api/me/learning?school=exclude').expect(200)).body.items as { course: { id: string } }[]).map((row) => row.course.id);
    expect(courses).toEqual([free.courseId]);
    expect((await call('s1', 'get', '/api/me/school').expect(200)).body.subjects).toHaveLength(3);
  });

  it('UX-07 (D-R216): the overview tells the setup wizard what each step still lacks, step by step', async () => {
    type Gap = { count: number; first: { id: string } | null };
    type Setup = { gradesWithoutSections: Gap; sectionsWithoutSubjects: Gap; subjectsWithoutTeacher: Gap; sectionsWithoutStudents: Gap; sectionSubjects: number };
    const setup = async () => (await call('registrar', 'get', '/api/school/overview').expect(200)).body.setup as Setup;
    const counts = (value: Setup) => [value.gradesWithoutSections.count, value.sectionsWithoutSubjects.count, value.subjectsWithoutTeacher.count, value.sectionsWithoutStudents.count, value.sectionSubjects];

    const before = counts(await setup());
    const grade = (await call('admin', 'post', '/api/school/grades', { name: { ar: `${PREFIX} UX07` } }).expect(201)).body.id as string;
    let now = await setup();
    expect(counts(now)).toEqual([before[0]! + 1, before[1], before[2], before[3], before[4]]);

    const sec = (await call('admin', 'post', '/api/school/sections', { gradeId: grade, name: { ar: 'الشعبة أ' } }).expect(201)).body.id as string;
    now = await setup();
    expect(counts(now)).toEqual([before[0], before[1]! + 1, before[2], before[3]! + 1, before[4]]);

    const link = (await call('admin', 'post', `/api/school/sections/${sec}/subjects`, { subjectId: ids['quran'] }).expect(201)).body.id as string;
    now = await setup();
    expect(counts(now)).toEqual([before[0], before[1], before[2]! + 1, before[3]! + 1, before[4]! + 1]);

    await call('admin', 'put', `/api/school/section-subjects/${link}/teacher`, { teacherUserId: id('teacherQ') }).expect(200);
    await call('admin', 'post', `/api/school/sections/${sec}/students`, { studentIds: [id('race1')] }).expect(200);
    now = await setup();
    expect(counts(now)).toEqual([before[0], before[1], before[2], before[3], before[4]! + 1]);

    // Deactivating the grade takes its section out of every count, and nothing of it is named first.
    await call('admin', 'delete', `/api/school/sections/${sec}/students/${id('race1')}`).expect(200);
    await call('admin', 'patch', `/api/school/grades/${grade}`, { isActive: false }).expect(200);
    now = await setup();
    expect(counts(now)).toEqual(before);
    for (const gap of [now.gradesWithoutSections, now.sectionsWithoutSubjects, now.subjectsWithoutTeacher, now.sectionsWithoutStudents]) expect(gap.first?.id).not.toBe(sec);
    expect(now.gradesWithoutSections.first?.id).not.toBe(grade);

    // Students and teachers never read it.
    await call('s1', 'get', '/api/school/overview').expect(403);
    await call('teacherQ', 'get', '/api/school/overview').expect(403);
  });
});
