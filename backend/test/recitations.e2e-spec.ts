// TEST-393 — TSK-094 the learner's recorded recitation (API-372..API-377)
// against the live development database. Skipped when no database is
// reachable. The seeded `student`, `teacher` and `guardian` roles: student sA
// records and sends; the class's lead teacher reviews; sA's guardian reads and
// plays; a second student, a teacher of no class and an outsider see nothing.
// Every fixture carries a unique prefix and is deleted at the end; audit
// events are counted by fixture actor above an id watermark, as in TEST-030.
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
const PREFIX = `R${RUN}`;
const PASSWORD = 'Correct-Horse-Battery-9';
const USER_AGENT = 'TEST-393 supertest';
const NIL_ID = '00000000-0000-0000-0000-000000000000';

/** Bytes that start like WebM (the EBML magic) — the server checks the start, not the whole stream. */
const webm = (fill: number) => Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.alloc(3000, fill)]);
const OGG = Buffer.concat([Buffer.from('OggS'), Buffer.alloc(2000, 1)]);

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

describe.skipIf(!available)('TSK-094 recitations (e2e, TEST-393)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaClient;
  let passwords: PasswordService;
  const createdUserIds: string[] = [];
  const fx: Record<string, string> = {};
  const tokens: Record<string, string> = {};
  const items: Record<string, string> = {};
  let courseId = '';
  let classId = '';

  const email = (name: string) => `${name.toLowerCase()}-${RUN.toLowerCase()}@example.test`;
  const api = () => request(app.getHttpServer());
  const bearer = (name: string) => ({ Authorization: `Bearer ${tokens[name]}`, 'User-Agent': USER_AGENT });
  const id = (name: string) => fx[name]!;
  const mine = (as: string, item: string) => api().get(`/api/me/learning/items/${items[item]}/recitations`).set(bearer(as));
  const send = (as: string, item: string, body: Buffer, type = 'audio/webm;codecs=opus', duration: string | null = '42.5') => {
    const req = api().post(`/api/me/learning/items/${items[item]}/recitations`).set(bearer(as)).set('Content-Type', type);
    if (duration !== null) req.set('X-Duration-Seconds', duration);
    return req.send(body);
  };
  const review = (as: string, recitationId: string, body: object) => api().post(`/api/recitations/${recitationId}/review`).set(bearer(as)).send(body);
  const audio = (as: string, recitationId: string) => api().get(`/api/recitations/${recitationId}/audio`).set(bearer(as)).buffer(true);

  async function createUser(name: string, roleKey: string): Promise<void> {
    const roleId = (await prisma.role.findUniqueOrThrow({ where: { key: roleKey }, select: { id: true } })).id;
    const user = await prisma.user.create({
      data: { email: email(name), fullName: `Test ${name}`, passwordHash: await passwords.hash(PASSWORD), status: 'active', roles: { create: [{ roleId }] } },
      select: { id: true },
    });
    createdUserIds.push(user.id);
    fx[name] = user.id;
    tokens[name] = (await api().post('/api/auth/login').set({ 'User-Agent': USER_AGENT }).send({ identifier: email(name), password: PASSWORD }).expect(200)).body.accessToken as string;
  }

  async function mark(): Promise<string> {
    const latest = await prisma.auditLog.findFirst({ orderBy: { id: 'desc' }, select: { id: true } });
    return latest?.id ?? NIL_ID;
  }
  const eventsSince = (markId: string) => prisma.auditLog.findMany({ where: { id: { gt: markId }, actorUserId: { in: Object.values(fx) } }, orderBy: { id: 'asc' } });
  const notificationsOf = (name: string, eventKey: string) => prisma.notification.findMany({ where: { recipientUserId: id(name), eventKey }, orderBy: { id: 'asc' } });

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication<NestExpressApplication>(APP_CREATE_OPTIONS);
    configureApp(app);
    await app.init();
    prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: DATABASE_URL! }) });
    passwords = new PasswordService();
    for (const [name, role] of [
      ['sA', 'student'],
      ['sB', 'student'],
      ['outsider', 'student'],
      ['teacher', 'teacher'],
      ['otherTeacher', 'teacher'],
      ['guardian', 'guardian'],
    ] as const) {
      await createUser(name, role);
    }
    courseId = (await prisma.course.create({ data: { code: `${PREFIX}-C`, name: { ar: 'تحفيظ القرآن' }, status: 'published' }, select: { id: true } })).id;
    const item = async (name: string, sortOrder: number, data: Record<string, unknown>) => {
      items[name] = (await prisma.courseSyllabusItem.create({ data: { courseId, sortOrder, title: { ar: `سورة ${name}` }, ...data } as never, select: { id: true } })).id;
    };
    await item('open', 0, { acceptsRecitation: true });
    await item('closed', 1, { acceptsRecitation: false });
    await item('draft', 2, { acceptsRecitation: true, isPublished: false });
    classId = (
      await prisma.class.create({
        data: { courseId, code: `${PREFIX}-K`, name: { ar: 'حلقة الفجر' }, capacity: 10, status: 'open', teachers: { create: [{ teacherUserId: id('teacher'), role: 'lead' }] } },
        select: { id: true },
      })
    ).id;
    for (const student of ['sA', 'sB']) {
      await prisma.enrollment.create({ data: { classId, studentUserId: id(student), status: 'active', enrolledAt: new Date(), activatedAt: new Date(), source: 'admin' }, select: { id: true } });
    }
    await prisma.guardianStudent.create({ data: { guardianUserId: id('guardian'), studentUserId: id('sA'), relationship: 'father', isPrimary: true }, select: { studentUserId: true } });
  }, 120_000);

  afterAll(async () => {
    try {
      if (prisma) {
        if (createdUserIds.length > 0) await prisma.lessonRecitation.deleteMany({ where: { studentUserId: { in: createdUserIds } } });
        if (classId) await prisma.enrollment.deleteMany({ where: { classId } });
        await prisma.class.deleteMany({ where: { code: { startsWith: PREFIX } } });
        await prisma.course.deleteMany({ where: { code: { startsWith: PREFIX } } });
      }
    } finally {
      if (createdUserIds.length > 0) await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
      await prisma?.$disconnect();
      await app?.close();
    }
  });

  let first = '';

  it('AC1 — a lesson says whether it takes a recitation; the learner rule of MOD-20 guards it', async () => {
    const open = await mine('sA', 'open');
    expect(open.status, JSON.stringify(open.body)).toBe(200);
    expect(open.body).toMatchObject({ itemId: items['open'], acceptsRecitation: true, blocker: null, maxSeconds: 300, items: [] });
    expect((await mine('sA', 'closed')).body).toMatchObject({ acceptsRecitation: false, blocker: 'not_accepted' });
    expect((await api().get(`/api/me/learning/items/${items['open']}`).set(bearer('sA'))).body.acceptsRecitation).toBe(true);
    expect((await mine('sA', 'draft')).body.code).toBe('lesson_not_found');
    expect((await mine('outsider', 'open')).body.code).toBe('not_enrolled');
    // A guardian reads, never sends: the lesson routes are the learner's own.
    expect((await mine('guardian', 'open')).body.code).toBe('not_enrolled');
    expect((await send('guardian', 'open', webm(1))).body.code).toBe('not_enrolled');
  });

  it('AC2 — refusals write nothing: the lesson, the type, the bytes, the length', async () => {
    const before = await mark();
    expect((await send('sA', 'closed', webm(1))).body.code).toBe('recitation_not_accepted');
    const video = await send('sA', 'open', webm(1), 'video/webm');
    expect([video.status, video.body.code]).toEqual([415, 'recitation_type_unsupported']);
    expect((await send('sA', 'open', OGG, 'audio/webm')).body).toMatchObject({ code: 'recitation_invalid', reason: 'type_mismatch' });
    expect((await send('sA', 'open', webm(1), 'audio/webm', null)).body).toMatchObject({ code: 'recitation_invalid', reason: 'duration' });
    expect((await send('sA', 'open', webm(1), 'audio/webm', '301')).body).toMatchObject({ code: 'recitation_invalid', reason: 'duration' });
    expect(await prisma.lessonRecitation.count({ where: { studentUserId: id('sA') } })).toBe(0);
    expect(await eventsSince(before)).toEqual([]);
  });

  it('AC3 — a recitation is sent once: one event, the class’s teachers told, a second one waits', async () => {
    const before = await mark();
    const res = await send('sA', 'open', webm(5));
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    first = res.body.id as string;
    expect(res.body).toMatchObject({ status: 'submitted', contentType: 'audio/webm', durationSeconds: 43, rating: null, comment: null, reviewer: null, audioUrl: `/api/recitations/${first}/audio` });
    expect(res.body).not.toHaveProperty('data');
    const events = await eventsSince(before);
    expect(events.map((event) => [event.action, event.actorUserId, event.entityId])).toEqual([['recitations.submitted', id('sA'), first]]);
    expect((await notificationsOf('teacher', 'recitation.submitted')).length).toBe(1);
    expect((await notificationsOf('otherTeacher', 'recitation.submitted')).length).toBe(0);
    const again = await send('sA', 'open', webm(6));
    expect([again.status, again.body.code, again.body.recitationId]).toEqual([409, 'recitation_pending', first]);
    expect((await mine('sA', 'open')).body).toMatchObject({ blocker: 'pending', items: [{ id: first, status: 'submitted' }] });
  });

  it('AC4 — the recording plays for its learner, their guardian and the class’s teacher only', async () => {
    const own = await audio('sA', first);
    expect(own.status).toBe(200);
    expect(own.headers['cache-control']).toBe('private, no-store');
    expect(own.headers['content-type']).toBe('audio/webm');
    expect(Buffer.compare(own.body as Buffer, webm(5))).toBe(0);
    const part = await audio('sA', first).set('Range', 'bytes=0-3');
    expect([part.status, part.headers['content-range']]).toEqual([206, `bytes 0-3/${webm(5).length}`]);
    expect((await audio('guardian', first)).status).toBe(200);
    expect((await audio('teacher', first)).status).toBe(200);
    for (const stranger of ['sB', 'outsider', 'otherTeacher']) expect((await audio(stranger, first)).status, stranger).toBe(404);
    // API-371 never serves it: the recording is not a public lesson file.
    expect((await api().get(`/api/media/${first}`)).status).toBe(404);
  });

  it('AC5 — the class list is the teacher’s; the learner list holds one’s own and one’s children’s', async () => {
    const list = await api().get(`/api/classes/${classId}/recitations`).set(bearer('teacher'));
    expect(list.status, JSON.stringify(list.body)).toBe(200);
    expect(list.body.pendingCount).toBe(1);
    expect(list.body.items.map((row: { id: string; relation: string; student: { id: string } }) => [row.id, row.relation, row.student.id])).toEqual([[first, 'teacher', id('sA')]]);
    expect((await api().get(`/api/classes/${classId}/recitations`).set(bearer('otherTeacher'))).body.code).toBe('class_not_found');
    const relations = async (as: string, query = '') =>
      ((await api().get(`/api/me/recitations${query}`).set(bearer(as))).body.items as { id: string; relation: string }[]).map((row) => [row.id, row.relation]);
    expect(await relations('sA')).toEqual([[first, 'self']]);
    expect(await relations('guardian')).toEqual([[first, 'child']]);
    expect(await relations('guardian', `?studentId=${id('sB')}`)).toEqual([]);
    expect(await relations('sB')).toEqual([]);
  });

  it('AC6 — the teacher rates or returns once; the comment never enters the event; the learner and guardian are told', async () => {
    expect((await review('otherTeacher', first, { action: 'review', rating: 'good' })).body.code).toBe('recitation_not_found');
    expect((await review('sA', first, { action: 'review', rating: 'good' })).body.code).toBe('recitation_not_found');
    expect((await review('teacher', first, { action: 'review' })).body).toMatchObject({ code: 'recitation_review_invalid', problem: 'rating_required' });
    expect((await review('teacher', first, { action: 'return' })).body).toMatchObject({ code: 'recitation_review_invalid', problem: 'comment_required' });
    expect((await review('teacher', first, { action: 'review', rating: 'perfect' })).status).toBe(400);
    const before = await mark();
    const res = await review('teacher', first, { action: 'review', rating: 'very_good', comment: '  أحسنت، انتبه للغنة  ' });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body).toMatchObject({ status: 'reviewed', rating: 'very_good', comment: 'أحسنت، انتبه للغنة', reviewer: { fullName: 'Test teacher' } });
    const events = await eventsSince(before);
    expect(events.map((event) => event.action)).toEqual(['recitations.reviewed']);
    expect(JSON.stringify(events[0]!.metadata)).not.toContain('أحسنت');
    expect((await notificationsOf('sA', 'recitation.reviewed')).length).toBe(1);
    expect((await notificationsOf('guardian', 'recitation.reviewed')).length).toBe(1);
    expect((await review('teacher', first, { action: 'return', comment: 'مرة أخرى' })).body).toMatchObject({ code: 'recitation_not_pending', status: 'reviewed' });
    expect((await mine('sA', 'open')).body.blocker).toBeNull();
  });

  it('AC7 — after a review the learner sends again; only the newest three are kept', async () => {
    const sent: string[] = [first];
    for (let round = 0; round < 3; round += 1) {
      const res = await send('sA', 'open', webm(10 + round));
      expect(res.status, JSON.stringify(res.body)).toBe(201);
      sent.push(res.body.id as string);
      const back = await review('teacher', res.body.id as string, { action: 'return', comment: `أعد التسجيل ${round + 1}` });
      expect(back.body).toMatchObject({ status: 'returned', rating: null });
    }
    const kept = (await mine('sA', 'open')).body.items as { id: string }[];
    expect(kept.map((row) => row.id)).toEqual(sent.slice(1).reverse());
    expect(await prisma.lessonRecitation.count({ where: { id: first } })).toBe(0);
    expect((await audio('sA', first)).status).toBe(404);
  });
});
