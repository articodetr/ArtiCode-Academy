// TEST-400 — TSK-097, the school year through the real API and database (roadmap §4w, D-R219..D-R225): the office
// prices the next grade, previews and closes a section's year; the student who passed every subject moves up WAITING
// with an invoice, the other repeats in fresh classes; the old classes keep their grades and leave every course list;
// activation is refused until the invoice is paid; the transcript reads the frozen year for exactly the four readers;
// a repeater is promoted by hand. Final grades are written straight into the database (the gradebook has its own
// suites). Skipped when no database is reachable; every fixture carries a unique prefix and is deleted at the end.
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
const PREFIX = `SYR${RUN}`;
const PASSWORD = 'Correct-Horse-Battery-9';
const USER_AGENT = 'TEST-400 supertest';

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

type Method = 'get' | 'post' | 'put' | 'patch' | 'delete';

describe.skipIf(!available)('TSK-097 — the school year: close, promote, activate, transcript (e2e, TEST-400)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaClient;
  let passwords: PasswordService;
  const userIds: string[] = [];
  const roleIds: string[] = [];
  const subjectIds: string[] = [];
  const planIds: string[] = [];
  const createdSchemes: string[] = [];
  const fx: Record<string, string> = {};
  const tokens: Record<string, string> = {};
  const ids: Record<string, string> = {};
  let schemeId = '';

  const email = (name: string) => `${name.toLowerCase()}-${RUN.toLowerCase()}@example.test`;
  const id = (name: string) => fx[name]!;
  const call = (who: string, method: Method, path: string, body?: object) => {
    const req = request(app.getHttpServer())[method](path).set({ Authorization: `Bearer ${tokens[who]}`, 'User-Agent': USER_AGENT });
    return body === undefined ? req : req.send(body);
  };
  const events = (action: string) => prisma.auditLog.count({ where: { actorUserId: { in: userIds }, action } });
  const linksOf = (sectionId: string) => prisma.sectionSubject.findMany({ where: { sectionId }, orderBy: { id: 'asc' }, select: { id: true, classId: true, courseId: true } });

  async function createUser(name: string, roleKeys: string[], extraRoleIds: string[] = []): Promise<void> {
    const roles = await prisma.role.findMany({ where: { key: { in: roleKeys } }, select: { id: true } });
    const user = await prisma.user.create({
      data: {
        email: email(name),
        fullName: `${PREFIX} ${name}`,
        passwordHash: await passwords.hash(PASSWORD),
        status: 'active',
        roles: { create: [...roles.map((role) => role.id), ...extraRoleIds].map((roleId) => ({ roleId })) },
      },
      select: { id: true },
    });
    userIds.push(user.id);
    fx[name] = user.id;
    const res = await request(app.getHttpServer()).post('/api/auth/login').set({ 'User-Agent': USER_AGENT }).send({ identifier: email(name), password: PASSWORD }).expect(200);
    tokens[name] = res.body.accessToken as string;
  }

  async function customRole(suffix: string, keys: string[]): Promise<string> {
    const role = await prisma.role.create({
      data: { key: `test_syr_${suffix}_${RUN.toLowerCase()}`, label: { ar: `دور ${suffix}` }, permissions: { create: keys.map((permissionKey) => ({ permissionKey })) } },
      select: { id: true },
    });
    roleIds.push(role.id);
    return role.id;
  }

  /** A final grade fixed straight in the database for a student's enrollment in a class. */
  async function finalize(classId: string, student: string, percent: number, isPass: boolean): Promise<void> {
    const enrollment = await prisma.enrollment.findUniqueOrThrow({ where: { classId_studentUserId: { classId, studentUserId: id(student) } }, select: { id: true } });
    await prisma.finalGrade.create({
      data: { enrollmentId: enrollment.id, percent, schemeId, bandLabel: { ar: isPass ? 'ناجح' : 'راسب' }, bandLetter: isPass ? 'B' : 'F', isPass, breakdown: [], finalizedById: id('admin') },
    });
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication<NestExpressApplication>(APP_CREATE_OPTIONS);
    configureApp(app);
    await app.init();
    prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: DATABASE_URL! }) });
    passwords = new PasswordService();

    await createUser('admin', ['academy_admin']);
    // Builds, places and closes, but holds no fee-plan key.
    await createUser('registrar', [], [await customRole('registrar', ['classes.manage', 'enrollments.manage', 'grades.read_all'])]);
    await createUser('teacher1', ['teacher']);
    await createUser('teacher2', ['teacher']);
    await createUser('s1', ['student']);
    await createUser('s2', ['student']);
    await createUser('parent', ['guardian']);
    await prisma.guardianStudent.create({ data: { guardianUserId: id('parent'), studentUserId: id('s1'), relationship: 'father' } });

    const scheme = await prisma.gradeScheme.findFirst({ where: { isActive: true }, select: { id: true } });
    if (scheme) schemeId = scheme.id;
    else {
      const created = await prisma.gradeScheme.create({ data: { name: { ar: `${PREFIX} مقياس` }, isActive: true }, select: { id: true } });
      createdSchemes.push(created.id);
      schemeId = created.id;
    }
    const plan = await prisma.feePlan.create({
      data: { name: { ar: `${PREFIX} رسوم الصف الثاني` }, lines: [{ description: { ar: 'رسوم' }, amount: 300 }], installments: [{ percent: 100, dueOffsetDays: 0 }], createdById: id('admin') },
      select: { id: true },
    });
    planIds.push(plan.id);
    ids['plan'] = plan.id;
  }, 60_000);

  afterAll(async () => {
    try {
      if (prisma) {
        const ofRun = { name: { path: ['ar'], string_starts_with: PREFIX } };
        const sections = await prisma.schoolSection.findMany({ where: { grade: ofRun }, select: { id: true } });
        const sectionIds = sections.map((row) => row.id);
        const links = await prisma.sectionSubject.findMany({ where: { sectionId: { in: sectionIds } }, select: { courseId: true } });
        const courseIds = links.map((row) => row.courseId);
        const closings = await prisma.schoolYearClosing.findMany({ where: { sectionId: { in: sectionIds } }, select: { id: true } });
        const closingIds = closings.map((row) => row.id);
        await prisma.schoolYearClass.deleteMany({ where: { closingId: { in: closingIds } } });
        await prisma.schoolYearRecord.deleteMany({ where: { closingId: { in: closingIds } } });
        await prisma.schoolYearClosing.deleteMany({ where: { id: { in: closingIds } } });
        await prisma.sectionStudent.deleteMany({ where: { OR: [{ sectionId: { in: sectionIds } }, { transferredToId: { in: sectionIds } }] } });
        await prisma.sectionSubject.deleteMany({ where: { sectionId: { in: sectionIds } } });
        await prisma.payment.deleteMany({ where: { invoice: { studentUserId: { in: userIds } } } });
        await prisma.invoice.deleteMany({ where: { studentUserId: { in: userIds } } });
        const classes = await prisma.class.findMany({ where: { courseId: { in: courseIds } }, select: { id: true } });
        const classIds = classes.map((row) => row.id);
        await prisma.lesson.deleteMany({ where: { classId: { in: classIds } } });
        await prisma.enrollment.deleteMany({ where: { classId: { in: classIds } } });
        await prisma.class.deleteMany({ where: { id: { in: classIds } } });
        await prisma.course.deleteMany({ where: { id: { in: courseIds } } });
        await prisma.schoolSection.deleteMany({ where: { id: { in: sectionIds } } });
        await prisma.schoolGrade.deleteMany({ where: ofRun });
        await prisma.feePlan.deleteMany({ where: { id: { in: planIds } } });
        await prisma.subject.deleteMany({ where: { id: { in: subjectIds } } });
        if (createdSchemes.length > 0) await prisma.gradeScheme.deleteMany({ where: { id: { in: createdSchemes } } });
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

  it('1: builds two grades with a same-named section, two subjects with their teachers and places two students', async () => {
    for (const [key, ar] of [
      ['g1', 'الصف الأول'],
      ['g2', 'الصف الثاني'],
    ] as const) {
      const grade = await call('admin', 'post', '/api/school/grades', { name: { ar: `${PREFIX} ${ar}` } }).expect(201);
      ids[key] = grade.body.id as string;
      const section = await call('admin', 'post', '/api/school/sections', { gradeId: ids[key], name: { ar: 'أ' } }).expect(201);
      ids[`${key}a`] = section.body.id as string;
    }
    for (const [key, ar] of [
      ['math', 'الرياضيات'],
      ['arabic', 'اللغة العربية'],
    ] as const) {
      const res = await call('admin', 'post', '/api/subjects', { name: { ar: `${PREFIX} ${ar}` } }).expect(201);
      ids[key] = res.body.id as string;
      subjectIds.push(ids[key]);
    }
    for (const [section, teacher] of [
      ['g1a', 'teacher1'],
      ['g2a', 'teacher2'],
    ] as const) {
      for (const subject of ['math', 'arabic']) {
        await call('admin', 'post', `/api/school/sections/${ids[section]}/subjects`, { subjectId: ids[subject], teacherUserId: id(teacher) }).expect(201);
      }
    }
    await call('admin', 'post', `/api/school/sections/${ids['g1a']}/students`, { studentIds: [id('s1'), id('s2')] }).expect(200);
  });

  it('2: prices the next grade with a fee plan — `fee_plans.manage` too; the plan then cannot be deleted', async () => {
    expect((await call('registrar', 'patch', `/api/school/grades/${ids['g2']}`, { feePlanId: ids['plan'] }).expect(403)).body).toMatchObject({ code: 'permission_denied' });
    const priced = await call('admin', 'patch', `/api/school/grades/${ids['g2']}`, { feePlanId: ids['plan'] }).expect(200);
    expect(priced.body.feePlanId).toBe(ids['plan']);
    expect((await call('admin', 'delete', `/api/fee-plans/${ids['plan']}`).expect(409)).body).toMatchObject({ code: 'fee_plan_in_use', gradeCount: 1 });
  });

  it('3: previews the year — the student who passed every subject is preselected, the other is not', async () => {
    const [math, arabic] = await linksOf(ids['g1a']!);
    await finalize(math!.classId, 's1', 85, true);
    await finalize(arabic!.classId, 's1', 92, true);
    await finalize(math!.classId, 's2', 40, false);
    ids['oldMathClass'] = math!.classId;

    const preview = await call('registrar', 'get', `/api/school/sections/${ids['g1a']}/year`).expect(200);
    expect(preview.body).toMatchObject({ blocker: null, nextGrade: { id: ids['g2'] }, nextSection: { id: ids['g2a'] }, feePlan: { id: ids['plan'], total: '300.00' }, closedYears: [] });
    expect(preview.body.suggestedName).toMatch(/^\d{4}\/\d{4}$/);
    const byId = new Map((preview.body.students as Array<{ student: { id: string }; passed: boolean; average: number | null; failing: unknown[] }>).map((row) => [row.student.id, row]));
    expect(byId.get(id('s1'))).toMatchObject({ passed: true, average: 88.5, failing: [] });
    expect(byId.get(id('s2'))).toMatchObject({ passed: false, average: 40 });
    expect(byId.get(id('s2'))!.failing).toHaveLength(2);
    await call('teacher1', 'get', `/api/school/sections/${ids['g1a']}/year`).expect(403);
  });

  it('4: closes the year — frozen records, rotated classes, a waiting promotion with an invoice, a repeater in the new classes', async () => {
    const before = await linksOf(ids['g1a']!);
    const res = await call('registrar', 'post', `/api/school/sections/${ids['g1a']}/year/close`, { name: '  2026/2027 ', promote: [id('s1')] }).expect(200);
    expect(res.body).toMatchObject({ promoted: 1, repeated: 1, completed: 0, invoices: 1, classes: 2 });
    ids['closing'] = res.body.closingId as string;
    expect(await events('school.year.closed')).toBe(1);

    // The frozen year.
    const records = await prisma.schoolYearRecord.findMany({ where: { closingId: ids['closing'] }, select: { studentUserId: true, result: true, average: true, toSectionId: true } });
    expect(records.find((row) => row.studentUserId === id('s1'))).toMatchObject({ result: 'promoted', toSectionId: ids['g2a'] });
    expect(records.find((row) => row.studentUserId === id('s2'))).toMatchObject({ result: 'repeated', toSectionId: null });
    expect((await prisma.schoolYearClosing.findUniqueOrThrow({ where: { id: ids['closing'] }, select: { name: true } })).name).toBe('2026/2027');

    // Each subject runs a fresh class on the same course with the same teacher; the old one is completed and kept.
    const after = await linksOf(ids['g1a']!);
    for (const [index, link] of after.entries()) {
      expect(link.courseId).toBe(before[index]!.courseId);
      expect(link.classId).not.toBe(before[index]!.classId);
      const fresh = await prisma.class.findUniqueOrThrow({ where: { id: link.classId }, select: { status: true, teachers: { select: { teacherUserId: true, role: true } } } });
      expect(fresh).toMatchObject({ status: 'running', teachers: [{ teacherUserId: id('teacher1'), role: 'lead' }] });
      expect((await prisma.class.findUniqueOrThrow({ where: { id: before[index]!.classId }, select: { status: true } })).status).toBe('completed');
    }
    expect(await prisma.schoolYearClass.count({ where: { closingId: ids['closing'] } })).toBe(2);
    // The old grades stay with the old class.
    expect(await prisma.finalGrade.count({ where: { enrollment: { classId: ids['oldMathClass'] } } })).toBe(2);
    // The repeater is active in the new classes; the promoted student is in none.
    expect(await prisma.enrollment.count({ where: { studentUserId: id('s2'), status: 'active', classId: { in: after.map((link) => link.classId) } } })).toBe(2);
    expect(await prisma.enrollment.count({ where: { studentUserId: id('s1'), status: 'active' } })).toBe(0);

    // The promoted student waits in the next grade's same-named section with an issued invoice.
    const waiting = await prisma.sectionStudent.findFirstOrThrow({ where: { studentUserId: id('s1'), leftAt: null }, select: { sectionId: true, status: true, invoice: { select: { status: true, totalAmount: true } } } });
    expect(waiting).toMatchObject({ sectionId: ids['g2a'], status: 'waiting', invoice: { status: 'issued' } });
    expect(waiting.invoice!.totalAmount.toFixed(2)).toBe('300.00');
    expect(await prisma.notification.count({ where: { recipientUserId: id('s1'), eventKey: 'school.promoted' } })).toBe(1);
    expect(await prisma.notification.count({ where: { recipientUserId: id('parent'), eventKey: 'school.promoted' } })).toBe(1);
  });

  it('5: the closed year’s class leaves every course list, and the same name cannot close twice', async () => {
    const courses = await call('admin', 'get', '/api/classes?school=exclude&limit=100').expect(200);
    expect((courses.body.items as Array<{ id: string }>).some((row) => row.id === ids['oldMathClass'])).toBe(false);
    const school = await call('admin', 'get', '/api/classes?school=only&limit=100&status=completed').expect(200);
    expect((school.body.items as Array<{ id: string }>).some((row) => row.id === ids['oldMathClass'])).toBe(true);
    expect((await call('registrar', 'post', `/api/school/sections/${ids['g1a']}/year/close`, { name: '2026/2027', promote: [] }).expect(409)).body).toMatchObject({ code: 'year_name_taken' });
    expect((await call('registrar', 'post', `/api/school/sections/${ids['g1a']}/year/close`, { name: '2027/2028', promote: [id('s1')] }).expect(422)).body).toMatchObject({ code: 'student_not_in_section' });
  });

  it('6: «مدرستي» of a waiting student shows what is due and nothing of the new grade', async () => {
    const mine = await call('s1', 'get', '/api/me/school').expect(200);
    expect(mine.body.section).toMatchObject({ id: ids['g2a'], status: 'waiting', payment: { paymentState: 'unpaid', total: '300.00', balance: '300.00' } });
    expect(mine.body.subjects).toEqual([]);
    const placed = await call('admin', 'get', `/api/school/students?sectionId=${ids['g2a']}`).expect(200);
    expect(placed.body.items).toMatchObject([{ student: { id: id('s1') }, waiting: true }]);
    // A waiting member is not a current member: the section counts nobody yet.
    expect((await call('admin', 'get', `/api/school/sections/${ids['g2a']}`).expect(200)).body.counts.students).toBe(0);
  });

  it('7: activation waits for the payment, then enrolls the student in the new grade', async () => {
    const list = await call('registrar', 'get', '/api/school/waiting').expect(200);
    const row = (list.body.items as Array<{ membershipId: string; student: { id: string }; invoice: { id: string; paymentState: string }; activatable: boolean }>).find((item) => item.student.id === id('s1'))!;
    expect(row).toMatchObject({ activatable: false, invoice: { paymentState: 'unpaid' } });
    expect((await call('registrar', 'post', `/api/school/memberships/${row.membershipId}/activate`).expect(409)).body).toMatchObject({ code: 'payment_required', balance: '300.00' });

    await call('admin', 'post', `/api/invoices/${row.invoice.id}/payments`, { amount: 300, method: 'cash' }).expect(201);
    const activated = await call('registrar', 'post', `/api/school/memberships/${row.membershipId}/activate`).expect(200);
    expect(activated.body).toMatchObject({ section: { id: ids['g2a'] }, invoice: { paymentState: 'paid' } });
    expect((await call('registrar', 'post', `/api/school/memberships/${row.membershipId}/activate`).expect(409)).body).toMatchObject({ code: 'membership_not_waiting' });
    const g2 = await linksOf(ids['g2a']!);
    expect(await prisma.enrollment.count({ where: { studentUserId: id('s1'), status: 'active', classId: { in: g2.map((link) => link.classId) } } })).toBe(2);
    expect((await call('s1', 'get', '/api/me/school').expect(200)).body.subjects).toHaveLength(2);
    expect(await events('school.students.activated')).toBe(1);
    expect(await prisma.notification.count({ where: { recipientUserId: id('s1'), eventKey: 'school.activated' } })).toBe(1);
  });

  it('8: the transcript — the frozen year and the current one, for the student, the guardian, the office and their teachers only', async () => {
    const own = await call('s1', 'get', `/api/school/students/${id('s1')}/transcript`).expect(200);
    expect(own.body.current).toMatchObject({ section: { id: ids['g2a'] }, status: 'active', subjects: [{ percent: null }, { percent: null }] });
    expect(own.body.years).toHaveLength(1);
    expect(own.body.years[0]).toMatchObject({ name: '2026/2027', result: 'promoted', average: 88.5 });
    expect((own.body.years[0].subjects as Array<{ percent: number }>).map((line) => line.percent).sort()).toEqual([85, 92]);

    await call('parent', 'get', `/api/school/students/${id('s1')}/transcript`).expect(200);
    await call('admin', 'get', `/api/school/students/${id('s1')}/transcript`).expect(200);
    await call('teacher2', 'get', `/api/school/students/${id('s1')}/transcript`).expect(200);
    // The previous year's teacher and another student read nothing.
    expect((await call('teacher1', 'get', `/api/school/students/${id('s1')}/transcript`).expect(404)).body).toMatchObject({ code: 'student_not_found' });
    await call('s2', 'get', `/api/school/students/${id('s1')}/transcript`).expect(404);
    const repeater = await call('s2', 'get', `/api/school/students/${id('s2')}/transcript`).expect(200);
    expect(repeater.body.years[0]).toMatchObject({ result: 'repeated', average: 40 });
  });

  it('9: promotes a repeater by hand; the last grade has nowhere to promote to', async () => {
    const res = await call('registrar', 'post', `/api/school/sections/${ids['g1a']}/promote`, { studentIds: [id('s2')] }).expect(200);
    expect(res.body).toMatchObject({ promoted: 1, invoices: 1, toSection: { id: ids['g2a'] } });
    expect(await prisma.enrollment.count({ where: { studentUserId: id('s2'), status: 'active' } })).toBe(0);
    expect(await events('school.students.promoted')).toBe(1);
    expect((await call('registrar', 'post', `/api/school/sections/${ids['g2a']}/promote`, { studentIds: [id('s1')] }).expect(422)).body).toMatchObject({ code: 'last_grade' });
    const last = await call('registrar', 'get', `/api/school/sections/${ids['g2a']}/year`).expect(200);
    expect(last.body).toMatchObject({ nextGrade: null, nextSection: null, blocker: null });
  });
});
