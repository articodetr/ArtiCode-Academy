// TEST-407 and TEST-408 — CH-0458, TSK-098 follow-ups through the real API and database.
// TEST-407 (D-R239): a diploma's courses change while it has batches — a course whose batch classes nobody studied
// leaves with them (the owner's case: a cancelled, empty batch), an added course gets a class in every batch still
// going and the active students of an open batch move on to it, a course without a lesson is refused while a batch
// takes students, and a course a student studies stays.
// TEST-408 (D-R240): the public diplomas API-405/406 — 404 catalog_not_public while the catalog is closed, then the
// published diplomas only, their courses in order, the price, the batches by name, start day and «a seat is left» —
// never an id or code of a batch or class, a teacher, a student or a fee plan — and no audit event.
// The suite switches `settings.catalog.publicBrowsing` of the shared academy row and puts the `catalog` domain back as
// it found it. Skipped when no database is reachable; every fixture carries a unique prefix and is deleted at the end.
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
import type { Prisma } from '../src/generated/prisma/client.js';

loadDotenv({ path: [...ENV_FILE_PATHS], quiet: true });

const DATABASE_URL = process.env['DATABASE_URL'] || postgresUrlFromEnv(process.env, 'app');
const RUN = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`.toUpperCase();
const PREFIX = `DPC${RUN}`;
const PASSWORD = 'Correct-Horse-Battery-9';
const USER_AGENT = `TEST-407 diplomas supertest ${RUN}`;
const LIST = '/api/public/catalog/diplomas';
/** Far ahead, so `nextStartsOn` keeps it whatever day the suite runs. */
const STARTS_ON = '2099-01-10';
const CARD_KEYS = ['code', 'courses', 'coverImageUrl', 'description', 'hasFreeSeat', 'id', 'name', 'nextStartsOn', 'openBatches', 'price', 'pricing', 'sequential'].sort();
const COURSE_KEYS = ['code', 'coverImageUrl', 'description', 'durationHours', 'id', 'lessonCount', 'name', 'position', 'published'].sort();

type JsonObject = Record<string, unknown>;
type Method = 'get' | 'post' | 'put' | 'patch' | 'delete';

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

function isObject(value: unknown): value is JsonObject {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** Every key name in a JSON value, at any depth. */
function keysOf(value: unknown, out: Set<string> = new Set()): Set<string> {
  if (Array.isArray(value)) for (const item of value) keysOf(item, out);
  else if (isObject(value)) {
    for (const [key, nested] of Object.entries(value)) {
      out.add(key);
      keysOf(nested, out);
    }
  }
  return out;
}

describe.skipIf(!available)('TSK-098 follow-ups — a diploma’s courses with batches (TEST-407) and the public diplomas (TEST-408)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaClient;
  let academyId = '';
  let originalCatalog: unknown;
  let hadCatalog = false;
  let watermark = '';
  const userIds: string[] = [];
  const courseIds: string[] = [];
  const diplomaIds: string[] = [];
  const fx: Record<string, string> = {};
  const tokens: Record<string, string> = {};
  const ids: Record<string, string> = {};

  const call = (who: string, method: Method, path: string, body?: object) => {
    const req = request(app.getHttpServer())[method](path).set({ Authorization: `Bearer ${tokens[who]}`, 'User-Agent': USER_AGENT });
    return body === undefined ? req : req.send(body);
  };
  const anonymous = (path: string) => request(app.getHttpServer()).get(path).set('User-Agent', USER_AGENT);
  const batchClasses = (batchId: string) =>
    prisma.diplomaBatchClass.findMany({ where: { batchId }, select: { courseId: true, classId: true, class: { select: { code: true, status: true } } } });
  const held = async (student: string, batchId: string) =>
    (await prisma.enrollment.findMany({ where: { studentUserId: fx[student], status: 'active', class: { diplomaBatchClasses: { some: { batchId } } } }, select: { class: { select: { courseId: true } } } }))
      .map((row) => row.class.courseId)
      .sort();
  const lastEvent = (entityId: string) =>
    prisma.auditLog.findFirstOrThrow({ where: { id: { gt: watermark }, entityId, action: 'diplomas.courses.changed' }, orderBy: { id: 'desc' }, select: { metadata: true } });

  /** Rewrites only `settings.catalog` of the academy row (read-modify-write of the current jsonb). */
  async function setCatalogDomain(present: boolean, value: unknown): Promise<void> {
    const row = await prisma.academy.findUniqueOrThrow({ where: { id: academyId }, select: { settings: true } });
    const next: JsonObject = isObject(row.settings) ? structuredClone(row.settings) : {};
    if (present) next['catalog'] = value;
    else delete next['catalog'];
    await prisma.academy.update({ where: { id: academyId }, data: { settings: next as Prisma.InputJsonValue }, select: { id: true } });
  }
  const setPublicBrowsing = (value: boolean) => setCatalogDomain(true, { ...(isObject(originalCatalog) ? originalCatalog : {}), publicBrowsing: value });

  async function createUser(name: string, roleKeys: string[], passwords: PasswordService): Promise<void> {
    const roles = await prisma.role.findMany({ where: { key: { in: roleKeys } }, select: { id: true } });
    const user = await prisma.user.create({
      data: {
        email: `${name}-${RUN.toLowerCase()}@example.test`,
        fullName: `${PREFIX} ${name}`,
        passwordHash: await passwords.hash(PASSWORD),
        status: 'active',
        roles: { create: roles.map((role) => ({ roleId: role.id })) },
      },
      select: { id: true },
    });
    userIds.push(user.id);
    fx[name] = user.id;
    const res = await request(app.getHttpServer()).post('/api/auth/login').set({ 'User-Agent': USER_AGENT }).send({ identifier: `${name}-${RUN.toLowerCase()}@example.test`, password: PASSWORD }).expect(200);
    tokens[name] = res.body.accessToken as string;
  }

  /** A published diploma of these courses (free order) with one planned batch; returns the diploma and batch ids. */
  async function diplomaWithBatch(name: string, courses: string[]): Promise<{ diplomaId: string; batchId: string }> {
    const created = await call('admin', 'post', '/api/diplomas', { name: { ar: `${PREFIX} ${name}` }, sequential: false }).expect(201);
    const diplomaId = created.body.id as string;
    diplomaIds.push(diplomaId);
    await call('admin', 'put', `/api/diplomas/${diplomaId}/courses`, { courseIds: courses.map((key) => ids[key]) }).expect(200);
    await call('admin', 'post', `/api/diplomas/${diplomaId}/status`, { action: 'publish' }).expect(200);
    const batch = await call('admin', 'post', `/api/diplomas/${diplomaId}/batches`, { name: `${name} الأولى`, startsOn: STARTS_ON }).expect(201);
    return { diplomaId, batchId: batch.body.id as string };
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication<NestExpressApplication>(APP_CREATE_OPTIONS);
    configureApp(app);
    await app.init();
    prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: DATABASE_URL! }) });
    const passwords = new PasswordService();
    watermark = (await prisma.auditLog.findFirst({ orderBy: { id: 'desc' }, select: { id: true } }))?.id ?? '00000000-0000-0000-0000-000000000000';
    const academy = await prisma.academy.findFirstOrThrow({ select: { id: true, settings: true } });
    academyId = academy.id;
    hadCatalog = isObject(academy.settings) && Object.hasOwn(academy.settings, 'catalog');
    originalCatalog = hadCatalog ? structuredClone((academy.settings as JsonObject)['catalog']) : undefined;

    await createUser('admin', ['academy_admin'], passwords);
    await createUser('s1', ['student'], passwords);
    // a, b, c, e have a published lesson; d has none.
    for (const key of ['a', 'b', 'c', 'd', 'e']) {
      const course = await prisma.course.create({ data: { code: `${PREFIX}-${key.toUpperCase()}`, name: { ar: `${PREFIX} دورة ${key}` }, status: 'published' }, select: { id: true } });
      courseIds.push(course.id);
      ids[key] = course.id;
      if (key !== 'd') await prisma.courseSyllabusItem.create({ data: { courseId: course.id, sortOrder: 1, kind: 'text', title: { ar: 'الدرس الأول' }, content: { body: { ar: 'نص' } } } });
    }
    ids['plan'] = (
      await prisma.feePlan.create({
        data: { name: { ar: `${PREFIX} رسوم` }, lines: [{ description: { ar: 'رسوم' }, amount: 500 }], installments: [{ percent: 100, dueOffsetDays: 0 }], createdById: fx['admin'] },
        select: { id: true },
      })
    ).id;
  }, 90_000);

  afterAll(async () => {
    try {
      if (prisma && academyId) await setCatalogDomain(hadCatalog, originalCatalog);
    } finally {
      try {
        if (prisma) {
          const classIds = (await prisma.diplomaBatchClass.findMany({ where: { diplomaId: { in: diplomaIds } }, select: { classId: true } })).map((row) => row.classId);
          await prisma.diplomaEnrollment.deleteMany({ where: { diplomaId: { in: diplomaIds } } });
          await prisma.enrollment.deleteMany({ where: { classId: { in: classIds } } });
          await prisma.diplomaBatchClass.deleteMany({ where: { diplomaId: { in: diplomaIds } } });
          await prisma.diplomaBatch.deleteMany({ where: { diplomaId: { in: diplomaIds } } });
          await prisma.class.deleteMany({ where: { OR: [{ id: { in: classIds } }, { courseId: { in: courseIds } }] } });
          await prisma.diplomaCourse.deleteMany({ where: { diplomaId: { in: diplomaIds } } });
          await prisma.diploma.deleteMany({ where: { id: { in: diplomaIds } } });
          await prisma.courseSyllabusItem.deleteMany({ where: { courseId: { in: courseIds } } });
          await prisma.course.deleteMany({ where: { id: { in: courseIds } } });
          if (ids['plan']) await prisma.feePlan.deleteMany({ where: { id: ids['plan'] } });
          await prisma.notification.deleteMany({ where: { recipientUserId: { in: userIds } } });
          await prisma.user.deleteMany({ where: { id: { in: userIds } } });
        }
      } finally {
        await prisma?.$disconnect();
        await app?.close();
      }
    }
  }, 90_000);

  // ---------------------------------------------------------------------------
  // TEST-407 — changing the courses of a diploma that has batches (D-R239)
  // ---------------------------------------------------------------------------

  it('TEST-407 (1): the owner’s case — a course leaves a diploma whose only batch was cancelled empty; its class goes with it', async () => {
    const { diplomaId, batchId } = await diplomaWithBatch('دبلوم ملغى', ['a', 'b']);
    await call('admin', 'post', `/api/diploma-batches/${batchId}/status`, { action: 'cancel' }).expect(200);
    const before = await batchClasses(batchId);
    const classOfA = before.find((row) => row.courseId === ids['a'])!.classId;
    const changed = await call('admin', 'put', `/api/diplomas/${diplomaId}/courses`, { courseIds: [ids['b']] }).expect(200);
    expect(changed.body.courses.map((course: { id: string }) => course.id)).toEqual([ids['b']]);
    expect((await batchClasses(batchId)).map((row) => row.courseId)).toEqual([ids['b']]);
    expect(await prisma.class.count({ where: { id: classOfA } })).toBe(0);
    expect((await lastEvent(diplomaId)).metadata).toMatchObject({ removed: [ids['a']], added: [], removedClasses: 1 });
    // A cancelled batch is not going: adding a course creates no class there.
    await call('admin', 'put', `/api/diplomas/${diplomaId}/courses`, { courseIds: [ids['b'], ids['c']] }).expect(200);
    expect((await batchClasses(batchId)).map((row) => row.courseId)).toEqual([ids['b']]);
    ids['cancelledDiploma'] = diplomaId;
  });

  it('TEST-407 (2): a planned batch — an unused course leaves, an added one gets a planned class with a free code', async () => {
    const { diplomaId, batchId } = await diplomaWithBatch('دبلوم مخطط', ['a', 'b']);
    ids['liveDiploma'] = diplomaId;
    ids['liveBatch'] = batchId;
    await call('admin', 'put', `/api/diplomas/${diplomaId}/courses`, { courseIds: [ids['a']] }).expect(200);
    await call('admin', 'put', `/api/diplomas/${diplomaId}/courses`, { courseIds: [ids['a'], ids['c']] }).expect(200);
    const rows = await batchClasses(batchId);
    expect(rows.map((row) => row.courseId).sort()).toEqual([ids['a'], ids['c']].sort());
    const classC = rows.find((row) => row.courseId === ids['c'])!.class;
    expect(classC.status).toBe('planned');
    expect(new Set(rows.map((row) => row.class.code)).size).toBe(2);
    expect((await lastEvent(diplomaId)).metadata).toMatchObject({ added: [ids['c']], removed: [], addedClasses: 1 });
  });

  it('TEST-407 (3): an open batch — a course without a lesson is refused, an added one reaches the active student, a studied one stays', async () => {
    const diplomaId = ids['liveDiploma']!;
    const batchId = ids['liveBatch']!;
    await call('admin', 'post', `/api/diploma-batches/${batchId}/status`, { action: 'open' }).expect(200);
    const joined = await call('s1', 'post', `/api/catalog/diploma-batches/${batchId}/enroll`).expect(201);
    expect(joined.body).toMatchObject({ status: 'active' });
    expect(await held('s1', batchId)).toEqual([ids['a'], ids['c']].sort());

    const bare = await call('admin', 'put', `/api/diplomas/${diplomaId}/courses`, { courseIds: [ids['a'], ids['c'], ids['d']] }).expect(409);
    expect(bare.body).toMatchObject({ code: 'course_without_lessons' });
    expect((await batchClasses(batchId)).length).toBe(2);

    await call('admin', 'put', `/api/diplomas/${diplomaId}/courses`, { courseIds: [ids['a'], ids['c'], ids['e']] }).expect(200);
    const classE = (await batchClasses(batchId)).find((row) => row.courseId === ids['e'])!.class;
    expect(classE.status).toBe('open');
    expect(await held('s1', batchId)).toEqual([ids['a'], ids['c'], ids['e']].sort());

    const studied = await call('admin', 'put', `/api/diplomas/${diplomaId}/courses`, { courseIds: [ids['c'], ids['e']] }).expect(409);
    expect(studied.body).toMatchObject({ code: 'course_in_use', courseIds: [ids['a']] });
    expect((await call('admin', 'get', `/api/diplomas/${diplomaId}`).expect(200)).body.courses).toHaveLength(3);
  });

  // ---------------------------------------------------------------------------
  // TEST-408 — the public diplomas (D-R240)
  // ---------------------------------------------------------------------------

  it('TEST-408 (1): while the catalog is closed both routes are 404 catalog_not_public without a token', async () => {
    await setPublicBrowsing(false);
    expect((await anonymous(LIST).expect(404)).body.code).toBe('catalog_not_public');
    expect((await anonymous(`${LIST}/${ids['liveDiploma']}`).expect(404)).body.code).toBe('catalog_not_public');
  });

  it('TEST-408 (2): once open, the published diplomas with their courses, price and batches — and nothing private', async () => {
    await setPublicBrowsing(true);
    await call('admin', 'patch', `/api/diplomas/${ids['cancelledDiploma']}`, { enrollmentFeePlanId: ids['plan'] }).expect(200);
    const listed = await anonymous(LIST).expect(200);
    const mine = (listed.body.items as JsonObject[]).filter((item) => diplomaIds.includes(item['id'] as string));
    expect(mine).toHaveLength(2);
    for (const item of mine) {
      expect(Object.keys(item).sort()).toEqual(CARD_KEYS);
      for (const course of item['courses'] as JsonObject[]) expect(Object.keys(course).sort()).toEqual(COURSE_KEYS);
    }
    const live = mine.find((item) => item['id'] === ids['liveDiploma'])!;
    expect(live).toMatchObject({ pricing: 'free', price: null, sequential: false, openBatches: 1, hasFreeSeat: true, nextStartsOn: STARTS_ON });
    expect((live['courses'] as JsonObject[]).map((course) => [course['id'], course['position'], course['published']])).toEqual([
      [ids['a'], 1, true],
      [ids['c'], 2, true],
      [ids['e'], 3, true],
    ]);
    const cancelled = mine.find((item) => item['id'] === ids['cancelledDiploma'])!;
    expect(cancelled).toMatchObject({ pricing: 'paid', price: { amount: 500 }, openBatches: 0, hasFreeSeat: false, nextStartsOn: null });

    const detail = await anonymous(`${LIST}/${ids['liveDiploma']}`).expect(200);
    expect(detail.body.batches).toEqual([{ name: 'دبلوم مخطط الأولى', startsOn: STARTS_ON, status: 'open', hasFreeSeat: true }]);
    const keys = keysOf(detail.body);
    for (const forbidden of ['batchId', 'classId', 'classCode', 'teacher', 'student', 'students', 'enrolled', 'pending', 'feePlan', 'capacity', 'seatsLeft', 'myEnrollmentId']) {
      expect(keys.has(forbidden)).toBe(false);
    }
    expect(JSON.stringify(detail.body)).not.toContain(PREFIX + ' s1');

    // The courses' rule: a seat counts only where the diploma can be priced — a paid diploma whose plan is not active
    // shows no price and no free seat, while its batch still says it has room.
    await prisma.diploma.update({ where: { id: ids['liveDiploma']! }, data: { enrollmentFeePlanId: ids['plan']! } });
    await prisma.feePlan.update({ where: { id: ids['plan']! }, data: { isActive: false } });
    try {
      const unpriced = await anonymous(`${LIST}/${ids['liveDiploma']}`).expect(200);
      expect(unpriced.body).toMatchObject({ pricing: 'paid', price: null, openBatches: 1, hasFreeSeat: false });
      expect(unpriced.body.batches[0]).toMatchObject({ hasFreeSeat: true });
    } finally {
      await prisma.feePlan.update({ where: { id: ids['plan']! }, data: { isActive: true } });
      await prisma.diploma.update({ where: { id: ids['liveDiploma']! }, data: { enrollmentFeePlanId: null } });
    }
  });

  it('TEST-408 (3): a course that is no longer published is listed without a link; a draft diploma is not found; reads record nothing', async () => {
    await setPublicBrowsing(true);
    await prisma.course.update({ where: { id: ids['e']! }, data: { status: 'archived' } });
    const live = await anonymous(`${LIST}/${ids['liveDiploma']}`).expect(200);
    expect(live.body.courses.find((course: { id: string }) => course.id === ids['e'])).toMatchObject({ published: false });
    await call('admin', 'post', `/api/diplomas/${ids['cancelledDiploma']}/status`, { action: 'unpublish' }).expect(200);
    expect((await anonymous(`${LIST}/${ids['cancelledDiploma']}`).expect(404)).body.code).toBe('diploma_not_found');
    expect((await anonymous(LIST).expect(200)).body.items.map((item: { id: string }) => item.id)).not.toContain(ids['cancelledDiploma']);
    expect((await anonymous(`${LIST}/not-a-uuid`).expect(400)).status).toBe(400);

    const mark = (await prisma.auditLog.findFirst({ orderBy: { id: 'desc' }, select: { id: true } }))?.id ?? watermark;
    await anonymous(LIST).expect(200);
    await anonymous(`${LIST}/${ids['liveDiploma']}`).expect(200);
    expect(await prisma.auditLog.count({ where: { id: { gt: mark }, OR: [{ entityId: { in: diplomaIds } }, { actorUserId: null, action: { startsWith: 'diplomas.' } }] } })).toBe(0);
  });
});
