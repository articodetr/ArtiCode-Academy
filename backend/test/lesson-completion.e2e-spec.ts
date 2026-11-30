// TEST-364 — «إكمال الدرس»: the learner's explicit completion (API-234) end to end, against the live database: what the
// button of a text, PDF, image or file lesson stores, for whom, and who sees it afterwards. Every claim is checked on
// the `learning_progress` row itself, not only on the answer:
// - the four kinds complete once, with their instant, and the level's and the course's progress follow;
// - a repeated or a simultaneous request never counts a lesson twice;
// - the completion outlives a real sign-out and sign-in, and the class's teacher reads it (API-235), for a course and
//   for a subject of a school section (MOD-21);
// - nobody else can write one: the teacher, the office, a guardian, a student without an active enrollment, a student
//   of another section, or a request that names somebody else;
// - the author's preview writes nothing, a file video and an audio still complete by playback alone (D-R134), and the
//   learner calls record no audit event (D-R139).
// Skipped when no database is reachable. Fixtures carry a unique prefix and are deleted at the end (the hidden courses
// and classes of the school are found through their section subjects).
import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { PrismaPg } from '@prisma/adapter-pg';
import { config as loadDotenv } from 'dotenv';
import request from 'supertest';
import type { Response as SupertestResponse } from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { APP_CREATE_OPTIONS, configureApp } from '../src/app.setup.js';
import { REFRESH_COOKIE_NAME } from '../src/auth/cookies.js';
import { PasswordService } from '../src/auth/password.service.js';
import { postgresUrlFromEnv } from '../src/config/database-url.js';
import { ENV_FILE_PATHS } from '../src/config/env-files.js';
import { PrismaClient } from '../src/generated/prisma/client.js';
import { completionPercentOf } from '../src/learning/my-learning.policy.js';
import { calendarDateIn } from '../src/schedule/schedule.time.js';

loadDotenv({ path: [...ENV_FILE_PATHS], quiet: true });

