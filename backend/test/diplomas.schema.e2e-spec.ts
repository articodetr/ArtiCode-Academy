// TEST-402 — the TSK-098 migration (20261208182856_tsk098_diplomas) on the database itself: the keys, CHECKs and
// uniques of diplomas, their batches and enrollments, and the diploma certificate, hold even against a writer that
// skips the service rules. Every write runs inside a transaction that is rolled back. Skipped when no database is
// reachable.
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
const FOREIGN_KEY_VIOLATION = '23503';
const RESTRICT_VIOLATION = '23001';

describe.skipIf(!available)('TSK-098 schema — the diploma tables (e2e, TEST-402)', () => {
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
    const student = await one(`INSERT INTO users (email, full_name, status) VALUES ('t402-student@example.test', 'TEST-402 student', 'active') RETURNING id`);
    const course1 = await one(`INSERT INTO courses (code, name, status) VALUES ('T402-C1', '{"ar":"دورة 1"}', 'published') RETURNING id`);
    const course2 = await one(`INSERT INTO courses (code, name, status) VALUES ('T402-C2', '{"ar":"دورة 2"}', 'published') RETURNING id`);
    const other = await one(`INSERT INTO courses (code, name, status) VALUES ('T402-C3', '{"ar":"دورة خارج الدبلوم"}', 'published') RETURNING id`);
    const diploma = await one(`INSERT INTO diplomas (code, name, sequential) VALUES ('T402-DIP', '{"ar":"دبلوم تجريبي"}', true) RETURNING id`);
    await client.query(`INSERT INTO diploma_courses (diploma_id, course_id, position) VALUES ($1, $2, 1), ($1, $3, 2)`, [diploma, course1, course2]);
    const batch = await one(`INSERT INTO diploma_batches (diploma_id, code, name, starts_on, capacity) VALUES ($1, 'T402-B1', 'دفعة يناير', '2027-01-10', 20) RETURNING id`, [diploma]);
    const class1 = await one(`INSERT INTO classes (course_id, code, name, capacity, status) VALUES ($1, 'T402-K1', '{"ar":"فصل 1"}', 20, 'open') RETURNING id`, [course1]);
    const class2 = await one(`INSERT INTO classes (course_id, code, name, capacity, status) VALUES ($1, 'T402-K2', '{"ar":"فصل 2"}', 20, 'open') RETURNING id`, [course2]);
    const otherClass = await one(`INSERT INTO classes (course_id, code, name, capacity, status) VALUES ($1, 'T402-K3', '{"ar":"فصل 3"}', 20, 'open') RETURNING id`, [other]);
    return { student, course1, course2, other, diploma, batch, class1, class2, otherClass };
  }

  const enroll = (client: pg.PoolClient, f: { batch: string; diploma: string; student: string }, extra = '', values: unknown[] = []) =>
    client.query<{ id: string }>(
      // `extra` names `status` first when it is given; without it the row is a plain pending request.
      `INSERT INTO diploma_enrollments (batch_id, diploma_id, student_user_id, ${extra || 'status'}) VALUES ($1, $2, $3, ${values.map((_, i) => `$${i + 4}`).join(', ') || "'pending'"}) RETURNING id`,
      [f.batch, f.diploma, f.student, ...values],
    );

  it('accepts a diploma, its batch classes, an active enrollment and its diploma certificate', async () => {
    const state = await sqlState(async (client) => {
      const f = await fixtures(client);
      await client.query(`INSERT INTO diploma_batch_classes (batch_id, diploma_id, course_id, class_id) VALUES ($1, $2, $3, $4), ($1, $2, $5, $6)`, [
        f.batch, f.diploma, f.course1, f.class1, f.course2, f.class2,
      ]);
      const row = await enroll(client, f, 'status, activated_at, completed_at', ['completed', '2027-01-10T08:00:00Z', '2027-06-01T08:00:00Z']);
      await client.query(
        `INSERT INTO certificates (serial, verification_code, diploma_enrollment_id, student_user_id, percent, band_label, snapshot)
         VALUES ('T402-2027-00001', 'ABCDEFGHJKLMNPQR', $1, $2, 84.5, '{"ar":"جيد جداً"}', '{"diploma":{"code":"T402-DIP"}}')`,
        [row.rows[0]!.id, f.student],
      );
    });
    expect(state).toBeNull();
  });

  it('swaps two course places inside one transaction (deferred unique) and refuses a shared place at commit', async () => {
    expect(
      await sqlState(async (client) => {
        const f = await fixtures(client);
        await client.query(`UPDATE diploma_courses SET position = 2 WHERE diploma_id = $1 AND course_id = $2`, [f.diploma, f.course1]);
        await client.query(`UPDATE diploma_courses SET position = 1 WHERE diploma_id = $1 AND course_id = $2`, [f.diploma, f.course2]);
      }),
    ).toBeNull();
    expect(
      await sqlState(async (client) => {
        const f = await fixtures(client);
        await client.query(`UPDATE diploma_courses SET position = 1 WHERE diploma_id = $1 AND course_id = $2`, [f.diploma, f.course2]);
      }),
    ).toBe(UNIQUE_VIOLATION);
    expect(
      await sqlState(async (client) => {
        const f = await fixtures(client);
        await client.query(`UPDATE diploma_courses SET position = 0 WHERE diploma_id = $1 AND course_id = $2`, [f.diploma, f.course1]);
      }),
    ).toBe(CHECK_VIOLATION);
  });

  it('refuses a diploma without an Arabic name, an untrimmed code and a batch with no seats', async () => {
    expect(await sqlState((client) => client.query(`INSERT INTO diplomas (code, name) VALUES ('T402-X', '{"en":"Data"}')`))).toBe(CHECK_VIOLATION);
    expect(await sqlState((client) => client.query(`INSERT INTO diplomas (code, name) VALUES (' T402-X', '{"ar":"د"}')`))).toBe(CHECK_VIOLATION);
    expect(
      await sqlState(async (client) => {
        const f = await fixtures(client);
        await client.query(`INSERT INTO diploma_batches (diploma_id, code, name, starts_on, capacity) VALUES ($1, 'T402-B2', 'دفعة', '2027-01-10', 0)`, [f.diploma]);
      }),
    ).toBe(CHECK_VIOLATION);
  });

  it('keeps a batch class consistent: a course of the diploma, and a class of that very course', async () => {
    expect(
      await sqlState(async (client) => {
        const f = await fixtures(client);
        await client.query(`INSERT INTO diploma_batch_classes (batch_id, diploma_id, course_id, class_id) VALUES ($1, $2, $3, $4)`, [f.batch, f.diploma, f.other, f.otherClass]);
      }),
    ).toBe(FOREIGN_KEY_VIOLATION);
    expect(
      await sqlState(async (client) => {
        const f = await fixtures(client);
        await client.query(`INSERT INTO diploma_batch_classes (batch_id, diploma_id, course_id, class_id) VALUES ($1, $2, $3, $4)`, [f.batch, f.diploma, f.course1, f.class2]);
      }),
    ).toBe(FOREIGN_KEY_VIOLATION);
    // D-R237: a course a batch used cannot leave the diploma.
    expect(
      await sqlState(async (client) => {
        const f = await fixtures(client);
        await client.query(`INSERT INTO diploma_batch_classes (batch_id, diploma_id, course_id, class_id) VALUES ($1, $2, $3, $4)`, [f.batch, f.diploma, f.course1, f.class1]);
        await client.query(`DELETE FROM diploma_courses WHERE diploma_id = $1 AND course_id = $2`, [f.diploma, f.course1]);
      }),
    ).toBe(RESTRICT_VIOLATION);
  });

  it('allows one open enrollment per student and diploma, and ties each lifecycle field to its status', async () => {
    expect(
      await sqlState(async (client) => {
        const f = await fixtures(client);
        await enroll(client, f);
        await enroll(client, f, 'status, activated_at', ['active', '2027-01-10T08:00:00Z']);
      }),
    ).toBe(UNIQUE_VIOLATION);
    expect(
      await sqlState(async (client) => {
        const f = await fixtures(client);
        await enroll(client, f, 'status, withdrawn_at, withdrawal_reason', ['withdrawn', '2027-02-01T08:00:00Z', 'انتقل']);
        await enroll(client, f);
      }),
    ).toBeNull();
    for (const [extra, values] of [
      ['status', ['active']],
      ['status, activated_at', ['completed', '2027-01-10T08:00:00Z']],
      ['status', ['withdrawn']],
      ['status, rejected_at', ['cancelled', '2027-01-10T08:00:00Z']],
      ['status, rejected_at, rejection_reason', ['pending', '2027-01-10T08:00:00Z', 'لا']],
      ['status, withdrawal_reason', ['pending', 'سبب']],
    ] as const) {
      expect(await sqlState(async (client) => enroll(client, await fixtures(client), extra, [...values]))).toBe(CHECK_VIOLATION);
    }
  });

  it('makes a certificate either a course one or a diploma one, with one issued certificate per diploma enrollment', async () => {
    const insert = (client: pg.PoolClient, code: string, enrollmentId: string, studentId: string, extra = '', values: unknown[] = []) =>
      client.query(
        `INSERT INTO certificates (serial, verification_code, diploma_enrollment_id, student_user_id, snapshot${extra}) VALUES ($1, $2, $3, $4, '{}'${values.map((_, i) => `, $${i + 5}`).join('')})`,
        [`T402-${code}`, code, enrollmentId, studentId, ...values],
      );
    expect(
      await sqlState(async (client) => {
        const f = await fixtures(client);
        const id = (await enroll(client, f, 'status, activated_at', ['active', '2027-01-10T08:00:00Z'])).rows[0]!.id;
        await insert(client, 'ABCDEFGHJKLMNPQR', id, f.student, ', course_id', [f.course1]);
      }),
    ).toBe(CHECK_VIOLATION);
    expect(
      await sqlState(async (client) => {
        const f = await fixtures(client);
        const id = (await enroll(client, f, 'status, activated_at', ['active', '2027-01-10T08:00:00Z'])).rows[0]!.id;
        await insert(client, 'ABCDEFGHJKLMNPQR', id, f.student);
        await insert(client, 'BCDEFGHJKLMNPQRS', id, f.student);
      }),
    ).toBe(UNIQUE_VIOLATION);
    expect(
      // The test's own student: a SELECT from users would insert nothing on an empty CI database.
      await sqlState(async (client) => {
        const f = await fixtures(client);
        await client.query(`INSERT INTO certificates (serial, verification_code, student_user_id, snapshot) VALUES ('T402-NONE', 'CDEFGHJKLMNPQRST', $1, '{}')`, [f.student]);
      }),
    ).toBe(CHECK_VIOLATION);
  });

  it('names the hand-written constraints as the migration does', async () => {
    const constraints = await pool.query<{ conname: string }>(
      `SELECT conname FROM pg_constraint WHERE conname LIKE 'ck_diploma%' OR conname IN ('uq_diploma_courses_position', 'ck_certificates_subject') ORDER BY conname`,
    );
    expect(constraints.rows.map((row) => row.conname)).toEqual([
      'ck_certificates_subject',
      'ck_diploma_batches_capacity',
      'ck_diploma_batches_code_trimmed',
      'ck_diploma_batches_name',
      'ck_diploma_courses_position_positive',
      'ck_diploma_enrollments_activated',
      'ck_diploma_enrollments_completed',
      'ck_diploma_enrollments_rejected_cancelled',
      'ck_diploma_enrollments_rejection_reason',
      'ck_diploma_enrollments_rejection_reason_text',
      'ck_diploma_enrollments_withdrawal_reason',
      'ck_diploma_enrollments_withdrawn',
      'ck_diplomas_code_trimmed',
      'ck_diplomas_description_localized',
      'ck_diplomas_name_localized',
      'uq_diploma_courses_position',
    ]);
    const indexes = await pool.query<{ indexname: string }>(
      `SELECT indexname FROM pg_indexes WHERE indexname IN ('uq_diploma_enrollments_open', 'uq_certificates_diploma_enrollment_issued') ORDER BY indexname`,
    );
    expect(indexes.rows.map((row) => row.indexname)).toEqual(['uq_certificates_diploma_enrollment_issued', 'uq_diploma_enrollments_open']);
  });
});
