// TEST-380 (e2e part) — the MOD-22 migration (20261203122758_mod22_library) on the database itself: the CHECKs, the
// uniques and the foreign keys hold even against a writer that skips the service rules. Every write runs inside a
// transaction that is rolled back. Skipped when no database is reachable.
import { PrismaPg } from '@prisma/adapter-pg';
import { config as loadDotenv } from 'dotenv';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { postgresUrlFromEnv } from '../src/config/database-url.js';
import { ENV_FILE_PATHS } from '../src/config/env-files.js';
import { PrismaClient } from '../src/generated/prisma/client.js';

loadDotenv({ path: [...ENV_FILE_PATHS], quiet: true });

const DATABASE_URL = process.env['DATABASE_URL'] || postgresUrlFromEnv(process.env, 'app');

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

describe.skipIf(!available)('MOD-22 schema — constraints of the library tables (e2e, TEST-380)', () => {
  let pool: pg.Pool;

  beforeAll(() => {
    pool = new pg.Pool({ connectionString: DATABASE_URL!, max: 2 });
  });

  afterAll(async () => {
    await pool?.end();
  });

  /** Runs `body` in a transaction that is always rolled back; returns the SQLSTATE of the first failure, or null. */
  async function sqlState(body: (client: pg.PoolClient) => Promise<unknown>): Promise<string | null> {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await body(client);
      await client.query('SET CONSTRAINTS ALL IMMEDIATE');
      return null;
    } catch (error) {
      return (error as { code?: string }).code ?? String(error);
    } finally {
      await client.query('ROLLBACK');
      client.release();
    }
  }

  async function fixtures(client: pg.PoolClient) {
    const one = async (sql: string, params: unknown[] = []) => (await client.query<{ id: string }>(sql, params)).rows[0]!.id;
    const grade = await one(`INSERT INTO school_grades (name, sort_order) VALUES ('{"ar":"تجربة TEST-380"}', 30380) RETURNING id`);
    const otherGrade = await one(`INSERT INTO school_grades (name, sort_order) VALUES ('{"ar":"تجربة TEST-380 ب"}', 30381) RETURNING id`);
    const section = await one(`INSERT INTO school_sections (grade_id, name) VALUES ($1, '{"ar":"أ"}') RETURNING id`, [grade]);
    const subject = await one(`INSERT INTO subjects (code, name, sort_order) VALUES ('T380-SUB', '{"ar":"مادة"}', 30380) RETURNING id`);
    const course = await one(`INSERT INTO courses (code, name, status) VALUES ('T380-CRS', '{"ar":"دورة"}', 'published') RETURNING id`);
    const item = await one(`INSERT INTO course_syllabus_items (course_id, sort_order, title) VALUES ($1, 0, '{"ar":"درس"}') RETURNING id`, [course]);
    const book = await one(`INSERT INTO library_books (title, file_url) VALUES ('{"ar":"كتاب"}', 'https://files.example.test/book.pdf') RETURNING id`);
    return { grade, otherGrade, section, subject, course, item, book };
  }

  const LINK = `INSERT INTO library_book_links (book_id, subject_id, grade_id, section_id) VALUES ($1, $2, $3, $4)`;
  const REF = `INSERT INTO learning_item_books (syllabus_item_id, book_id, page_from, page_to, unit, sort_order) VALUES ($1, $2, $3, $4, $5, $6)`;

  it('accepts a coherent book, a draft by default, linked to a whole grade and to one of its sections', async () => {
    const state = await sqlState(async (client) => {
      const f = await fixtures(client);
      const status = (await client.query<{ status: string; published_at: Date | null }>(`SELECT status, published_at FROM library_books WHERE id = $1`, [f.book])).rows[0]!;
      expect(status).toEqual({ status: 'draft', published_at: null });
      await client.query(LINK, [f.book, f.subject, f.grade, null]);
      await client.query(LINK, [f.book, f.subject, f.grade, f.section]);
      await client.query(REF, [f.item, f.book, 3, 7, 'الوحدة الأولى', 0]);
      await client.query(`UPDATE library_books SET status = 'published', published_at = now(), import_key = 'test-380-' || replace(gen_random_uuid()::text, '-', '') WHERE id = $1`, [f.book]);
    });
    expect(state).toBeNull();
  });

  it('links a book once to a subject of a grade (every section counts as one target) and once to each section', async () => {
    const twice = (section: 'none' | 'one') =>
      sqlState(async (client) => {
        const f = await fixtures(client);
        const sectionId = section === 'none' ? null : f.section;
        await client.query(LINK, [f.book, f.subject, f.grade, sectionId]);
        await client.query(LINK, [f.book, f.subject, f.grade, sectionId]);
      });
    expect(await twice('none')).toBe('23505');
    expect(await twice('one')).toBe('23505');
  });

  it('keeps a link’s section inside the link’s grade (composite foreign key)', async () => {
    const state = await sqlState(async (client) => {
      const f = await fixtures(client);
      await client.query(LINK, [f.book, f.subject, f.otherGrade, f.section]);
    });
    expect(state).toBe('23503');
  });

  it('refuses a book that breaks a CHECK', async () => {
    const bad = (set: string) =>
      sqlState(async (client) => {
        const f = await fixtures(client);
        await client.query(`UPDATE library_books SET ${set} WHERE id = $1`, [f.book]);
      });
    for (const set of [
      `title = '{"en":"Book"}'`,
      `title = '{"ar":"  "}'`,
      `part = 0`,
      `part = 21`,
      `page_count = 0`,
      `file_url = 'http://files.example.test/book.pdf'`,
      `source_url = 'https://files.example.test/a b'`,
      `edition = ' الأولى'`,
      `curriculum = ''`,
      `notes = ''`,
      `import_key = 'Meoh-1'`,
      // published_at exactly while published, and a published book can be opened.
      `published_at = now()`,
      `status = 'published'`,
      `status = 'published', published_at = now(), file_url = NULL`,
    ]) {
      expect(await bad(set), set).toBe('23514');
    }
  });

  it('refuses a lesson’s book that breaks a CHECK, and keeps one position per lesson', async () => {
    const bad = (pageFrom: number | null, pageTo: number | null, unit: string | null, sortOrder: number) =>
      sqlState(async (client) => {
        const f = await fixtures(client);
        await client.query(REF, [f.item, f.book, pageFrom, pageTo, unit, sortOrder]);
      });
    expect(await bad(null, 4, null, 0)).toBe('23514');
    expect(await bad(5, 4, null, 0)).toBe('23514');
    expect(await bad(0, null, null, 0)).toBe('23514');
    expect(await bad(1, 5001, null, 0)).toBe('23514');
    expect(await bad(null, null, ' الوحدة', 0)).toBe('23514');
    expect(await bad(null, null, null, 100)).toBe('23514');
    const clash = await sqlState(async (client) => {
      const f = await fixtures(client);
      await client.query(REF, [f.item, f.book, null, null, null, 0]);
      await client.query(REF, [f.item, f.book, 4, 4, null, 0]);
    });
    expect(clash).toBe('23505');
  });

  it('never deletes a book a lesson uses (Restrict); deleting a lesson, a grade, a section or a subject takes its rows with it', async () => {
    const usedBook = await sqlState(async (client) => {
      const f = await fixtures(client);
      await client.query(REF, [f.item, f.book, null, null, null, 0]);
      await client.query(`DELETE FROM library_books WHERE id = $1`, [f.book]);
    });
    expect(['23001', '23503']).toContain(usedBook);

    const cascades = await sqlState(async (client) => {
      const f = await fixtures(client);
      await client.query(REF, [f.item, f.book, null, null, null, 0]);
      await client.query(LINK, [f.book, f.subject, f.grade, null]);
      await client.query(LINK, [f.book, f.subject, f.grade, f.section]);
      await client.query(`DELETE FROM course_syllabus_items WHERE id = $1`, [f.item]);
      expect((await client.query(`SELECT 1 FROM learning_item_books WHERE book_id = $1`, [f.book])).rowCount).toBe(0);
      await client.query(`DELETE FROM school_sections WHERE id = $1`, [f.section]);
      expect((await client.query(`SELECT 1 FROM library_book_links WHERE book_id = $1`, [f.book])).rowCount).toBe(1);
      await client.query(`DELETE FROM subjects WHERE id = $1`, [f.subject]);
      expect((await client.query(`SELECT 1 FROM library_book_links WHERE book_id = $1`, [f.book])).rowCount).toBe(0);
      // The book itself stays: links and lessons never delete it.
      expect((await client.query(`SELECT 1 FROM library_books WHERE id = $1`, [f.book])).rowCount).toBe(1);
    });
    expect(cascades).toBeNull();
  });
});