const DATABASE_URL = process.env['DATABASE_URL'] || postgresUrlFromEnv(process.env, 'app');
const RUN = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`.toUpperCase();
const PREFIX = `LC${RUN}`;
const PASSWORD = 'Correct-Horse-Battery-9';
const USER_AGENT = 'TEST-364 supertest';
const NIL_ID = '00000000-0000-0000-0000-000000000000';
const BASE = '/api/me/learning';
/** Simultaneous requests for one lesson (the API's database pool holds ten connections). */
const RACERS = 8;

/** One lesson of each kind the button completes, with the content its kind is stored with. */
const MANUAL = {
  TXT: { kind: 'text', content: { body: { ar: 'نص الدرس كاملاً' } } },
  PDF: { kind: 'pdf', content: { url: 'https://files.example.org/lesson.pdf' } },
  IMG: { kind: 'image', content: { url: 'https://files.example.org/lesson.png', alt: { ar: 'صورة الدرس' } } },
  FILE: { kind: 'file', content: { url: 'https://files.example.org/lesson.docx', fileName: 'lesson.docx' } },
} as const;
type ManualKey = keyof typeof MANUAL;
const MANUAL_KEYS = Object.keys(MANUAL) as ManualKey[];

interface Counts {
  total: number;
  required: number;
  completed: number;
  completedRequired: number;
  percent: number | null;
  isComplete: boolean;
  completedAt: string | null;
}
interface Progress {
  state: string;
  completedAt: string | null;
  completionSource: string | null;
}
interface CompletionBody {
  progress: Progress;
  section: Counts;
  course: Counts;
  completedNow: boolean;
  certificate: { id: string; serial: string } | null;
}
interface TeacherRow {
  student: { id: string };
  progress: Counts;
  lastActivityAt: string | null;
  lastLesson: { id: string } | null;
}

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

/** The refresh cookie a sign-in sets. */
function refreshCookie(res: SupertestResponse): string {
  const header = res.headers['set-cookie'] as string | string[] | undefined;
  const line = (Array.isArray(header) ? header : header ? [header] : []).find((cookie) => cookie.startsWith(`${REFRESH_COOKIE_NAME}=`));
  expect(line, 'a sign-in sets the refresh cookie').toBeDefined();
  return line!.split(';')[0]!;
}

const available = DATABASE_URL ? await canConnect(DATABASE_URL) : false;

describe.skipIf(!available)('MOD-20 — completing a lesson by its button (e2e, TEST-364)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaClient;
  let passwords: PasswordService;
  let markId: string;
  let threshold: number;
  let courseId: string;
  let lockedOpensOn: string;
  const userIds: string[] = [];
  const roleIds: string[] = [];
  const courseIds: string[] = [];
  const subjectIds: string[] = [];
  const fx: Record<string, string> = {};
  const tokens: Record<string, string> = {};
  const cookies: Record<string, string> = {};
  const sections: Record<string, string> = {};
  const items: Record<string, string> = {};
  const classes: Record<string, string> = {};
  const school: Record<string, string> = {};
  /** Filled as the journey goes: when s1 completed each lesson, and what their teacher read before any of it. */
  const completedAt: Record<string, string> = {};
  let teacherBefore: TeacherRow;

  const email = (name: string) => `${name}-${RUN}@example.test`.toLowerCase();
  const id = (name: string) => fx[name]!;
  const api = () => request(app.getHttpServer());
  const bearer = (name: string) => ({ Authorization: `Bearer ${tokens[name]}`, 'User-Agent': USER_AGENT });
  const call = (who: string, method: 'get' | 'post' | 'put' | 'patch', path: string, body?: object) => {
    const req = api()[method](path).set(bearer(who));
    return body === undefined ? req : req.send(body);
  };
  const complete = (as: string, itemId: string, body: object = {}) => call(as, 'post', `${BASE}/items/${itemId}/complete`, body);
  const visit = (as: string, itemId: string) => call(as, 'post', `${BASE}/items/${itemId}/visit`, {});
  const playback = (as: string, itemId: string, body: object) => call(as, 'put', `${BASE}/items/${itemId}/playback`, body);
  const rowOf = (student: string, itemId: string) =>
    prisma.learningProgress.findUnique({ where: { studentUserId_syllabusItemId: { studentUserId: id(student), syllabusItemId: itemId } } });
  const rowsOf = (...names: string[]) => prisma.learningProgress.count({ where: { studentUserId: { in: names.map(id) } } });
  const teacherRow = async (classId: string, student: string): Promise<TeacherRow> => {
    const res = await call('teacher', 'get', `/api/classes/${classId}/learning-progress`);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    return (res.body.students as TeacherRow[]).find((row) => row.student.id === id(student))!;
  };

  async function signIn(name: string): Promise<void> {
    const res = await api().post('/api/auth/login').set({ 'User-Agent': USER_AGENT }).send({ identifier: email(name), password: PASSWORD }).expect(200);
    tokens[name] = res.body.accessToken as string;
    cookies[name] = refreshCookie(res);
  }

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
    await signIn(name);
  }

  async function createItem(name: string, course: string, data: Record<string, unknown>): Promise<void> {
    items[name] = (await prisma.courseSyllabusItem.create({ data: { courseId: course, title: { ar: `درس ${name}` }, ...data } as never, select: { id: true } })).id;
  }

  async function enroll(suffix: string, student: string, status: 'active' | 'pending' | 'withdrawn'): Promise<void> {
    const at = new Date('2026-02-01T09:00:00Z');
    await prisma.enrollment.create({
      data: {
        classId: classes[suffix]!,
        studentUserId: id(student),
        status,
        source: status === 'pending' ? 'self' : 'admin',
        enrolledAt: at,
        activatedAt: status === 'pending' ? null : at,
        requestedAt: status === 'pending' ? at : null,
        withdrawnAt: status === 'withdrawn' ? new Date(at.getTime() + 3600_000) : null,
      },
      select: { id: true },
    });
  }

  /** Requests of the API waiting for a lock while they write a completion (the API and this client share the app role). */
  async function waitingCompletions(): Promise<number> {
    const rows = await prisma.$queryRaw<{ n: number }[]>`
      SELECT count(*)::int AS n FROM pg_stat_activity
      WHERE datname = current_database() AND wait_event_type = 'Lock' AND query ILIKE '%INSERT INTO learning_progress%' AND pid <> pg_backend_pid()`;
    return rows[0]?.n ?? 0;
  }

  /** Runs `requests` while another transaction holds the learner's row, released once `waiters` of them wait; returns how many did. */
  async function withRowHeld<T>(student: string, itemId: string, waiters: number, requests: () => Promise<T>): Promise<{ result: T; waited: number }> {
    let release!: () => void;
    const released = new Promise<void>((resolve) => (release = resolve));
    let held!: () => void;
    const lockTaken = new Promise<void>((resolve) => (held = resolve));
    const holder = prisma.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT 1 FROM learning_progress WHERE student_user_id = ${id(student)}::uuid AND syllabus_item_id = ${itemId}::uuid FOR UPDATE`;
        held();
        await released;
      },
      { timeout: 15_000 },
    );
    await lockTaken;
    const pending = requests();
    const deadline = Date.now() + 8000;
    let waited = 0;
    while (waited < waiters && Date.now() < deadline) {
      waited = Math.max(waited, await waitingCompletions());
      if (waited < waiters) await new Promise((resolve) => setTimeout(resolve, 25));
    }
    release();
    const [result] = await Promise.all([pending, holder]);
    return { result, waited };
  }

  /** «الشعبة أ» and «الشعبة ب» with one subject each, through the API: in1 in A with `teacher`, in2 in B, four lessons written by that teacher. */
  async function buildSchool(): Promise<void> {
    const grade = (await call('admin', 'post', '/api/school/grades', { name: { ar: `${PREFIX} الصف الأول` } }).expect(201)).body as { id: string };
    const subject = (await call('admin', 'post', '/api/subjects', { name: { ar: `${PREFIX} القرآن الكريم` } }).expect(201)).body as { id: string };
    subjectIds.push(subject.id);
    for (const [key, ar, student] of [
      ['A', 'الشعبة أ', 'in1'],
      ['B', 'الشعبة ب', 'in2'],
    ] as const) {
      const section = (await call('admin', 'post', '/api/school/sections', { gradeId: grade.id, name: { ar } }).expect(201)).body as { id: string };
      const link = (
        await call('admin', 'post', `/api/school/sections/${section.id}/subjects`, { subjectId: subject.id, ...(key === 'A' ? { teacherUserId: id('teacher') } : {}) }).expect(201)
      ).body as { id: string; courseId: string; classId: string };
      school[`link${key}`] = link.id;
      school[`course${key}`] = link.courseId;
      school[`class${key}`] = link.classId;
      await call('admin', 'post', `/api/school/sections/${section.id}/students`, { studentIds: [id(student)] }).expect(200);
    }
    // The teacher of the subject writes its lessons (API-227/228), so the server itself accepts the content of every kind.
    const path = `/api/courses/${school['courseA']}/curriculum`;
    const written = await call('teacher', 'put', path, {
      sections: [{ title: { ar: 'الوحدة الأولى' }, items: MANUAL_KEYS.map((key) => ({ title: { ar: `درس ${key}` }, isRequired: true, isPublished: true })) }],
      looseItems: [],
    });
    expect(written.status, JSON.stringify(written.body)).toBe(200);
    const lessons = written.body.sections[0].items as { id: string }[];
    for (const [index, key] of MANUAL_KEYS.entries()) {
      school[key] = lessons[index]!.id;
      const saved = await call('teacher', 'put', `${path}/items/${school[key]}/content`, { ...MANUAL[key], resources: [] });
      expect(saved.status, `${key}: ${JSON.stringify(saved.body)}`).toBe(200);
      expect(saved.body).toMatchObject({ kind: MANUAL[key].kind, completionMode: 'manual' });
    }
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication<NestExpressApplication>(APP_CREATE_OPTIONS);
    configureApp(app);
    await app.init();
    // One listening server: the simultaneous requests below really meet.
    await app.listen(0, '127.0.0.1');
    prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: DATABASE_URL! }) });
    passwords = new PasswordService();
    const academy = await prisma.academy.findFirstOrThrow({ select: { timezone: true, settings: true } });
    threshold = completionPercentOf(academy.settings);

    for (const name of ['s1', 's2', 's3', 'sNone', 'sPending', 'sWithdrawn', 'in1', 'in2']) await createUser(name, ['student']);
    await createUser('guardian', ['guardian']);
    await createUser('teacher', ['teacher']);
    await createUser('admin', ['academy_admin']);
    const author = await prisma.role.create({
      data: { key: `test_lc_author_${RUN.toLowerCase()}`, label: { ar: 'معدّ المناهج' }, permissions: { create: ['courses.manage', 'courses.read'].map((permissionKey) => ({ permissionKey })) } },
      select: { id: true },
    });
    roleIds.push(author.id);
    await createUser('author', [], [author.id]);
    await prisma.guardianStudent.create({ data: { guardianUserId: id('guardian'), studentUserId: id('s1'), relationship: 'mother', isPrimary: true }, select: { studentUserId: true } });

    // A course of six required lessons — three in each level — with an optional YouTube video and an unpublished lesson.
    courseId = (await prisma.course.create({ data: { code: `${PREFIX}-C`, name: { ar: 'دورة الإكمال' }, status: 'published' }, select: { id: true } })).id;
    courseIds.push(courseId);
    sections['S1'] = (await prisma.courseSection.create({ data: { courseId, sortOrder: 0, title: { ar: 'الأول' } }, select: { id: true } })).id;
    sections['S2'] = (await prisma.courseSection.create({ data: { courseId, sortOrder: 1, title: { ar: 'الثاني' } }, select: { id: true } })).id;
    await createItem('TXT', courseId, { sectionId: sections['S1'], sortOrder: 0, ...MANUAL.TXT });
    await createItem('PDF', courseId, { sectionId: sections['S1'], sortOrder: 1, ...MANUAL.PDF });
    await createItem('VID', courseId, { sectionId: sections['S1'], sortOrder: 2, kind: 'video', content: { provider: 'file', url: 'https://cdn.example.org/lesson.mp4', durationSeconds: 100, captions: [] } });
    await createItem('IMG', courseId, { sectionId: sections['S2'], sortOrder: 3, ...MANUAL.IMG });
    await createItem('FILE', courseId, { sectionId: sections['S2'], sortOrder: 4, ...MANUAL.FILE });
    await createItem('AUD', courseId, { sectionId: sections['S2'], sortOrder: 5, kind: 'audio', content: { url: 'https://cdn.example.org/lesson.mp3', durationSeconds: 100 } });
    await createItem('HID', courseId, { sectionId: sections['S2'], sortOrder: 6, isPublished: false, ...MANUAL.TXT });
    await createItem('YT', courseId, {
      sectionId: null,
      sortOrder: 7,
      isRequired: false,
      kind: 'video',
      content: { provider: 'youtube', videoId: 'dQw4w9WgXcQ', url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', durationSeconds: null },
    });
    classes['A'] = (
      await prisma.class.create({
        data: { courseId, code: `${PREFIX}-A`, name: { ar: 'فصل أ' }, capacity: 20, status: 'running', teachers: { create: [{ teacherUserId: id('teacher'), role: 'lead' }] } },
        select: { id: true },
      })
    ).id;
    for (const name of ['s1', 's2', 's3']) await enroll('A', name, 'active');
    await enroll('A', 'sPending', 'pending');
    await enroll('A', 'sWithdrawn', 'withdrawn');

    // A course whose only level opens thirty days after its class starts, and the class starts today.
    const today = calendarDateIn(academy.timezone);
    const opens = new Date(`${today}T00:00:00.000Z`);
    opens.setUTCDate(opens.getUTCDate() + 30);
    lockedOpensOn = opens.toISOString().slice(0, 10);
    const lockedCourse = (await prisma.course.create({ data: { code: `${PREFIX}-L`, name: { ar: 'دورة بمستوى مقفل' }, status: 'published' }, select: { id: true } })).id;
    courseIds.push(lockedCourse);
    const lockedSection = (await prisma.courseSection.create({ data: { courseId: lockedCourse, sortOrder: 0, releaseAfterDays: 30 }, select: { id: true } })).id;
    await createItem('LOCK', lockedCourse, { sectionId: lockedSection, sortOrder: 0, ...MANUAL.PDF });
    classes['L'] = (
      await prisma.class.create({
        data: { courseId: lockedCourse, code: `${PREFIX}-L`, name: { ar: 'فصل المقفل' }, capacity: 5, status: 'running', startsOn: new Date(`${today}T00:00:00.000Z`) },
        select: { id: true },
      })
    ).id;
    await enroll('L', 's1', 'active');

    await buildSchool();
    // The sign-ins and the fixtures above recorded their events; the learner calls below record none.
    markId = (await prisma.auditLog.findFirst({ orderBy: { id: 'desc' }, select: { id: true } }))?.id ?? NIL_ID;
  }, 180_000);

  afterAll(async () => {
    try {
      if (prisma) {
        const ofRun = { name: { path: ['ar'], string_starts_with: PREFIX } };
        const schoolSections = (await prisma.schoolSection.findMany({ where: { grade: ofRun }, select: { id: true } })).map((row) => row.id);
        const links = await prisma.sectionSubject.findMany({ where: { sectionId: { in: schoolSections } }, select: { courseId: true, classId: true } });
        const allCourses = [...courseIds, ...links.map((row) => row.courseId)];
        const allClasses = [...Object.values(classes), ...links.map((row) => row.classId)];
        await prisma.sectionSubject.deleteMany({ where: { sectionId: { in: schoolSections } } });
        await prisma.certificate.deleteMany({ where: { studentUserId: { in: userIds } } });
        await prisma.learningProgress.deleteMany({ where: { courseId: { in: allCourses } } });
        await prisma.enrollment.deleteMany({ where: { classId: { in: allClasses } } });
        await prisma.class.deleteMany({ where: { id: { in: allClasses } } });
        await prisma.course.deleteMany({ where: { id: { in: allCourses } } });
        await prisma.sectionStudent.deleteMany({ where: { sectionId: { in: schoolSections } } });
        await prisma.schoolSection.deleteMany({ where: { id: { in: schoolSections } } });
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

  // --- The four kinds ------------------------------------------------------------------------------------------

  it('AC1 — a text, a PDF, an image and a file lesson each complete: the row with its source and instant, and the level and the course step by step', async () => {
    teacherBefore = await teacherRow(classes['A']!, 's1');

    // [lesson, required lessons of its level done, the level's percent, required lessons of the course done, the course's percent]
    const steps: [ManualKey, number, number, number, number][] = [
      ['TXT', 1, 33, 1, 16],
      ['PDF', 2, 66, 2, 33],
      ['IMG', 1, 33, 3, 50],
      ['FILE', 2, 66, 4, 66],
    ];
    expect(steps.map(([key]) => key)).toEqual(MANUAL_KEYS);
    for (const [key, sectionDone, sectionPercent, courseDone, coursePercent] of steps) {
      const itemId = items[key]!;
      const opened = (await call('s1', 'get', `${BASE}/items/${itemId}`).expect(200)).body;
      expect(opened).toMatchObject({ kind: MANUAL[key].kind, content: MANUAL[key].content, isRequired: true, completionMode: 'manual', progress: { state: 'not_started', completedAt: null } });
      expect((await visit('s1', itemId).expect(200)).body.progress).toMatchObject({ state: 'in_progress', completedAt: null });
      expect(await rowOf('s1', itemId), key).toMatchObject({ status: 'in_progress', completionSource: null, completedAt: null });

      const before = Date.now();
      const res = await complete('s1', itemId);
      const after = Date.now();
      expect(res.status, `${key}: ${JSON.stringify(res.body)}`).toBe(200);
      const body = res.body as CompletionBody;
      expect(body).toMatchObject({
        completedNow: true,
        certificate: null,
        progress: { state: 'completed', completionSource: 'manual' },
        section: { total: 3, required: 3, completed: sectionDone, completedRequired: sectionDone, percent: sectionPercent, isComplete: false },
        course: { total: 7, required: 6, completed: courseDone, completedRequired: courseDone, percent: coursePercent, isComplete: false, completedAt: null },
      });
      completedAt[key] = body.progress.completedAt!;
      expect(Date.parse(completedAt[key])).toBeGreaterThanOrEqual(before);
      expect(Date.parse(completedAt[key])).toBeLessThanOrEqual(after);

      const row = (await rowOf('s1', itemId))!;
      expect(row, key).toMatchObject({ status: 'completed', completionSource: 'manual', courseId });
      expect(row.completedAt!.toISOString()).toBe(completedAt[key]);
    }
    // One row per lesson, and none for the lessons nobody touched.
    expect(await rowsOf('s1')).toBe(4);
    expect(await prisma.learningProgress.count({ where: { studentUserId: id('s1'), status: 'completed' } })).toBe(4);
  });

  it('AC1 — a lesson never opened before completes directly too, with both of its instants', async () => {
    const before = Date.now();
    const body = (await complete('s3', items['PDF']!).expect(200)).body as CompletionBody;
    expect(body).toMatchObject({ completedNow: true, progress: { state: 'completed', completionSource: 'manual' }, course: { completedRequired: 1, percent: 16 } });
    const row = (await rowOf('s3', items['PDF']!))!;
    expect(row).toMatchObject({ status: 'completed', completionSource: 'manual' });
    expect(row.completedAt!.toISOString()).toBe(body.progress.completedAt);
    expect(row.firstOpenedAt.getTime()).toBeGreaterThanOrEqual(before);
  });

  // --- Never twice ---------------------------------------------------------------------------------------------

  it('AC2 — completing again writes nothing, and opening the lesson again only moves its last opening', async () => {
    const itemId = items['TXT']!;
    const first = (await rowOf('s1', itemId))!;
    const again = (await complete('s1', itemId).expect(200)).body as CompletionBody;
    expect(again).toMatchObject({
      completedNow: false,
      certificate: null,
      progress: { state: 'completed', completionSource: 'manual', completedAt: completedAt['TXT'] },
      section: { completed: 2, completedRequired: 2, percent: 66 },
      course: { completed: 4, completedRequired: 4, percent: 66 },
    });
    expect(await rowOf('s1', itemId)).toEqual(first); // every column, `updated_at` included

    expect((await visit('s1', itemId).expect(200)).body.progress).toMatchObject({ state: 'completed', completedAt: completedAt['TXT'] });
    const visited = (await rowOf('s1', itemId))!;
    expect(visited).toEqual({ ...first, lastOpenedAt: visited.lastOpenedAt, updatedAt: visited.updatedAt });
    expect(visited.lastOpenedAt.getTime()).toBeGreaterThan(first.lastOpenedAt.getTime());

    expect((await complete('s1', itemId).expect(200)).body).toMatchObject({ completedNow: false, progress: { completedAt: completedAt['TXT'] }, course: { completed: 4, percent: 66 } });
    expect(await rowOf('s1', itemId)).toEqual(visited);
    expect(await rowsOf('s1')).toBe(4);
  });

  it('AC2 — simultaneous requests for one lesson count it once, with one instant in every answer', async () => {
    const check = async (itemId: string, answers: SupertestResponse[], done: number) => {
      expect(answers.map((res) => res.status)).toEqual(Array.from({ length: RACERS }, () => 200));
      const bodies = answers.map((res) => res.body as CompletionBody);
      expect(bodies.filter((body) => body.completedNow)).toHaveLength(1);
      const instants = new Set(bodies.map((body) => body.progress.completedAt));
      expect(instants.size).toBe(1);
      for (const body of bodies) expect(body).toMatchObject({ progress: { state: 'completed', completionSource: 'manual' }, course: { completed: done, completedRequired: done } });
      const rows = await prisma.learningProgress.findMany({ where: { studentUserId: id('s2'), syllabusItemId: itemId } });
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ status: 'completed', completionSource: 'manual' });
      expect(instants).toEqual(new Set([rows[0]!.completedAt!.toISOString()]));
    };
    const race = (itemId: string) => Promise.all(Array.from({ length: RACERS }, async () => complete('s2', itemId)));

    // A lesson never opened: every request tries to insert the row.
    await check(items['IMG']!, await race(items['IMG']!), 1);

    // An opened lesson whose row is held until all of them wait for it: the overlap is certain, not a matter of luck.
    await visit('s2', items['FILE']!).expect(200);
    const { result, waited } = await withRowHeld('s2', items['FILE']!, RACERS, () => race(items['FILE']!));
    expect(waited).toBe(RACERS);
    await check(items['FILE']!, result, 2);
  }, 40_000);

  // --- It stays, and the teacher sees it -----------------------------------------------------------------------

  it('AC3 — the completion is there after a real sign-out and a new sign-in: the lesson, the workspace and «my courses»', async () => {
    await api().post('/api/auth/logout').set({ 'User-Agent': USER_AGENT, Cookie: cookies['s1']! }).expect(204);
    await api().post('/api/auth/refresh').set({ 'User-Agent': USER_AGENT, Cookie: cookies['s1']! }).expect(401); // the session is really over
    const oldToken = tokens['s1'];
    await signIn('s1');
    expect(tokens['s1']).not.toBe(oldToken);

    const workspace = (await call('s1', 'get', `${BASE}/courses/${courseId}`).expect(200)).body as { sections: { items: { id: string; state: string; completedAt: string | null }[] }[]; progress: Counts };
    const listed = new Map(workspace.sections.flatMap((section) => section.items).map((item) => [item.id, item]));
    for (const key of MANUAL_KEYS) {
      expect(listed.get(items[key]!), key).toMatchObject({ state: 'completed', completedAt: completedAt[key] });
      expect((await call('s1', 'get', `${BASE}/items/${items[key]}`).expect(200)).body.progress, key).toMatchObject({ state: 'completed', completionSource: 'manual', completedAt: completedAt[key] });
    }
    expect(listed.get(items['VID']!)).toMatchObject({ state: 'not_started', completedAt: null });
    expect(workspace.progress).toMatchObject({ completed: 4, completedRequired: 4, required: 6, percent: 66, isComplete: false });

    const mine = (await call('s1', 'get', BASE).expect(200)).body.items as { class: { id: string }; progress: Counts; lastActivityAt: string | null }[];
    expect(mine.find((item) => item.class.id === classes['A'])!.progress).toEqual(workspace.progress);
  });

  it('AC4 — the class’s teacher sees the student’s progress move, with the same numbers the student sees', async () => {
    expect(teacherBefore).toMatchObject({ progress: { completed: 0, completedRequired: 0, required: 6, percent: 0, isComplete: false }, lastActivityAt: null, lastLesson: null });
    const after = await teacherRow(classes['A']!, 's1');
    const workspace = (await call('s1', 'get', `${BASE}/courses/${courseId}`).expect(200)).body as { progress: Counts };
    expect(after.progress).toEqual(workspace.progress);
    expect(after.progress).toMatchObject({ completed: 4, completedRequired: 4, percent: 66, isComplete: false, completedAt: null });
    // AC2 opened the text lesson again after every completion: it is the last one, at that opening.
    expect(after.lastLesson?.id).toBe(items['TXT']);
    expect(after.lastActivityAt).toBe((await rowOf('s1', items['TXT']!))!.lastOpenedAt.toISOString());
    expect(Date.parse(after.lastActivityAt!)).toBeGreaterThan(Date.parse(completedAt['FILE']!));

    // A lesson completed without being opened is activity too, and the last lesson.
    expect(await teacherRow(classes['A']!, 's3')).toMatchObject({
      progress: { completed: 1, percent: 16 },
      lastActivityAt: (await rowOf('s3', items['PDF']!))!.completedAt!.toISOString(),
      lastLesson: { id: items['PDF'] },
    });
  });

  it('AC4 — the same in a school subject (MOD-21): its student completes the four kinds, its teacher sees it, and a student of another section writes nothing', async () => {
    const classId = school['classA']!;
    expect(await teacherRow(classId, 'in1')).toMatchObject({ progress: { total: 4, required: 4, completed: 0, percent: 0, isComplete: false }, lastActivityAt: null, lastLesson: null });

    // The other section has the same subject with its own teacher, students and lessons.
    for (const key of MANUAL_KEYS) {
      expect((await complete('in2', school[key]!).expect(403)).body, key).toMatchObject({ code: 'not_enrolled', reason: 'not_enrolled', courseId: school['courseA'] });
      await visit('in2', school[key]!).expect(403);
    }
    expect(await rowsOf('in2')).toBe(0);

    for (const [index, key] of MANUAL_KEYS.entries()) {
      const done = index + 1;
      const last = done === MANUAL_KEYS.length;
      if (last) {
        // While the subject is stopped its lessons are closed: nothing is written. They open again with it.
        await call('admin', 'patch', `/api/school/section-subjects/${school['linkA']}`, { isActive: false }).expect(200);
        expect((await complete('in1', school[key]!).expect(403)).body).toMatchObject({ code: 'not_enrolled' });
        expect(await rowOf('in1', school[key]!)).toBeNull();
        await call('admin', 'patch', `/api/school/section-subjects/${school['linkA']}`, { isActive: true }).expect(200);
      }
      const body = (await complete('in1', school[key]!).expect(200)).body as CompletionBody;
      // Finishing the published lessons of a subject earns no certificate: its lessons go on all year.
      expect(body, key).toMatchObject({ completedNow: true, certificate: null, course: { completed: done, completedRequired: done, percent: done * 25, isComplete: last } });
      const row = (await rowOf('in1', school[key]!))!;
      expect(row, key).toMatchObject({ status: 'completed', completionSource: 'manual', courseId: school['courseA'] });
      expect(row.completedAt!.toISOString()).toBe(body.progress.completedAt);
      expect(await teacherRow(classId, 'in1'), key).toMatchObject({
        progress: { completed: done, completedRequired: done, percent: done * 25, isComplete: last, completedAt: last ? body.progress.completedAt : null },
        lastActivityAt: body.progress.completedAt,
        lastLesson: { id: school[key] },
      });
    }
    expect(await prisma.certificate.count({ where: { studentUserId: id('in1') } })).toBe(0);
    // Its teacher reads their own section only.
    await call('teacher', 'get', `/api/classes/${school['classB']}/learning-progress`).expect(404);
  }, 40_000);

  // --- Who may write one ---------------------------------------------------------------------------------------

  it('AC5 — only the student’s own active enrollment writes a completion: everyone else is refused and leaves no row', async () => {
    const itemId = items['TXT']!;
    const rowsBefore = await prisma.learningProgress.count({ where: { courseId } });
    expect((await api().post(`${BASE}/items/${itemId}/complete`).set({ 'User-Agent': USER_AGENT }).send({}).expect(401)).body).toMatchObject({ code: 'unauthenticated' });

    for (const who of ['teacher', 'author', 'admin', 'guardian', 'sNone', 'sWithdrawn']) {
      expect((await complete(who, itemId).expect(403)).body, who).toMatchObject({ code: 'not_enrolled', reason: 'not_enrolled', courseId });
    }
    expect((await complete('sPending', itemId).expect(403)).body).toMatchObject({ code: 'not_enrolled', reason: 'pending', courseId });
    expect(await rowsOf('teacher', 'author', 'admin', 'guardian', 'sNone', 'sWithdrawn', 'sPending')).toBe(0);

    // A draft lesson looks exactly like one that does not exist.
    for (const unknown of [items['HID']!, randomUUID()]) {
      expect((await complete('s1', unknown).expect(404)).body).toMatchObject({ code: 'lesson_not_found', itemId: unknown });
      expect(await prisma.learningProgress.count({ where: { syllabusItemId: unknown } })).toBe(0);
    }
    await complete('s1', 'not-a-uuid').expect(400);
    // A level that opens later.
    expect((await complete('s1', items['LOCK']!).expect(403)).body).toMatchObject({ code: 'level_not_open', itemId: items['LOCK'], opensOn: lockedOpensOn });
    expect(await prisma.learningProgress.count({ where: { syllabusItemId: items['LOCK'] } })).toBe(0);

    expect(await prisma.learningProgress.count({ where: { courseId } })).toBe(rowsBefore);
  });

  it('AC5 — the route takes no student: whatever a body or a query names, only the caller’s own progress can move', async () => {
    const itemId = items['TXT']!;
    const naming = (name: string) => ({ studentId: id(name), studentUserId: id(name), userId: id(name) });
    expect(await rowOf('s3', itemId)).toBeNull();

    // Somebody without an enrollment, the student's own teacher and guardian: refused, whoever they name.
    for (const who of ['sNone', 'teacher', 'guardian']) expect((await complete(who, itemId, naming('s3')).expect(403)).body, who).toMatchObject({ code: 'not_enrolled' });
    expect(await rowOf('s3', itemId)).toBeNull();

    // A classmate naming s3 completes their own lesson: the body and the query are not read.
    const res = await call('s2', 'post', `${BASE}/items/${itemId}/complete?studentId=${id('s3')}`, naming('s3'));
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body).toMatchObject({ completedNow: true, course: { completed: 3 } });
    expect(await rowOf('s2', itemId)).toMatchObject({ status: 'completed', completionSource: 'manual' });
    expect(await rowOf('s3', itemId)).toBeNull();
    expect((await call('s3', 'get', `${BASE}/items/${itemId}`).expect(200)).body.progress).toMatchObject({ state: 'not_started', completedAt: null });
  });

  it('AC6 — «معاينة كطالب»: the teacher and the author read the curriculum (API-226) and no progress of theirs ever exists', async () => {
    const previews: [string, string, string[]][] = [
      ['teacher', courseId, [items['TXT']!, items['PDF']!, items['VID']!]],
      ['author', courseId, [items['IMG']!, items['FILE']!, items['AUD']!]],
      ['teacher', school['courseA']!, MANUAL_KEYS.map((key) => school[key]!)],
    ];
    for (const [who, course, lessons] of previews) {
      const curriculum = (await call(who, 'get', `/api/courses/${course}/curriculum`).expect(200)).body as { sections: { items: { id: string }[] }[] };
      const listed = curriculum.sections.flatMap((section) => section.items).map((item) => item.id);
      expect(listed).toEqual(expect.arrayContaining(lessons));
      for (const itemId of lessons) {
        expect((await complete(who, itemId).expect(403)).body.code).toBe('not_enrolled');
        expect((await visit(who, itemId).expect(403)).body.code).toBe('not_enrolled');
        expect((await playback(who, itemId, { positionSeconds: 1, ranges: [[0, 1]] }).expect(403)).body.code).toBe('not_enrolled');
      }
    }
    expect(await rowsOf('teacher', 'author', 'admin')).toBe(0);
  });

  // --- Video and audio complete by themselves ------------------------------------------------------------------

  it('AC7 — a file video and an audio refuse the button and still complete by playback alone, once, at the academy’s share', async () => {
    for (const [index, key] of (['VID', 'AUD'] as const).entries()) {
      const itemId = items[key]!;
      const refused = { code: 'completion_by_playback', itemId, thresholdPercent: threshold };
      expect((await call('s1', 'get', `${BASE}/items/${itemId}`).expect(200)).body).toMatchObject({ completionMode: 'playback', completionPercent: threshold });
      expect((await complete('s1', itemId).expect(409)).body, key).toMatchObject(refused);
      expect(await rowOf('s1', itemId), key).toBeNull();
      await visit('s1', itemId).expect(200);
      expect((await complete('s1', itemId).expect(409)).body, key).toMatchObject(refused);
      expect(await rowOf('s1', itemId), key).toMatchObject({ status: 'in_progress', completedAt: null, completionSource: null });

      // The server's clock caps what one save may add, so the previous opening and save are moved ten minutes back.
      const backdate = () =>
        prisma.learningProgress.update({
          where: { studentUserId_syllabusItemId: { studentUserId: id('s1'), syllabusItemId: itemId } },
          data: { lastOpenedAt: new Date(Date.now() - 600_000), lastPlaybackAt: new Date(Date.now() - 600_000) },
          select: { status: true },
        });
      const last = index === 1;
      await backdate();
      const below = (await playback('s1', itemId, { positionSeconds: threshold - 1, ranges: [[0, threshold - 1]] }).expect(200)).body;
      expect(below, key).toMatchObject({ completedNow: false, capped: false, progress: { state: 'in_progress', watchedPercent: threshold - 1, completedAt: null }, course: { completed: 4 + index } });
      expect(await rowOf('s1', itemId), key).toMatchObject({ status: 'in_progress', watchedSeconds: threshold - 1 });

      await backdate();
      const reached = (await playback('s1', itemId, { positionSeconds: threshold, ranges: [[threshold - 1, threshold]] }).expect(200)).body;
      expect(reached, key).toMatchObject({
        completedNow: true,
        progress: { state: 'completed', completionSource: 'playback', watchedPercent: threshold },
        course: { completed: 5 + index, completedRequired: 5 + index, percent: last ? 100 : 83, isComplete: last },
      });
      const row = (await rowOf('s1', itemId))!;
      expect(row, key).toMatchObject({ status: 'completed', completionSource: 'playback' });
      expect(row.completedAt!.toISOString()).toBe(reached.progress.completedAt);

      const more = (await playback('s1', itemId, { positionSeconds: 5, ranges: [[0, 5]] }).expect(200)).body;
      expect(more, key).toMatchObject({ completedNow: false, progress: { state: 'completed', completedAt: reached.progress.completedAt } });
      expect((await complete('s1', itemId).expect(409)).body, key).toMatchObject(refused);
      expect((await rowOf('s1', itemId))!.completedAt!.toISOString()).toBe(reached.progress.completedAt);

      // The last required lesson completes the course and issues its one certificate (CH-0363); the first does not.
      if (last) expect(reached.certificate).toMatchObject({ serial: expect.any(String) });
      else expect(reached.certificate).toBeNull();
      expect(more.certificate).toBeNull();
    }
    // The four buttons and the two media, together, are the whole course — for the teacher too.
    const row = await teacherRow(classes['A']!, 's1');
    expect(row.progress).toMatchObject({ completed: 6, completedRequired: 6, required: 6, percent: 100, isComplete: true });
    expect(row.progress.completedAt).toBe((await rowOf('s1', items['AUD']!))!.completedAt!.toISOString());
    expect((await complete('s1', items['FILE']!).expect(200)).body).toMatchObject({ completedNow: false, certificate: null, course: { percent: 100, isComplete: true } });
    expect(await prisma.certificate.count({ where: { studentUserId: id('s1'), courseId } })).toBe(1);

    // A YouTube video is measured by the page, which still reports its completion through this route (J-F64).
    expect((await call('s2', 'get', `${BASE}/items/${items['YT']}`).expect(200)).body).toMatchObject({ kind: 'video', completionMode: 'manual' });
    expect((await complete('s2', items['YT']!).expect(200)).body).toMatchObject({ completedNow: true, progress: { state: 'completed' } });
  }, 40_000);

  it('AC8 — no learner call records an audit event (D-R139): only AC3’s sign-out and sign-in, and the one certificate, do', async () => {
    const actors = ['s1', 's2', 's3', 'sNone', 'sPending', 'sWithdrawn', 'in1', 'in2', 'guardian', 'teacher', 'author'].map(id);
    const recorded = await prisma.auditLog.findMany({ where: { id: { gt: markId }, actorUserId: { in: actors } }, orderBy: { id: 'asc' }, select: { action: true, actorUserId: true } });
    expect(recorded).toEqual([
      { action: 'auth.logout', actorUserId: id('s1') },
      { action: 'auth.refresh.reuse_detected', actorUserId: id('s1') }, // AC3 presents the signed-out cookie again
      { action: 'auth.login.succeeded', actorUserId: id('s1') },
    ]);
    const touched = [...courseIds, ...Object.values(items), ...MANUAL_KEYS.map((key) => school[key]!), classes['A']!, classes['L']!];
    const about = await prisma.auditLog.findMany({ where: { id: { gt: markId }, entityId: { in: touched } }, select: { action: true, actorUserId: true, entityId: true } });
    expect(about).toEqual([{ action: 'certificates.issued', actorUserId: null, entityId: classes['A'] }]);
  });
});
