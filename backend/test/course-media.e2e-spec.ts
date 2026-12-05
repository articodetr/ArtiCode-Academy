// TEST-390 — TSK-092 lesson files: the upload API-370 `POST /api/courses/:id/media`
// and the public read API-371 `GET /api/media/:file`, against the live
// development database. Skipped when no database is reachable. A custom
// manager role (`courses.read` + `courses.manage`) uploads; a role without
// `courses.manage` and an anonymous client cannot. Fixture users, roles and
// courses carry a unique prefix and are deleted at the end (deleting a course
// deletes its files — ON DELETE CASCADE); audit events are counted by fixture
// actor above an id watermark, as in TEST-030.
import { crc32, deflateSync } from 'node:zlib';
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
import { CourseMediaService } from '../src/media/course-media.service.js';
import { LESSON_MEDIA_ORPHAN_AGE_MS } from '../src/media/media.rules.js';

loadDotenv({ path: [...ENV_FILE_PATHS], quiet: true });

const DATABASE_URL = process.env['DATABASE_URL'] || postgresUrlFromEnv(process.env, 'app');
const RUN = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`.toUpperCase();
const PREFIX = `M${RUN}`;
const PASSWORD = 'Correct-Horse-Battery-9';
const USER_AGENT = 'TEST-390 supertest';
const NIL_ID = '00000000-0000-0000-0000-000000000000';

function pngChunk(type: string, data: Buffer = Buffer.alloc(0)): Buffer {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 'latin1');
  data.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}

/** A real 4 × 4 RGBA PNG with a tEXt chunk holding a location (the stored copy must lose it). */
function png(): Buffer {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(4, 0);
  header.writeUInt32BE(4, 4);
  header[8] = 8;
  header[9] = 6;
  const row = Buffer.alloc(1 + 4 * 4, 200);
  row[0] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', header),
    pngChunk('tEXt', Buffer.from('Location\0GPS 24.7136N 46.6753E', 'latin1')),
    pngChunk('IDAT', deflateSync(Buffer.concat([row, row, row, row]))),
    pngChunk('IEND'),
  ]);
}

/** Bytes that start like an MP3 (an ID3 tag) — the server checks the start, not the whole stream. */
const MP3 = Buffer.concat([Buffer.from('ID3'), Buffer.from([3, 0, 0, 0, 0, 0, 0]), Buffer.alloc(4000, 7)]);
const PDF = Buffer.from('%PDF-1.4\n1 0 obj << >> endobj\ntrailer << >>\n%%EOF\n');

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

describe.skipIf(!available)('TSK-092 lesson files (e2e, TEST-390)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaClient;
  let passwords: PasswordService;
  const createdUserIds: string[] = [];
  const createdRoleIds: string[] = [];
  const fx: Record<string, string> = {};
  const tokens: Record<string, string> = {};

  const email = (name: string) => `${name.toLowerCase()}-${RUN.toLowerCase()}@example.test`;
  const api = () => request(app.getHttpServer());
  const bearer = (name: string) => ({ Authorization: `Bearer ${tokens[name]}`, 'User-Agent': USER_AGENT });
  const upload = (as: string, courseId: string, type: string, body: Buffer, name?: string) => {
    const req = api().post(`/api/courses/${courseId}/media`).set(bearer(as)).set('Content-Type', type);
    if (name !== undefined) req.set('X-File-Name', encodeURIComponent(name));
    return req.send(body);
  };

  async function createRole(name: string, permissionKeys: readonly string[]): Promise<string> {
    const role = await prisma.role.create({
      data: { key: `test_m${name}_${RUN.toLowerCase()}`, label: { ar: `دور اختبار ${name}` }, permissions: { create: permissionKeys.map((permissionKey) => ({ permissionKey })) } },
      select: { id: true },
    });
    createdRoleIds.push(role.id);
    return role.id;
  }

  async function createUser(name: string, roleIds: string[]): Promise<void> {
    const user = await prisma.user.create({
      data: { email: email(name), fullName: `Test ${name}`, passwordHash: await passwords.hash(PASSWORD), status: 'active', roles: { create: roleIds.map((id) => ({ roleId: id })) } },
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

  async function createCourse(suffix: string): Promise<string> {
    const res = await api().post('/api/courses').set(bearer('manager')).send({ code: `${PREFIX}-${suffix}`, name: { ar: `دورة ${suffix}` } }).expect(201);
    return res.body.id as string;
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication<NestExpressApplication>(APP_CREATE_OPTIONS);
    configureApp(app);
    await app.init();
    prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: DATABASE_URL! }) });
    passwords = new PasswordService();
    await createUser('manager', [await createRole('manager', ['courses.read', 'courses.manage'])]);
    await createUser('reader', [await createRole('reader', ['courses.read'])]);
  }, 120_000);

  afterAll(async () => {
    try {
      if (prisma) await prisma.course.deleteMany({ where: { code: { startsWith: PREFIX } } });
    } finally {
      if (createdUserIds.length > 0) await prisma?.user.deleteMany({ where: { id: { in: createdUserIds } } });
      if (createdRoleIds.length > 0) await prisma?.role.deleteMany({ where: { id: { in: createdRoleIds } } });
      await prisma?.$disconnect();
      await app?.close();
    }
  });

  it('API-370 — uploads an audio file with exactly one event, and API-371 serves it publicly with ranges and caching', async () => {
    const courseId = await createCourse('A');
    const before = await mark();
    const res = await upload('manager', courseId, 'audio/mpeg', MP3, 'سورة الإخلاص.mp3').expect(201);
    expect(Object.keys(res.body).sort()).toEqual(['bytes', 'contentType', 'family', 'file', 'name', 'url']);
    expect(res.body).toMatchObject({ contentType: 'audio/mpeg', family: 'audio', bytes: MP3.length, name: 'سورة الإخلاص.mp3' });
    expect(res.body.file).toMatch(/^[0-9a-f]{32}\.mp3$/);
    expect(res.body.url).toBe(`/api/media/${res.body.file as string}`);

    const events = await eventsSince(before);
    expect(events.map((event) => event.action)).toEqual(['courses.media.uploaded']);
    expect(events[0]).toMatchObject({ entityType: 'courses', entityId: courseId, metadata: { code: `${PREFIX}-A`, file: res.body.file, contentType: 'audio/mpeg', bytes: MP3.length } });

    const whole = await api().get(res.body.url as string).buffer(true).parse((r, done) => {
      const chunks: Buffer[] = [];
      r.on('data', (chunk: Buffer) => chunks.push(chunk));
      r.on('end', () => done(null, Buffer.concat(chunks)));
    }).expect(200);
    expect(Buffer.compare(whole.body as Buffer, MP3)).toBe(0);
    expect(whole.headers).toMatchObject({ 'content-type': 'audio/mpeg', 'accept-ranges': 'bytes', 'cache-control': 'public, max-age=31536000, immutable', 'x-content-type-options': 'nosniff' });
    expect(whole.headers['content-disposition']).toContain(`filename*=UTF-8''${encodeURIComponent('سورة الإخلاص.mp3')}`);

    const part = await api().get(res.body.url as string).set('Range', 'bytes=0-2').expect(206);
    expect(part.headers['content-range']).toBe(`bytes 0-2/${MP3.length}`);
    expect(part.headers['content-length']).toBe('3');
    await api().get(res.body.url as string).set('Range', `bytes=${MP3.length}-`).expect(416);
    await api().get(res.body.url as string).set('If-None-Match', whole.headers['etag'] as string).expect(304);
    await api().head(res.body.url as string).expect(200).expect('content-length', String(MP3.length));
  });

  it('API-370 — a picture loses its metadata; a PDF is stored as sent; the type comes from the bytes', async () => {
    const courseId = await createCourse('B');
    const picture = await upload('manager', courseId, 'image/png', png()).expect(201);
    const stored = await prisma.mediaFile.findUniqueOrThrow({ where: { file: picture.body.file as string }, select: { data: true, courseId: true, uploadedBy: true, originalName: true } });
    expect(Buffer.from(stored.data).includes(Buffer.from('GPS'))).toBe(false);
    expect(stored).toMatchObject({ courseId, uploadedBy: fx['manager'], originalName: null });

    await upload('manager', courseId, 'application/pdf', PDF, 'notes.pdf').expect(201);
    const wrong = await upload('manager', courseId, 'application/pdf', MP3).expect(400);
    expect(wrong.body).toMatchObject({ code: 'media_invalid', reason: 'type_mismatch' });
    const video = await upload('manager', courseId, 'video/mp4', MP3).expect(415);
    expect(video.body.code).toBe('media_type_unsupported');
  });

  it('API-370 — refuses a reader without courses.manage, an unknown course, an anonymous client and an over-size picture, recording nothing', async () => {
    const courseId = await createCourse('C');
    const before = await mark();
    const denied = await upload('reader', courseId, 'audio/mpeg', MP3).expect(403);
    expect(denied.body.code).toBe('permission_denied');
    await upload('manager', '01a2384d-0000-7000-8000-000000000000', 'audio/mpeg', MP3).expect(404);
    await api().post(`/api/courses/${courseId}/media`).set('Content-Type', 'audio/mpeg').send(MP3).expect(401);
    const big = Buffer.concat([png(), Buffer.alloc(5 * 1024 * 1024)]);
    const tooLarge = await upload('manager', courseId, 'image/png', big).expect(413);
    expect(tooLarge.body).toMatchObject({ code: 'media_too_large', maxBytes: 5 * 1024 * 1024 });
    expect(await eventsSince(before)).toEqual([]);
  });

  it('lesson content, a lesson element (TSK-089) and the course cover accept an uploaded file; unreferenced old files are swept, referenced ones kept', async () => {
    const courseId = await createCourse('D');
    await api().put(`/api/courses/${courseId}/curriculum`).set(bearer('manager')).send({ sections: [{ items: [{ title: { ar: 'درس' }, isRequired: true, isPublished: true }] }] }).expect(200);
    const view = await api().get(`/api/courses/${courseId}/curriculum`).set(bearer('manager')).expect(200);
    const itemId = view.body.sections[0].items[0].id as string;

    const audio = await upload('manager', courseId, 'audio/mpeg', MP3).expect(201);
    const cover = await upload('manager', courseId, 'image/png', png()).expect(201);
    const orphan = await upload('manager', courseId, 'application/pdf', PDF).expect(201);
    const inElement = await upload('manager', courseId, 'application/pdf', PDF).expect(201);
    await api()
      .put(`/api/courses/${courseId}/curriculum/items/${itemId}/content`)
      .set(bearer('manager'))
      .send({ kind: 'audio', content: { url: audio.body.url, durationSeconds: 60 }, resources: [] })
      .expect(200);
    await api().patch(`/api/courses/${courseId}`).set(bearer('manager')).send({ coverImageUrl: cover.body.url }).expect(200);
    // TSK-089: a PDF element after the lesson's own content names the second upload.
    await api()
      .put(`/api/courses/${courseId}/curriculum/items/${itemId}/blocks`)
      .set(bearer('manager'))
      .send({ blocks: [{ kind: 'pdf', content: { url: inElement.body.url } }] })
      .expect(200);
    const badCover = await api().patch(`/api/courses/${courseId}`).set(bearer('manager')).send({ coverImageUrl: '/api/media/notours.png' }).expect(400);
    expect(badCover.body.message.join(' ')).toContain('coverImageUrl');

    const old = new Date(Date.now() - LESSON_MEDIA_ORPHAN_AGE_MS - 60_000);
    await prisma.mediaFile.updateMany({ where: { courseId }, data: { createdAt: old } });
    const swept = await app.get(CourseMediaService).sweepOrphans(courseId);
    expect(swept).toBe(1);
    const left = await prisma.mediaFile.findMany({ where: { courseId }, select: { file: true } });
    expect(left.map((row) => row.file).sort()).toEqual([audio.body.file, cover.body.file, inElement.body.file].sort());
    await api().get(orphan.body.url as string).expect(404);
  });

  it('API-371 — a malformed name, an unknown name and a homepage picture are 404 here', async () => {
    await api().get('/api/media/../../etc/passwd').expect(404);
    await api().get('/api/media/0123456789abcdef0123456789abcdef.mp3').expect(404);
    const homepage = await prisma.mediaFile.findFirst({ where: { courseId: null }, select: { file: true } });
    if (homepage) await api().get(`/api/media/${homepage.file}`).expect(404);
  });
});
