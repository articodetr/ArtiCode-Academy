// TEST-361 — the MOD-21 migration (20261130054504_mod21_school_structure) on the database itself: the CHECKs, the
// uniques and the composite foreign key hold even against a writer that skips the service rules. Every write runs
// inside a transaction that is rolled back. Skipped when no database is reachable.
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

describe.skipIf(!available)('MOD-21 schema — constraints of the school tables (e2e, TEST-361)', () => {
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
    const grade = await one(`INSERT INTO school_grades (name, sort_order) VALUES ('{"ar":"تجربة TEST-361"}', 30000) RETURNING id`);
    const sectionA = await one(`INSERT INTO school_sections (grade_id, name) VALUES ($1, '{"ar":"أ"}') RETURNING id`, [grade]);
    const sectionB = await one(`INSERT INTO school_sections (grade_id, name) VALUES ($1, '{"ar":"ب"}') RETURNING id`, [grade]);
    const student = await one(`INSERT INTO users (email, full_name, status) VALUES ('t361-student@example.test', 'TEST-361 student', 'active') RETURNING id`);
    const subject = await one(`INSERT INTO subjects (code, name, sort_order) VALUES ('T361-SUB', '{"ar":"مادة"}', 30000) RETURNING id`);
    const course = await one(`INSERT INTO courses (code, name, status) VALUES ('T361-CRS', '{"ar":"دورة"}', 'published') RETURNING id`);
    const otherCourse = await one(`INSERT INTO courses (code, name, status) VALUES ('T361-CRS2', '{"ar":"دورة"}', 'published') RETURNING id`);
    const klass = await one(`INSERT INTO classes (course_id, code, name, capacity, status) VALUES ($1, 'T361-CLS', '{"ar":"فصل"}', 10, 'running') RETURNING id`, [course]);
    const otherClass = await one(`INSERT INTO classes (course_id, code, name, capacity) VALUES ($1, 'T361-CLS2', '{"ar":"فصل"}', 10) RETURNING id`, [otherCourse]);
    return { grade, sectionA, sectionB, student, subject, course, otherCourse, klass, otherClass };
  }

  const LINK = `INSERT INTO section_subjects (section_id, subject_id, course_id, class_id) VALUES ($1, $2, $3, $4)`;
  const JOIN = `INSERT INTO section_students (section_id, student_user_id) VALUES ($1, $2)`;

  it('accepts a coherent structure, active by default', async () => {
    const state = await sqlState(async (client) => {
      const f = await fixtures(client);
      await client.query(JOIN, [f.sectionA, f.student]);
      await client.query(LINK, [f.sectionA, f.subject, f.course, f.klass]);
      await client.query(LINK, [f.sectionB, f.subject, f.otherCourse, f.otherClass]);
      const active = await client.query(
        `SELECT g.is_active AND s.is_active AND l.is_active AS ok FROM section_subjects l JOIN school_sections s ON s.id = l.section_id JOIN school_grades g ON g.id = s.grade_id WHERE l.course_id = $1`,
        [f.course],
      );
      expect(active.rows).toEqual([{ ok: true }]);
    });
    expect(state).toBeNull();
  });

  it('keeps one open membership per student, and a history of the ended ones', async () => {
    expect(
      await sqlState(async (client) => {
        const f = await fixtures(client);
        await client.query(JOIN, [f.sectionA, f.student]);
        await client.query(JOIN, [f.sectionB, f.student]);
      }),
    ).toBe('23505');
    expect(
      await sqlState(async (client) => {
        const f = await fixtures(client);
        const ended = `INSERT INTO section_students (section_id, student_user_id, left_at, end_reason, transferred_to_id) VALUES ($1, $2, now(), 'transferred', $3)`;
        await client.query(ended, [f.sectionA, f.student, f.sectionB]);
        await client.query(ended, [f.sectionB, f.student, f.sectionA]);
        await client.query(JOIN, [f.sectionA, f.student]);
      }),
    ).toBeNull();
  });

  it('refuses an incoherent end of a membership', async () => {
    for (const [columns, values] of [
      // ended without a reason / a reason without an end
      ['left_at', 'now()'],
      ['end_reason', `'removed'`],
      // a target for a removal, a transfer without a target, and a transfer into the section it left
      ['left_at, end_reason, transferred_to_id', `now(), 'removed', $3`],
      ['left_at, end_reason', `now(), 'transferred'`],
      ['left_at, end_reason, transferred_to_id', `now(), 'transferred', $1`],
      // ended by somebody, and still open
      ['ended_by', '$2'],
    ] as const) {
      const sql = `INSERT INTO section_students (section_id, student_user_id, ${columns}) VALUES ($1, $2, ${values})`;
      const state = await sqlState(async (client) => {
        const f = await fixtures(client);
        await client.query(sql, sql.includes('$3') ? [f.sectionA, f.student, f.sectionB] : [f.sectionA, f.student]);
      });
      expect(state, sql).toBe('23514');
    }
  });

  it('gives a section each subject once, and only the class of that very course', async () => {
    expect(
      await sqlState(async (client) => {
        const f = await fixtures(client);
        await client.query(LINK, [f.sectionA, f.subject, f.course, f.klass]);
        await client.query(LINK, [f.sectionA, f.subject, f.otherCourse, f.otherClass]);
      }),
    ).toBe('23505');
    // A course or a class teaches one subject of one section.
    expect(
      await sqlState(async (client) => {
        const f = await fixtures(client);
        await client.query(LINK, [f.sectionA, f.subject, f.course, f.klass]);
        await client.query(LINK, [f.sectionB, f.subject, f.course, f.klass]);
      }),
    ).toBe('23505');
    // The class of another course (composite foreign key).
    expect(
      await sqlState(async (client) => {
        const f = await fixtures(client);
        await client.query(LINK, [f.sectionA, f.subject, f.otherCourse, f.klass]);
      }),
    ).toBe('23503');
  });

  it('keeps the names unique and not blank, and the texts localized', async () => {
    expect(
      await sqlState(async (client) => {
        const f = await fixtures(client);
        await client.query(`INSERT INTO school_sections (grade_id, name) VALUES ($1, '{"ar":" أ "}')`, [f.grade]);
      }),
    ).toBe('23505');
    expect(
      await sqlState(async (client) => {
        await fixtures(client);
        await client.query(`INSERT INTO school_grades (name, sort_order) VALUES ('{"ar":"تجربة TEST-361 "}', 30001)`);
      }),
    ).toBe('23505');
    for (const sql of [
      `INSERT INTO school_grades (name, sort_order) VALUES ('{"ar":"  "}', 30001)`,
      `INSERT INTO school_grades (name, sort_order) VALUES ('{"en":"x"}', 30001)`,
      `INSERT INTO school_grades (name, sort_order) VALUES ('"x"', 30001)`,
      `INSERT INTO school_grades (name, sort_order) VALUES ('{"ar":"x"}', -1)`,
      `INSERT INTO school_grades (name, description, sort_order) VALUES ('{"ar":"x"}', '{"en":"x"}', 30001)`,
      `INSERT INTO subjects (code, name, description, sort_order) VALUES ('T361-S2', '{"ar":"x"}', '"x"', 30001)`,
    ]) {
      expect(await sqlState((client) => client.query(sql)), sql).toBe('23514');
    }
  });

  it('checks the grade order at the commit, so a swap passes and a clash does not', async () => {
    const insert = (name: string, order: number) => `INSERT INTO school_grades (name, sort_order) VALUES ('{"ar":"T361 ${name}"}', ${order}) RETURNING id`;
    expect(
      await sqlState(async (client) => {
        const a = (await client.query<{ id: string }>(insert('a', 30010))).rows[0]!.id;
        const b = (await client.query<{ id: string }>(insert('b', 30011))).rows[0]!.id;
        await client.query(`UPDATE school_grades SET sort_order = 30011 WHERE id = $1`, [a]);
        await client.query(`UPDATE school_grades SET sort_order = 30010 WHERE id = $1`, [b]);
      }),
    ).toBeNull();
    expect(
      await sqlState(async (client) => {
        await client.query(insert('a', 30010));
        await client.query(insert('b', 30010));
      }),
    ).toBe('23505');
  });

  it('never deletes what is in use (Restrict)', async () => {
    const restricted = (body: (client: pg.PoolClient, f: Awaited<ReturnType<typeof fixtures>>) => Promise<unknown>) =>
      sqlState(async (client) => {
        const f = await fixtures(client);
        await client.query(JOIN, [f.sectionA, f.student]);
        await client.query(LINK, [f.sectionB, f.subject, f.course, f.klass]);
        await body(client, f);
      });
    for (const [table, key] of [
      ['school_grades', 'grade'],
      ['school_sections', 'sectionA'],
      ['school_sections', 'sectionB'],
      ['subjects', 'subject'],
      ['classes', 'klass'],
      ['users', 'student'],
    ] as const) {
      const state = await restricted((client, f) => client.query(`DELETE FROM ${table} WHERE id = $1`, [f[key]]));
      expect(['23001', '23503'], `${table}.${key}: ${state}`).toContain(state);
    }
  });
});
