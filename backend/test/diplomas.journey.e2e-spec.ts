// TEST-404 — TSK-098, a diploma through the real API and database (roadmap §4x, D-R226..D-R237): the office builds a
// sequential two-course diploma, prices it and opens a batch whose hidden classes stay off the course lists and refuse
// direct edits; a student joins, is refused activation until the invoice is paid, then studies the first course only;
// fixing its final grades (API-127) moves them to the second, and fixing the second issues the diploma certificate;
// «My diplomas», the transcript (exactly its four readers) and the public verification read it; a second request is
// rejected and its invoice cancelled. Skipped when no database is reachable; every fixture carries a unique prefix and
// is deleted at the end.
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
const PREFIX = `DIP${RUN}`;
const PASSWORD = 'Correct-Horse-Battery-9';
const USER_AGENT = 'TEST-404 supertest';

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

describe.skipIf(!available)('TSK-098 — a diploma: batch, paid enrollment, course progression, certificate, transcript (e2e, TEST-404)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaClient;
  let passwords: PasswordService;
  const userIds: string[] = [];
  const courseIds: string[] = [];
  const fx: Record<string, string> = {};
  const tokens: Record<string, string> = {};
  const ids: Record<string, string> = {};
  let watermark = '';

  const email = (name: string) => `${name.toLowerCase()}-${RUN.toLowerCase()}@example.test`;
  const id = (name: string) => fx[name]!;
  const call = (who: string, method: Method, path: string, body?: object) => {
    const req = request(app.getHttpServer())[method](path).set({ Authorization: `Bearer ${tokens[who]}`, 'User-Agent': USER_AGENT });
    return body === undefined ? req : req.send(body);
  };
  const events = (action: string) => prisma.auditLog.count({ where: { id: { gt: watermark }, actorUserId: { in: userIds }, action } });
  const classOf = (course: string) => prisma.diplomaBatchClass.findFirstOrThrow({ where: { batchId: ids['batch'], courseId: ids[course] }, select: { classId: true } }).then((row) => row.classId);
  const heldClasses = async (student: string) =>
    (await prisma.enrollment.findMany({ where: { studentUserId: id(student), status: 'active', class: { diplomaBatchClasses: { some: { batchId: ids['batch'] } } } }, select: { classId: true } })).map(
      (row) => row.classId,
    );

  async function createUser(name: string, roleKeys: string[]): Promise<void> {
    const roles = await prisma.role.findMany({ where: { key: { in: roleKeys } }, select: { id: true } });
    const user = await prisma.user.create({
      data: {
        email: email(name),
        fullName: `${PREFIX} ${name}`,
        passwordHash: await passwords.hash(PASSWORD),
        status: 'active',
        roles: { create: roles.map((role) => ({ roleId: role.id })) },
      },
      select: { id: true },
    });
    userIds.push(user.id);
    fx[name] = user.id;
    const res = await request(app.getHttpServer()).post('/api/auth/login').set({ 'User-Agent': USER_AGENT }).send({ identifier: email(name), password: PASSWORD }).expect(200);
    tokens[name] = res.body.accessToken as string;
  }

  /** One weighted exam scored, published and the class's final grades fixed through the API (as the teacher would). */
  async function passCourse(course: string, student: string, score: number): Promise<void> {
    const classId = await classOf(course);
    const exam = await call('admin', 'post', `/api/classes/${classId}/exams`, { title: { ar: 'النهائي' }, type: 'final', maxScore: 100, weight: 100 }).expect(201);
    const examId = exam.body.id as string;
    await call('admin', 'post', `/api/exams/${examId}/status`, { action: 'schedule' }).expect(200);
    await call('admin', 'put', `/api/exams/${examId}/results`, { results: [{ studentId: id(student), status: 'scored', score }] }).expect(200);
    await call('admin', 'post', `/api/exams/${examId}/status`, { action: 'publish' }).expect(200);
    await call('admin', 'post', `/api/classes/${classId}/final-grades`, {}).expect(200);
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication<NestExpressApplication>(APP_CREATE_OPTIONS);
    configureApp(app);
    await app.init();
    prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: DATABASE_URL! }) });
    passwords = new PasswordService();
    watermark = (await prisma.auditLog.findFirst({ orderBy: { id: 'desc' }, select: { id: true } }))?.id ?? '00000000-0000-0000-0000-000000000000';

    await createUser('admin', ['academy_admin']);
    await createUser('teacher1', ['teacher']);
    await createUser('teacher2', ['teacher']);
    await createUser('s1', ['student']);
    await createUser('s2', ['student']);
    await createUser('parent', ['guardian']);
    await prisma.guardianStudent.create({ data: { guardianUserId: id('parent'), studentUserId: id('s1'), relationship: 'father' } });

    if (!(await prisma.gradeScheme.findFirst({ where: { isDefault: true }, select: { id: true } }))) throw new Error('the dev DB needs its default grade scheme — run npm run prisma:seed');
    for (const [key, ar] of [
      ['a', 'أساسيات البرمجة'],
      ['b', 'قواعد البيانات'],
    ] as const) {
      const course = await prisma.course.create({ data: { code: `${PREFIX}-${key.toUpperCase()}`, name: { ar: `${PREFIX} ${ar}` }, description: { ar: `وصف ${ar}` }, status: 'published' }, select: { id: true } });
      courseIds.push(course.id);
      ids[key] = course.id;
      await prisma.courseSyllabusItem.create({ data: { courseId: course.id, sortOrder: 1, kind: 'text', title: { ar: 'الدرس الأول' }, content: { body: { ar: 'نص' } } } });
    }
    const plan = await prisma.feePlan.create({
      data: { name: { ar: `${PREFIX} رسوم الدبلوم` }, lines: [{ description: { ar: 'رسوم' }, amount: 500 }], installments: [{ percent: 100, dueOffsetDays: 0 }], createdById: id('admin') },
      select: { id: true },
    });
    ids['plan'] = plan.id;
  }, 90_000);

  afterAll(async () => {
    try {
      if (prisma) {
        const diplomaIds = ids['diplomaId'] ? [ids['diplomaId']] : [];
        const batchClasses = await prisma.diplomaBatchClass.findMany({ where: { diplomaId: { in: diplomaIds } }, select: { classId: true } });
        const classIds = batchClasses.map((row) => row.classId);
        await prisma.certificate.deleteMany({ where: { studentUserId: { in: userIds } } });
        await prisma.finalGrade.deleteMany({ where: { enrollment: { classId: { in: classIds } } } });
        await prisma.examResult.deleteMany({ where: { exam: { classId: { in: classIds } } } });
        await prisma.exam.deleteMany({ where: { classId: { in: classIds } } });
        await prisma.diplomaEnrollment.deleteMany({ where: { diplomaId: { in: diplomaIds } } });
        await prisma.payment.deleteMany({ where: { invoice: { studentUserId: { in: userIds } } } });
        await prisma.invoice.deleteMany({ where: { studentUserId: { in: userIds } } });
        await prisma.enrollment.deleteMany({ where: { classId: { in: classIds } } });
        await prisma.diplomaBatchClass.deleteMany({ where: { diplomaId: { in: diplomaIds } } });
        await prisma.diplomaBatch.deleteMany({ where: { diplomaId: { in: diplomaIds } } });
        await prisma.class.deleteMany({ where: { id: { in: classIds } } });
        await prisma.diplomaCourse.deleteMany({ where: { diplomaId: { in: diplomaIds } } });
        await prisma.diploma.deleteMany({ where: { id: { in: diplomaIds } } });
        await prisma.courseSyllabusItem.deleteMany({ where: { courseId: { in: courseIds } } });
        await prisma.course.deleteMany({ where: { id: { in: courseIds } } });
        if (ids['plan']) await prisma.feePlan.deleteMany({ where: { id: ids['plan'] } });
      }
    } finally {
      if (userIds.length > 0) {
        await prisma.notification.deleteMany({ where: { recipientUserId: { in: userIds } } });
        await prisma.guardianStudent.deleteMany({ where: { guardianUserId: { in: userIds } } });
        await prisma.user.deleteMany({ where: { id: { in: userIds } } });
      }
      await prisma?.$disconnect();
      await app?.close();
    }
  }, 90_000);

  it('1: builds a sequential diploma — published courses only, published with its courses, priced', async () => {
    const created = await call('admin', 'post', '/api/diplomas', { name: { ar: `${PREFIX} دبلوم تطوير الويب` }, sequential: true }).expect(201);
    ids['diplomaId'] = created.body.id as string;
    ids['diploma'] = created.body.code as string;
    expect(created.body).toMatchObject({ status: 'draft', sequential: true, courses: [], batchCount: 0 });
    expect(created.body.code).toMatch(/^DIP-\d{5}$/);
    // Nothing to publish yet.
    expect((await call('admin', 'post', `/api/diplomas/${ids['diplomaId']}/status`, { action: 'publish' }).expect(409)).body.code).toBe('diploma_without_courses');
    // A course twice is refused before any write.
    expect((await call('admin', 'put', `/api/diplomas/${ids['diplomaId']}/courses`, { courseIds: [ids['a'], ids['a']] }).expect(400)).body.code).toBe('courses_invalid');
    const courses = await call('admin', 'put', `/api/diplomas/${ids['diplomaId']}/courses`, { courseIds: [ids['a'], ids['b']] }).expect(200);
    expect(courses.body.courses.map((course: { id: string; position: number }) => [course.id, course.position])).toEqual([
      [ids['a'], 1],
      [ids['b'], 2],
    ]);
    await call('admin', 'patch', `/api/diplomas/${ids['diplomaId']}`, { enrollmentFeePlanId: ids['plan'] }).expect(200);
    const published = await call('admin', 'post', `/api/diplomas/${ids['diplomaId']}/status`, { action: 'publish' }).expect(200);
    expect(published.body).toMatchObject({ status: 'published', feePlan: { id: ids['plan'], total: '500.00' } });
    // A fee plan a diploma prices with is never deleted.
    expect((await call('admin', 'delete', `/api/fee-plans/${ids['plan']}`).expect(409)).body).toMatchObject({ code: 'fee_plan_in_use', diplomaCount: 1 });
  });

  it('2: opens a batch whose hidden classes stay off the course lists and refuse direct edits', async () => {
    const batch = await call('admin', 'post', `/api/diplomas/${ids['diplomaId']}/batches`, {
      name: 'الدفعة الأولى',
      startsOn: '2026-12-10',
      capacity: 20,
      teachers: [
        { courseId: ids['a'], teacherUserId: id('teacher1') },
        { courseId: ids['b'], teacherUserId: id('teacher2') },
      ],
    }).expect(201);
    ids['batch'] = batch.body.id as string;
    expect(batch.body).toMatchObject({ status: 'planned', capacity: 20, pending: 0, enrolled: 0 });
    expect(batch.body.classes).toHaveLength(2);
    expect(batch.body.classes[0]).toMatchObject({ courseId: ids['a'], teacher: { id: id('teacher1') }, students: 0 });
    await call('admin', 'post', `/api/diploma-batches/${ids['batch']}/status`, { action: 'open' }).expect(200);

    const classA = await classOf('a');
    const listed = await call('admin', 'get', `/api/classes?school=exclude&limit=100&courseId=${ids['a']}`).expect(200);
    expect(listed.body.items.map((row: { id: string }) => row.id)).not.toContain(classA);
    expect((await call('admin', 'patch', `/api/classes/${classA}`, { name: { ar: 'اسم آخر' } }).expect(409)).body.code).toBe('managed_by_diploma');
    expect((await call('admin', 'post', `/api/classes/${classA}/enrollments`, { studentId: id('s2') }).expect(409)).body.code).toBe('managed_by_diploma');
  });

  it('3: a student joins — pending with an invoice, refused activation until paid, then studies the first course only', async () => {
    const catalog = await call('s1', 'get', '/api/catalog/diplomas').expect(200);
    const listed = catalog.body.items.find((row: { id: string }) => row.id === ids['diplomaId']);
    expect(listed).toMatchObject({ myEnrollmentId: null, feePlan: { total: '500.00' } });
    expect(listed.batches).toEqual([expect.objectContaining({ id: ids['batch'], seatsLeft: 20 })]);
    // The diploma page of the catalog shows each course with its own description (Coursera-like series).
    expect(listed.courses[0]).toMatchObject({ position: 1, description: { ar: expect.stringContaining('وصف') }, durationHours: null });
    expect((await call('s1', 'get', `/api/catalog/diplomas/${ids['diplomaId']}`).expect(200)).body.courses).toHaveLength(listed.courses.length);

    const joined = await call('s1', 'post', `/api/catalog/diploma-batches/${ids['batch']}/enroll`).expect(201);
    ids['e1'] = joined.body.id as string;
    expect(joined.body).toMatchObject({ status: 'pending', approvable: false, invoice: { paymentState: 'unpaid', total: '500.00' } });
    expect((await call('s1', 'post', `/api/catalog/diploma-batches/${ids['batch']}/enroll`).expect(409)).body).toMatchObject({ code: 'already_enrolled', diplomaEnrollmentId: ids['e1'] });
    expect(await heldClasses('s1')).toEqual([]);

    expect((await call('admin', 'post', `/api/diploma-enrollments/${ids['e1']}/status`, { action: 'approve' }).expect(409)).body).toMatchObject({ code: 'payment_required', balance: '500.00' });
    await call('admin', 'post', `/api/invoices/${joined.body.invoice.id}/payments`, { amount: 500, method: 'cash' }).expect(201);
    const approved = await call('admin', 'post', `/api/diploma-enrollments/${ids['e1']}/status`, { action: 'approve' }).expect(200);
    expect(approved.body).toMatchObject({ status: 'active' });
    // Sequential: the first course alone.
    expect(await heldClasses('s1')).toEqual([await classOf('a')]);
  });

  it('4: fixing the first course’s grades moves the student to the second; fixing the second issues the diploma certificate', async () => {
    await call('admin', 'post', `/api/diploma-batches/${ids['batch']}/status`, { action: 'start' }).expect(200);
    await passCourse('a', 's1', 80);
    expect((await heldClasses('s1')).sort()).toEqual([await classOf('a'), await classOf('b')].sort());
    const middle = await call('s1', 'get', '/api/me/diplomas').expect(200);
    expect(middle.body.items[0]).toMatchObject({ id: ids['e1'], status: 'active', passed: 1, certificate: null });
    expect(middle.body.items[0].courses.map((course: { state: string }) => course.state)).toEqual(['passed', 'studying']);

    await passCourse('b', 's1', 90);
    const done = await prisma.diplomaEnrollment.findUniqueOrThrow({ where: { id: ids['e1'] }, select: { status: true, completedAt: true } });
    expect(done.status).toBe('completed');
    const certificate = await prisma.certificate.findFirstOrThrow({ where: { diplomaEnrollmentId: ids['e1'] }, select: { id: true, serial: true, verificationCode: true, courseId: true, percent: true } });
    expect(certificate.courseId).toBeNull();
    expect(certificate.percent?.toString()).toBe('85');
    ids['certificate'] = certificate.id;
    ids['code'] = certificate.verificationCode;
  });

  it('5: «My diplomas», the transcript for exactly its readers, and the public verification', async () => {
    const mine = await call('s1', 'get', '/api/me/diplomas').expect(200);
    expect(mine.body.items[0]).toMatchObject({ status: 'completed', passed: 2, average: 85, certificate: { id: ids['certificate'], status: 'issued' } });
    const child = await call('parent', 'get', `/api/me/diplomas?studentId=${id('s1')}`).expect(200);
    expect(child.body).toMatchObject({ studentId: id('s1') });
    expect(child.body.students).toEqual([expect.objectContaining({ id: id('s1'), relation: 'child' })]);
    expect((await call('teacher1', 'get', '/api/me/diplomas').expect(403)).body.code).toBe('permission_denied');

    for (const reader of ['s1', 'parent', 'teacher2', 'admin']) {
      const transcript = await call(reader, 'get', `/api/diploma-enrollments/${ids['e1']}/transcript`).expect(200);
      expect(transcript.body).toMatchObject({ id: ids['e1'], average: 85, passed: 2 });
      expect(transcript.body.academy).toHaveProperty('ar');
    }
    expect((await call('s2', 'get', `/api/diploma-enrollments/${ids['e1']}/transcript`).expect(404)).body.code).toBe('diploma_enrollment_not_found');

    const verified = await request(app.getHttpServer()).get(`/api/certificates/verify/${ids['code']}`).set({ 'User-Agent': USER_AGENT }).expect(200);
    expect(verified.body).toMatchObject({ course: null, diploma: { name: { ar: `${PREFIX} دبلوم تطوير الويب` } } });
    const read = await call('admin', 'get', `/api/certificates/${ids['certificate']}`).expect(200);
    expect(read.body).toMatchObject({ kind: 'diploma', diploma: { id: ids['diplomaId'] }, course: null });
  });

  it('6: the office adds a student and rejects the request — the unpaid invoice is cancelled; a reason is required', async () => {
    const added = await call('admin', 'post', `/api/diploma-batches/${ids['batch']}/students`, { studentId: id('s2') }).expect(201);
    ids['e2'] = added.body.id as string;
    expect(added.body).toMatchObject({ status: 'pending' });
    expect((await call('admin', 'post', `/api/diploma-enrollments/${ids['e2']}/status`, { action: 'reject' }).expect(400)).body.code).toBe('rejection_reason_required');
    const rejected = await call('admin', 'post', `/api/diploma-enrollments/${ids['e2']}/status`, { action: 'reject', reason: 'لم تكتمل الوثائق' }).expect(200);
    expect(rejected.body).toMatchObject({ status: 'cancelled', rejectionReason: 'لم تكتمل الوثائق' });
    const invoice = await prisma.invoice.findFirstOrThrow({ where: { studentUserId: id('s2') }, select: { status: true } });
    expect(invoice.status).toBe('cancelled');
    // A rejected request frees the student to ask again.
    const again = await call('s2', 'post', `/api/catalog/diploma-batches/${ids['batch']}/enroll`).expect(201);
    await call('s2', 'post', `/api/me/diploma-enrollments/${again.body.id}/cancel`).expect(200);
  });

  it('7: records one event per write', async () => {
    expect(await events('diplomas.created')).toBe(1);
    expect(await events('diplomas.courses.changed')).toBe(1);
    expect(await events('diplomas.batches.created')).toBe(1);
    expect(await events('diplomas.enrollments.requested')).toBe(3);
    expect(await events('diplomas.enrollments.activated')).toBe(1);
    expect(await events('diplomas.enrollments.advanced')).toBe(2);
    expect(await events('diplomas.enrollments.completed')).toBe(1);
    expect(await events('diplomas.enrollments.rejected')).toBe(1);
    expect(await events('diplomas.enrollments.cancelled')).toBe(1);
  });
});
