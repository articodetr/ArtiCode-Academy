// TEST-398 — the TSK-097 migration (20261208171741_tsk097_school_years) on the database itself: the CHECKs and the
// uniques of the school year hold even against a writer that skips the service rules. Every write runs inside a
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

const CHECK_VIOLATION = '23514';
const UNIQUE_VIOLATION = '23505';
const RESTRICT_VIOLATION = '23001';

describe.skipIf(!available)('TSK-097 schema — the school year tables (e2e, TEST-398)', () => {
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
    const grade = await one(`INSERT INTO school_grades (name, sort_order) VALUES ('{"ar":"تجربة TEST-398"}', 30100) RETURNING id`);
    const next = await one(`INSERT INTO school_grades (name, sort_order) VALUES ('{"ar":"تجربة TEST-398 ب"}', 30101) RETURNING id`);
    const section = await one(`INSERT INTO school_sections (grade_id, name) VALUES ($1, '{"ar":"أ"}') RETURNING id`, [grade]);
    const nextSection = await one(`INSERT INTO school_sections (grade_id, name) VALUES ($1, '{"ar":"أ"}') RETURNING id`, [next]);
    const student = await one(`INSERT INTO users (email, full_name, status) VALUES ('t398-student@example.test', 'TEST-398 student', 'active') RETURNING id`);
    const subject = await one(`INSERT INTO subjects (code, name, sort_order) VALUES ('T398-SUB', '{"ar":"مادة"}', 30100) RETURNING id`);
    const course = await one(`INSERT INTO courses (code, name, status) VALUES ('T398-CRS', '{"ar":"دورة"}', 'published') RETURNING id`);
    const klass = await one(`INSERT INTO classes (course_id, code, name, capacity, status) VALUES ($1, 'T398-CLS', '{"ar":"فصل"}', 10, 'completed') RETURNING id`, [course]);
    const fresh = await one(`INSERT INTO classes (course_id, code, name, capacity, status) VALUES ($1, 'T398-CLS2', '{"ar":"فصل"}', 10, 'running') RETURNING id`, [course]);
    const link = await one(`INSERT INTO section_subjects (section_id, subject_id, course_id, class_id) VALUES ($1, $2, $3, $4) RETURNING id`, [section, subject, course, fresh]);
    const closing = await one(`INSERT INTO school_year_closings (section_id, grade_id, name) VALUES ($1, $2, '2026/2027') RETURNING id`, [section, grade]);
    return { grade, next, section, nextSection, student, subject, course, klass, fresh, link, closing };
  }

  it('accepts a closed year: a promoted record, the old class kept, a waiting membership in the next grade', async () => {
    const state = await sqlState(async (client) => {
      const f = await fixtures(client);
      await client.query(`INSERT INTO school_year_classes (closing_id, section_subject_id, class_id) VALUES ($1, $2, $3)`, [f.closing, f.link, f.klass]);
      await client.query(
        `INSERT INTO school_year_records (closing_id, student_user_id, result, average, subjects, to_section_id) VALUES ($1, $2, 'promoted', 88.5, '[]', $3)`,
        [f.closing, f.student, f.nextSection],
      );
      await client.query(
        `INSERT INTO section_students (section_id, student_user_id, left_at, end_reason, transferred_to_id) VALUES ($1, $2, now(), 'promoted', $3)`,
        [f.section, f.student, f.nextSection],
      );
      await client.query(`INSERT INTO section_students (section_id, student_user_id, status) VALUES ($1, $2, 'waiting')`, [f.nextSection, f.student]);
      const status = await client.query<{ status: string }>(`SELECT status FROM section_students WHERE section_id = $1`, [f.nextSection]);
      expect(status.rows[0]!.status).toBe('waiting');
    });
    expect(state).toBeNull();
  });

  it('refuses a promotion without its target, a waiting membership that ended, and a promoted record without a section', async () => {
    expect(
      await sqlState(async (client) => {
        const f = await fixtures(client);
        await client.query(`INSERT INTO section_students (section_id, student_user_id, left_at, end_reason) VALUES ($1, $2, now(), 'promoted')`, [f.section, f.student]);
      }),
    ).toBe(CHECK_VIOLATION);
    expect(
      await sqlState(async (client) => {
        const f = await fixtures(client);
        await client.query(`INSERT INTO section_students (section_id, student_user_id, status, left_at, end_reason) VALUES ($1, $2, 'waiting', now(), 'removed')`, [f.section, f.student]);
      }),
    ).toBe(CHECK_VIOLATION);
    expect(
      await sqlState(async (client) => {
        const f = await fixtures(client);
        await client.query(`INSERT INTO school_year_records (closing_id, student_user_id, result, subjects) VALUES ($1, $2, 'promoted', '[]')`, [f.closing, f.student]);
      }),
    ).toBe(CHECK_VIOLATION);
    expect(
      await sqlState(async (client) => {
        const f = await fixtures(client);
        await client.query(`INSERT INTO school_year_records (closing_id, student_user_id, result, subjects, to_section_id) VALUES ($1, $2, 'repeated', '[]', $3)`, [f.closing, f.student, f.nextSection]);
      }),
    ).toBe(CHECK_VIOLATION);
  });

  it('refuses an untrimmed or empty year name, an average out of range and a subjects value that is not an array', async () => {
    for (const name of [' 2026', '']) {
      expect(
        await sqlState(async (client) => {
          const f = await fixtures(client);
          await client.query(`INSERT INTO school_year_closings (section_id, grade_id, name) VALUES ($1, $2, $3)`, [f.section, f.grade, name]);
        }),
      ).toBe(CHECK_VIOLATION);
    }
    expect(
      await sqlState(async (client) => {
        const f = await fixtures(client);
        await client.query(`INSERT INTO school_year_records (closing_id, student_user_id, result, average, subjects) VALUES ($1, $2, 'repeated', 101, '[]')`, [f.closing, f.student]);
      }),
    ).toBe(CHECK_VIOLATION);
    expect(
      await sqlState(async (client) => {
        const f = await fixtures(client);
        await client.query(`INSERT INTO school_year_records (closing_id, student_user_id, result, subjects) VALUES ($1, $2, 'repeated', '{}')`, [f.closing, f.student]);
      }),
    ).toBe(CHECK_VIOLATION);
  });

  it('keeps one closing per (section, name), one record per (closing, student) and one closed year per class', async () => {
    expect(
      await sqlState(async (client) => {
        const f = await fixtures(client);
        await client.query(`INSERT INTO school_year_closings (section_id, grade_id, name) VALUES ($1, $2, '2026/2027')`, [f.section, f.grade]);
      }),
    ).toBe(UNIQUE_VIOLATION);
    expect(
      await sqlState(async (client) => {
        const f = await fixtures(client);
        const insert = `INSERT INTO school_year_records (closing_id, student_user_id, result, subjects) VALUES ($1, $2, 'repeated', '[]')`;
        await client.query(insert, [f.closing, f.student]);
        await client.query(insert, [f.closing, f.student]);
      }),
    ).toBe(UNIQUE_VIOLATION);
    expect(
      await sqlState(async (client) => {
        const f = await fixtures(client);
        const other = (await client.query<{ id: string }>(`INSERT INTO school_year_closings (section_id, grade_id, name) VALUES ($1, $2, '2027/2028') RETURNING id`, [f.section, f.grade])).rows[0]!.id;
        await client.query(`INSERT INTO school_year_classes (closing_id, section_subject_id, class_id) VALUES ($1, $2, $3)`, [f.closing, f.link, f.klass]);
        await client.query(`INSERT INTO school_year_classes (closing_id, section_subject_id, class_id) VALUES ($1, $2, $3)`, [other, f.link, f.klass]);
      }),
    ).toBe(UNIQUE_VIOLATION);
  });

  it('never loses a closed year: its class, its section and a grade fee plan in use are not deleted', async () => {
    expect(
      await sqlState(async (client) => {
        const f = await fixtures(client);
        await client.query(`INSERT INTO school_year_classes (closing_id, section_subject_id, class_id) VALUES ($1, $2, $3)`, [f.closing, f.link, f.klass]);
        await client.query(`DELETE FROM classes WHERE id = $1`, [f.klass]);
      }),
    ).toBe(RESTRICT_VIOLATION);
    expect(
      await sqlState(async (client) => {
        const f = await fixtures(client);
        await client.query(`DELETE FROM section_subjects WHERE id = $1`, [f.link]);
        await client.query(`DELETE FROM school_sections WHERE id = $1`, [f.section]);
      }),
    ).toBe(RESTRICT_VIOLATION);
    expect(
      await sqlState(async (client) => {
        const f = await fixtures(client);
        const plan = (
          await client.query<{ id: string }>(
            `INSERT INTO fee_plans (name, lines, installments) VALUES ('{"ar":"رسوم"}', '[{"description":{"ar":"رسوم"},"amount":100}]', '[{"percent":100,"dueOffsetDays":0}]') RETURNING id`,
          )
        ).rows[0]!.id;
        await client.query(`UPDATE school_grades SET fee_plan_id = $1 WHERE id = $2`, [plan, f.next]);
        await client.query(`DELETE FROM fee_plans WHERE id = $1`, [plan]);
      }),
    ).toBe(RESTRICT_VIOLATION);
  });
});
