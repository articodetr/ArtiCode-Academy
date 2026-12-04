// TEST-381 / TEST-382 (e2e) — MOD-22, the curriculum library, through the real API and database: the office imports
// a book of an approved source into the grade it is written for (one book for two subjects, never another grade),
// reviews and publishes it, adds one by hand with a section link, and sees where a subject has no approved book; the
// teacher of a school subject picks a published book of their own subject and grade for a lesson with its unit and
// pages; the student sees it on the lesson; a teacher-only reference, a draft, an archived book and another grade's
// book never reach them. Exactly one event per effective write. Skipped when no database is reachable.
//
// The import needs a grade NAMED like the entry's grade («الصف الأول» …): the suite takes the first catalog grade the
// database has no grade for, creates it, and deletes it at the end with every other fixture (by id).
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
import { CATALOG_BOOKS, CATALOG_GRADE_NAMES } from '../src/library/library.catalog.js';
import { isCatalogGrade } from '../src/library/library.policy.js';

loadDotenv({ path: [...ENV_FILE_PATHS], quiet: true });

const DATABASE_URL = process.env['DATABASE_URL'] || postgresUrlFromEnv(process.env, 'app');
const RUN = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`.toUpperCase();
const PREFIX = `LIB${RUN}`;
const PASSWORD = 'Correct-Horse-Battery-9';
const USER_AGENT = 'TEST-381 supertest';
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

type Method = 'get' | 'post' | 'put' | 'patch' | 'delete';

interface BookBody {
  id: string;
  status: string;
  importKey: string | null;
  links: { subject: { id: string }; grade: { id: string }; section: { id: string } | null }[];
  lessonCount: number;
  publishedAt: string | null;
}

describe.skipIf(!available)('MOD-22 — the curriculum library (e2e, TEST-381/TEST-382)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaClient;
  let passwords: PasswordService;
  const userIds: string[] = [];
  const roleIds: string[] = [];
  const subjectIds: string[] = [];
  const gradeIds: string[] = [];
  const bookIds: string[] = [];
  const fx: Record<string, string> = {};
  const tokens: Record<string, string> = {};
  const ids: Record<string, string> = {};
  const courses: Record<string, string> = {};
  let gradeNumber = 0;
  let entryKey = '';

  const email = (name: string) => `${name.toLowerCase()}-${RUN.toLowerCase()}@example.test`;
  const id = (name: string) => fx[name]!;
  const call = (who: string, method: Method, path: string, body?: object) => {
    const req = request(app.getHttpServer())[method](path).set({ Authorization: `Bearer ${tokens[who]}`, 'User-Agent': USER_AGENT });
    return body === undefined ? req : req.send(body);
  };
  const events = (actor: string, action: string) => prisma.auditLog.count({ where: { actorUserId: id(actor), action } });
  const book = (bookId: string, path = '') => `/api/library/books/${bookId}${path}`;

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
      data: { key: `test_lib_${suffix}_${RUN.toLowerCase()}`, label: { ar: `دور ${suffix}` }, permissions: { create: keys.map((permissionKey) => ({ permissionKey })) } },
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

    // The first catalog grade the database has no grade for, with an entry not imported yet.
    const grades = await prisma.schoolGrade.findMany({ select: { id: true, name: true } });
    const named = grades.map((row) => {
      const name = row.name as { ar: string; en?: string };
      return { id: row.id, names: [name.ar, ...(name.en ? [name.en] : [])] };
    });
    const imported = new Set((await prisma.libraryBook.findMany({ where: { importKey: { not: null } }, select: { importKey: true } })).map((row) => row.importKey));
    const choice = Object.keys(CATALOG_GRADE_NAMES)
      .map(Number)
      .find((n) => named.every((grade) => !isCatalogGrade(grade, n)) && CATALOG_BOOKS.some((entry) => entry.grade === n && !imported.has(entry.key)));
    if (choice === undefined) throw new Error('every catalog grade exists in this database: run the suite on a database without them');
    gradeNumber = choice;
    // A shared Quran and Islamic Education entry when the grade has one, else the grade's first entry.
    const entries = CATALOG_BOOKS.filter((entry) => entry.grade === choice && !imported.has(entry.key));
    entryKey = (entries.find((entry) => entry.subjects.length > 1) ?? entries[0])!.key;

    await createUser('admin', ['academy_admin']);
    // Builds the school and manages the library, nothing else.
    await createUser('office', [], [await customRole('office', ['classes.manage'])]);
    await createUser('teacher', ['teacher']);
    await createUser('otherTeacher', ['teacher']);
    await createUser('student', ['student']);
  }, 60_000);

  afterAll(async () => {
    try {
      if (prisma) {
        const sections = await prisma.schoolSection.findMany({ where: { gradeId: { in: gradeIds } }, select: { id: true } });
        const sectionIds = sections.map((row) => row.id);
        const rows = await prisma.sectionSubject.findMany({ where: { sectionId: { in: sectionIds } }, select: { courseId: true, classId: true } });
        const classIds = rows.map((row) => row.classId);
        const hidden = rows.map((row) => row.courseId);
        await prisma.learningItemBook.deleteMany({ where: { OR: [{ bookId: { in: bookIds } }, { item: { courseId: { in: hidden } } }] } });
        await prisma.sectionSubject.deleteMany({ where: { sectionId: { in: sectionIds } } });
        await prisma.learningProgress.deleteMany({ where: { courseId: { in: hidden } } });
        await prisma.enrollment.deleteMany({ where: { classId: { in: classIds } } });
        await prisma.class.deleteMany({ where: { id: { in: classIds } } });
        await prisma.course.deleteMany({ where: { id: { in: hidden } } });
        await prisma.sectionStudent.deleteMany({ where: { OR: [{ sectionId: { in: sectionIds } }, { transferredToId: { in: sectionIds } }] } });
        await prisma.libraryBook.deleteMany({ where: { id: { in: bookIds } } });
        await prisma.schoolSection.deleteMany({ where: { id: { in: sectionIds } } });
        await prisma.schoolGrade.deleteMany({ where: { id: { in: gradeIds } } });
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

  it('builds a school: the catalog grade and another one, a section in each, three subjects taught there', async () => {
    const grade = await call('admin', 'post', '/api/school/grades', { name: { ar: CATALOG_GRADE_NAMES[gradeNumber]!.ar } }).expect(201);
    ids['grade'] = grade.body.id as string;
    gradeIds.push(ids['grade']);
    const other = await call('admin', 'post', '/api/school/grades', { name: { ar: `${PREFIX} صف آخر` } }).expect(201);
    ids['otherGrade'] = other.body.id as string;
    gradeIds.push(ids['otherGrade']);
    for (const [key, gradeKey, ar] of [
      ['secA', 'grade', 'الشعبة أ'],
      ['secB', 'grade', 'الشعبة ب'],
      ['otherSec', 'otherGrade', 'الشعبة أ'],
    ] as const) {
      ids[key] = (await call('admin', 'post', '/api/school/sections', { gradeId: ids[gradeKey], name: { ar } }).expect(201)).body.id as string;
    }
    for (const [key, ar] of [
      ['quran', 'القرآن الكريم'],
      ['islamic', 'التربية الإسلامية'],
      ['national', 'التربية الوطنية'],
    ] as const) {
      const res = await call('admin', 'post', '/api/subjects', { name: { ar: `${PREFIX} ${ar}` } }).expect(201);
      ids[key] = res.body.id as string;
      subjectIds.push(ids[key]);
    }
    const add = async (sectionKey: string, subjectKey: string, teacher?: string) =>
      (await call('admin', 'post', `/api/school/sections/${ids[sectionKey]}/subjects`, { subjectId: ids[subjectKey], ...(teacher ? { teacherUserId: id(teacher) } : {}) }).expect(201)).body as {
        courseId: string;
      };
    courses['quranA'] = (await add('secA', 'quran', 'teacher')).courseId;
    courses['quranB'] = (await add('secB', 'quran', 'otherTeacher')).courseId;
    courses['islamicA'] = (await add('secA', 'islamic', 'teacher')).courseId;
    courses['nationalA'] = (await add('secA', 'national')).courseId;
    courses['quranOther'] = (await add('otherSec', 'quran', 'teacher')).courseId;
    await call('admin', 'post', `/api/school/sections/${ids['secA']}/students`, { studentIds: [id('student')] }).expect(200);
  });

  it('keeps the library to `classes.manage`', async () => {
    for (const who of ['teacher', 'student']) {
      await call(who, 'get', '/api/library/books').expect(403);
      await call(who, 'get', '/api/library/catalog').expect(403);
      await call(who, 'get', '/api/library/coverage').expect(403);
      await call(who, 'post', '/api/library/books', { title: { ar: 'كتاب' } }).expect(403);
    }
    await call('office', 'get', '/api/library/books').expect(200);
  });

  it('API-358: lists the approved entries, with the academy’s grade of the same name', async () => {
    const res = await call('office', 'get', '/api/library/catalog').expect(200);
    expect(res.body.sources).toHaveLength(1);
    expect(res.body.sources[0]).toMatchObject({ key: 'meoh-hadramout', curriculum: 'منهج عدن', pageUrl: 'https://meoh.gov.ye/services/subjects/' });
    expect(res.body.items).toHaveLength(CATALOG_BOOKS.length);
    const entry = (res.body.items as { key: string; grade: { number: number; match: { id: string } | null }; imported: unknown }[]).find((item) => item.key === entryKey)!;
    expect(entry.grade).toMatchObject({ number: gradeNumber, match: { id: ids['grade'] } });
    expect(entry.imported).toBeNull();
  });

  it('API-359: imports an entry once, as a draft, into its own grade only — one book for two subjects', async () => {
    const links = [
      { subjectId: ids['quran'], gradeId: ids['grade'] },
      { subjectId: ids['islamic'], gradeId: ids['grade'] },
    ];
    expect((await call('office', 'post', '/api/library/catalog/import', { key: 'no-such-entry', links }).expect(404)).body).toMatchObject({ code: 'catalog_entry_not_found' });
    expect((await call('office', 'post', '/api/library/catalog/import', { key: entryKey, links: [links[0], links[0]] }).expect(400)).body).toMatchObject({ code: 'links_invalid' });
    expect((await call('office', 'post', '/api/library/catalog/import', { key: entryKey, links: [{ subjectId: NIL_ID, gradeId: ids['grade'] }] }).expect(404)).body).toMatchObject({
      code: 'subject_not_found',
    });
    // Never a book of another grade (D-R187).
    expect((await call('office', 'post', '/api/library/catalog/import', { key: entryKey, links: [{ subjectId: ids['quran'], gradeId: ids['otherGrade'] }] }).expect(422)).body).toMatchObject({
      code: 'grade_mismatch',
      gradeId: ids['otherGrade'],
      grade: gradeNumber,
    });
    await call('office', 'post', '/api/library/catalog/import', { key: entryKey, links: [] }).expect(400);

    const res = await call('office', 'post', '/api/library/catalog/import', { key: entryKey, links }).expect(201);
    const imported = res.body as BookBody & { curriculum: string; sourceUrl: string; fileUrl: string; rightsNote: string; edition: string | null };
    bookIds.push(imported.id);
    ids['imported'] = imported.id;
    const entry = CATALOG_BOOKS.find((item) => item.key === entryKey)!;
    expect(imported).toMatchObject({ status: 'draft', importKey: entryKey, curriculum: 'منهج عدن', sourceUrl: 'https://meoh.gov.ye/services/subjects/', fileUrl: entry.fileUrl, edition: null, publishedAt: null });
    expect(imported.rightsNote).toContain('لا تذكر الصفحة ترخيصاً');
    expect(imported.links.map((link) => link.subject.id).sort()).toEqual([ids['quran'], ids['islamic']].sort());
    expect(imported.links.every((link) => link.grade.id === ids['grade'] && link.section === null)).toBe(true);
    expect(await prisma.libraryBook.count({ where: { importKey: entryKey } })).toBe(1);

    expect((await call('office', 'post', '/api/library/catalog/import', { key: entryKey, links }).expect(409)).body).toMatchObject({ code: 'book_already_imported', bookId: imported.id });
    expect(await events('office', 'library.books.imported')).toBe(1);
    const catalog = await call('office', 'get', '/api/library/catalog').expect(200);
    expect((catalog.body.items as { key: string; imported: unknown }[]).find((item) => item.key === entryKey)!.imported).toEqual({ bookId: imported.id, status: 'draft' });
  });

  it('API-351/353/356: adds a book by hand with a section link, reviews it and its links', async () => {
    const bad = await call('office', 'post', '/api/library/books', {
      title: { ar: `${PREFIX} كتاب يدوي` },
      links: [{ subjectId: ids['national'], gradeId: ids['grade'], sectionId: ids['otherSec'] }],
    }).expect(422);
    expect(bad.body).toMatchObject({ code: 'section_not_in_grade', sectionId: ids['otherSec'], gradeId: ids['grade'] });
    await call('office', 'post', '/api/library/books', { title: { ar: 'ك' }, fileUrl: 'http://files.example.test/b.pdf' }).expect(400);
    await call('office', 'post', '/api/library/books', { title: { ar: 'ك' }, part: 0 }).expect(400);

    const created = await call('office', 'post', '/api/library/books', {
      title: { ar: `${PREFIX} التربية الوطنية`, en: 'National Education' },
      part: 1,
      curriculum: '  منهج عدن  ',
      pageCount: 40,
      links: [{ subjectId: ids['national'], gradeId: ids['grade'], sectionId: ids['secA'] }],
    }).expect(201);
    const manual = created.body as BookBody & { curriculum: string };
    bookIds.push(manual.id);
    ids['manual'] = manual.id;
    expect(manual).toMatchObject({ status: 'draft', importKey: null, curriculum: 'منهج عدن', part: 1, lessonCount: 0 });
    expect(manual.links).toHaveLength(1);
    expect(manual.links[0]!.section).toMatchObject({ id: ids['secA'] });

    // Nothing to publish it from yet.
    expect((await call('office', 'post', book(manual.id, '/status'), { action: 'publish' }).expect(409)).body).toMatchObject({ code: 'book_not_publishable', missing: ['fileUrl'] });
    expect((await call('office', 'patch', book(manual.id), {}).expect(400)).body).toMatchObject({ code: 'nothing_to_update' });
    await call('office', 'patch', book(manual.id), { fileUrl: 'https://files.example.test/national.pdf', edition: 'الطبعة الأولى' }).expect(200);
    // The same values again write nothing.
    await call('office', 'patch', book(manual.id), { fileUrl: 'https://files.example.test/national.pdf', title: { ar: `${PREFIX} التربية الوطنية`, en: 'National Education' } }).expect(200);
    expect(await events('office', 'library.books.updated')).toBe(1);
    const updated = await prisma.auditLog.findFirst({ where: { actorUserId: id('office'), action: 'library.books.updated' }, select: { metadata: true } });
    expect(updated!.metadata).toEqual({ fields: ['edition', 'fileUrl'] });

    // Links: a duplicate, then the whole grade instead of one section.
    expect(
      (
        await call('office', 'put', book(manual.id, '/links'), {
          links: [
            { subjectId: ids['national'], gradeId: ids['grade'] },
            { subjectId: ids['national'], gradeId: ids['grade'], sectionId: null },
          ],
        }).expect(400)
      ).body,
    ).toMatchObject({ code: 'links_invalid' });
    const relinked = await call('office', 'put', book(manual.id, '/links'), { links: [{ subjectId: ids['national'], gradeId: ids['grade'] }] }).expect(200);
    expect((relinked.body as BookBody).links.map((link) => link.section)).toEqual([null]);
    await call('office', 'put', book(manual.id, '/links'), { links: [{ subjectId: ids['national'], gradeId: ids['grade'] }] }).expect(200);
    expect(await events('office', 'library.books.links.changed')).toBe(1);
    await call('office', 'put', book(NIL_ID, '/links'), { links: [] }).expect(404);
  });

  it('API-355/357: publishes after review; the coverage shows each grade subject with or without an approved book', async () => {
    const rowOf = async (subjectKey: string) => {
      const res = await call('office', 'get', '/api/library/coverage').expect(200);
      return (res.body.items as { grade: { id: string }; subject: { id: string }; status: string; sections: number; coveredSections: number; publishedBooks: number; draftBooks: number }[]).find(
        (row) => row.grade.id === ids['grade'] && row.subject.id === ids[subjectKey],
      );
    };
    expect(await rowOf('quran')).toMatchObject({ sections: 2, coveredSections: 0, publishedBooks: 0, draftBooks: 1, status: 'missing' });

    const published = await call('office', 'post', book(ids['imported']!, '/status'), { action: 'publish' }).expect(200);
    expect((published.body as BookBody).publishedAt).not.toBeNull();
    expect((await call('office', 'post', book(ids['imported']!, '/status'), { action: 'restore' }).expect(409)).body).toMatchObject({
      code: 'invalid_transition',
      from: 'published',
      allowed: ['unpublish', 'archive'],
    });
    expect(await rowOf('quran')).toMatchObject({ sections: 2, coveredSections: 2, publishedBooks: 1, draftBooks: 0, status: 'covered' });
    expect(await rowOf('islamic')).toMatchObject({ sections: 1, coveredSections: 1, status: 'covered' });
    // The national book is a draft: the subject has no approved book yet.
    expect(await rowOf('national')).toMatchObject({ sections: 1, coveredSections: 0, draftBooks: 1, status: 'missing' });
    // A published book cannot lose the place it opens from.
    expect((await call('office', 'patch', book(ids['imported']!), { fileUrl: null, sourceUrl: null }).expect(409)).body).toMatchObject({ code: 'book_not_publishable' });
    expect(await events('office', 'library.books.status.changed')).toBe(1);
  });

  it('API-360/361: the teacher picks a published book of their own subject and grade for a lesson, with its unit and pages', async () => {
    const path = `/api/courses/${courses['quranA']}/curriculum`;
    const saved = await call('teacher', 'put', path, {
      sections: [],
      looseItems: [
        { title: { ar: 'سورة الفاتحة' }, isRequired: true, isPublished: true },
        { title: { ar: 'سورة الإخلاص' }, isRequired: true, isPublished: true },
      ],
    }).expect(200);
    const [fatiha, ikhlas] = saved.body.looseItems as { id: string; books: unknown[] }[];
    ids['fatiha'] = fatiha!.id;
    ids['ikhlas'] = ikhlas!.id;
    expect(fatiha!.books).toEqual([]);
    await call('teacher', 'put', `${path}/items/${fatiha!.id}/content`, { kind: 'text', content: { body: { ar: 'نص الدرس' } }, resources: [] }).expect(200);

    // The published book of the subject and grade — not the national draft, not another grade's.
    const available = await call('teacher', 'get', `${path}/books`).expect(200);
    expect(available.body.school).toEqual({ subjectId: ids['quran'], gradeId: ids['grade'], sectionId: ids['secA'] });
    expect((available.body.books as { id: string }[]).map((row) => row.id)).toEqual([ids['imported']]);
    await call('student', 'get', `${path}/books`).expect(403);
    await call('otherTeacher', 'get', `${path}/books`).expect(403);
    await call('office', 'get', `${path}/books`).expect(403);

    const items = (bookId: string, over: object = {}) => ({ books: [{ bookId, unit: 'الوحدة الأولى', pageFrom: 5, pageTo: 9, ...over }] });
    expect((await call('teacher', 'put', `${path}/items/${fatiha!.id}/books`, items(ids['manual']!)).expect(422)).body).toMatchObject({ code: 'book_not_available', bookIds: [ids['manual']] });
    expect((await call('teacher', 'put', `${path}/items/${fatiha!.id}/books`, items(ids['imported']!, { pageFrom: 9, pageTo: 5 })).expect(400)).body).toMatchObject({
      code: 'lesson_books_invalid',
    });
    const pageCount = CATALOG_BOOKS.find((entry) => entry.key === entryKey)!.pageCount;
    if (pageCount !== null) {
      expect((await call('teacher', 'put', `${path}/items/${fatiha!.id}/books`, items(ids['imported']!, { pageFrom: pageCount, pageTo: pageCount + 1 })).expect(422)).body).toMatchObject({
        code: 'pages_out_of_range',
      });
    }
    await call('teacher', 'put', `${path}/items/${NIL_ID}/books`, { books: [] }).expect(404);
    await call('otherTeacher', 'put', `${path}/items/${fatiha!.id}/books`, items(ids['imported']!)).expect(403);
    // TSK-090 (local): the reading instructions are at most 1,000 characters.
    expect((await call('teacher', 'put', `${path}/items/${fatiha!.id}/books`, items(ids['imported']!, { instructions: 'أ'.repeat(1001) })).expect(400)).body.message.join(' ')).toContain('instructions');

    const written = await call('teacher', 'put', `${path}/items/${fatiha!.id}/books`, {
      books: [
        { bookId: ids['imported'], unit: 'الوحدة الأولى', pageFrom: 5, pageTo: 9, instructions: '  اقرأ الآيات من 1 إلى 7 ورتّلها مع المعلم  ' },
        { bookId: ids['imported'], unit: 'للمعلم', pageFrom: 1, visibleToLearners: false, instructions: '   ' },
      ],
    }).expect(200);
    expect(written.body).toMatchObject({
      itemId: fatiha!.id,
      books: [
        { bookId: ids['imported'], unit: 'الوحدة الأولى', pageFrom: 5, pageTo: 9, visibleToLearners: true, status: 'published', instructions: 'اقرأ الآيات من 1 إلى 7 ورتّلها مع المعلم' },
        { visibleToLearners: false, instructions: null },
      ],
    });
    // The same list again writes nothing — the instructions trimmed, a blank one is none.
    await call('teacher', 'put', `${path}/items/${fatiha!.id}/books`, {
      books: [
        { bookId: ids['imported'], unit: 'الوحدة الأولى', pageFrom: 5, pageTo: 9, instructions: 'اقرأ الآيات من 1 إلى 7 ورتّلها مع المعلم' },
        { bookId: ids['imported'], unit: 'للمعلم', pageFrom: 1, visibleToLearners: false, instructions: null },
      ],
    }).expect(200);
    expect(await events('teacher', 'courses.curriculum.books.changed')).toBe(1);

    // The curriculum shows them to its authors; the lesson's own content is untouched.
    const curriculum = await call('teacher', 'get', path).expect(200);
    const item = (curriculum.body.looseItems as { id: string; kind: string; content: unknown; books: { bookId: string }[] }[]).find((row) => row.id === fatiha!.id)!;
    expect(item.kind).toBe('text');
    expect(item.content).toEqual({ body: { ar: 'نص الدرس' } });
    expect(item.books).toHaveLength(2);
    expect((item.books as unknown as { instructions: string | null }[]).map((row) => row.instructions)).toEqual(['اقرأ الآيات من 1 إلى 7 ورتّلها مع المعلم', null]);
    // The other section's copy of the subject has its own lessons and no book.
    expect((await call('admin', 'get', `/api/courses/${courses['quranB']}/curriculum`).expect(200)).body.looseItems).toEqual([]);
    // Another grade's subject is not offered this grade's book.
    const otherAvailable = await call('teacher', 'get', `/api/courses/${courses['quranOther']}/curriculum/books`).expect(200);
    expect(otherAvailable.body.books).toEqual([]);
  });

  it('API-231: the student sees the published books shown to learners, never a teacher-only reference', async () => {
    const lesson = await call('student', 'get', `/api/me/learning/items/${ids['fatiha']}`).expect(200);
    expect(lesson.body.books).toHaveLength(1);
    expect(lesson.body.books[0]).toMatchObject({ unit: 'الوحدة الأولى', pageFrom: 5, pageTo: 9, instructions: 'اقرأ الآيات من 1 إلى 7 ورتّلها مع المعلم', url: CATALOG_BOOKS.find((entry) => entry.key === entryKey)!.fileUrl });
    expect(Object.keys(lesson.body.books[0]).sort()).toEqual(['edition', 'instructions', 'pageFrom', 'pageTo', 'part', 'title', 'unit', 'url']);
    expect((await call('student', 'get', `/api/me/learning/items/${ids['ikhlas']}`).expect(200)).body.books).toEqual([]);
  });

  it('API-354/355: an archived book leaves the learners but stays on the lesson; a book in use is never deleted', async () => {
    expect((await call('office', 'delete', book(ids['imported']!)).expect(409)).body).toMatchObject({ code: 'book_in_use', lessonCount: 2 });
    await call('office', 'post', book(ids['imported']!, '/status'), { action: 'archive' }).expect(200);
    expect((await call('student', 'get', `/api/me/learning/items/${ids['fatiha']}`).expect(200)).body.books).toEqual([]);
    const path = `/api/courses/${courses['quranA']}/curriculum`;
    const item = ((await call('teacher', 'get', path).expect(200)).body.looseItems as { id: string; books: { status: string }[] }[]).find((row) => row.id === ids['fatiha'])!;
    expect(item.books.map((row) => row.status)).toEqual(['archived', 'archived']);
    // Saving the lesson again with the book it already had is accepted; a new one must be available.
    await call('teacher', 'put', `${path}/items/${ids['fatiha']}/books`, { books: [{ bookId: ids['imported'], unit: 'الوحدة الأولى', pageFrom: 5, pageTo: 9 }] }).expect(200);
    expect((await call('teacher', 'put', `${path}/items/${ids['ikhlas']}/books`, { books: [{ bookId: ids['imported'] }] }).expect(422)).body).toMatchObject({ code: 'book_not_available' });
    expect((await call('teacher', 'get', `${path}/books`).expect(200)).body.books).toEqual([]);

    await call('office', 'post', book(ids['imported']!, '/status'), { action: 'restore' }).expect(200);
    // A book no lesson uses is deleted with its links.
    await call('office', 'delete', book(ids['manual']!)).expect(204);
    await call('office', 'get', book(ids['manual']!)).expect(404);
    expect(await events('office', 'library.books.deleted')).toBe(1);
  });

  it('records ids, counts and states only — never a title, a link or a note', async () => {
    const rows = await prisma.auditLog.findMany({ where: { actorUserId: { in: userIds }, action: { startsWith: 'library.' } }, select: { metadata: true } });
    const lessons = await prisma.auditLog.findMany({ where: { actorUserId: { in: userIds }, action: 'courses.curriculum.books.changed' }, select: { metadata: true } });
    expect(rows.length).toBeGreaterThan(0);
    for (const row of [...rows, ...lessons]) {
      const text = JSON.stringify(row.metadata);
      expect(text).not.toContain('https://');
      expect(text).not.toContain(PREFIX);
      expect(text).not.toContain('الوحدة');
      expect(text).not.toContain('اقرأ');
    }
  });
});
