import { Injectable } from '@nestjs/common';
import { readSettings } from '../academy/academy.settings.js';
import { learningError } from '../learning/learning.errors.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { calendarDateIn, columnToCalendarDate } from '../schedule/schedule.time.js';
import { text } from '../school/school.read.js';
import { diplomaError } from './diplomas.errors.js';
import type { BatchStatus } from './diplomas.policy.js';
import { batchCounts, DIPLOMA_SELECT, feePlanRefs, toDiplomaCourses } from './diplomas.read.js';
import type { DiplomaRow } from './diplomas.read.js';
import type { PublicDiplomaBatchDto, PublicDiplomaDetailDto, PublicDiplomaDto, PublicDiplomaListDto } from './public-diplomas.dto.js';

type Db = PrismaService['db'];

/** What the diplomas read from the academy row: today's day in its zone (the next start day). */
interface AcademyView {
  today: string;
}

/**
 * CH-0458 (D-R240) — the public diplomas: API-405 (list) and API-406 (one diploma) for visitors who are not signed in,
 * open only while `settings.catalog.publicBrowsing` is true (else 404 catalog_not_public, before anything else) — the
 * rule of the public courses (API-236/237, D-R138). A diploma is shown when it is published (as API-399/400), with its
 * courses in order, its price as the diploma plan's total and the batches taking enrollments now — by name, start day
 * and «a seat is left» only. Never a teacher, a batch or class id or code, a count of students, or anything about a
 * caller. Joining needs a session: the visitor signs in and joins on the signed-in page (API-400/401). Read-only, no
 * audit event.
 */
@Injectable()
export class PublicDiplomasService {
  constructor(private readonly prisma: PrismaService) {}

  /** API-405 */
  async list(): Promise<PublicDiplomaListDto> {
    const db = this.prisma.db;
    const academy = await this.assertPublic(db);
    const rows = await db.diploma.findMany({ where: { status: 'published' }, orderBy: { code: 'asc' }, select: DIPLOMA_SELECT });
    const items = await this.toPublic(db, rows, academy);
    return { items: items.map(({ batches: _batches, ...card }) => card) };
  }

  /** API-406 */
  async get(id: string): Promise<PublicDiplomaDetailDto> {
    const db = this.prisma.db;
    const academy = await this.assertPublic(db);
    const row = await db.diploma.findFirst({ where: { id, status: 'published' }, select: DIPLOMA_SELECT });
    if (!row) throw diplomaError.diplomaNotFound(id);
    const [item] = await this.toPublic(db, [row], academy);
    return item!;
  }

  // ---------------------------------------------------------------------------

  /** 404 catalog_not_public unless the academy opened its catalog to visitors (D-R138, D-R240). */
  private async assertPublic(db: Db): Promise<AcademyView> {
    const academy = await db.academy.findFirst({ select: { settings: true, timezone: true } });
    if (!academy || readSettings(academy.settings).catalog.publicBrowsing !== true) throw learningError.catalogNotPublic();
    return { today: calendarDateIn(academy.timezone) };
  }

  private async toPublic(db: Db, rows: DiplomaRow[], academy: AcademyView): Promise<PublicDiplomaDetailDto[]> {
    if (rows.length === 0) return [];
    const ids = rows.map((row) => row.id);
    const courseIds = [...new Set(rows.flatMap((row) => row.courses.map((link) => link.course.id)))];
    const [plans, batches, courses] = await Promise.all([
      feePlanRefs(db, rows.map((row) => row.enrollmentFeePlanId)),
      db.diplomaBatch.findMany({
        where: { diplomaId: { in: ids }, status: { in: ['open', 'running'] } },
        orderBy: [{ startsOn: 'asc' }, { id: 'asc' }],
        select: { id: true, diplomaId: true, name: true, startsOn: true, status: true, capacity: true },
      }),
      db.course.findMany({ where: { id: { in: courseIds } }, select: { id: true, status: true } }),
    ]);
    const counts = await batchCounts(
      db,
      batches.map((batch) => batch.id),
    );
    const published = new Set(courses.filter((course) => course.status === 'published').map((course) => course.id));
    return rows.map((row) => {
      const plan = row.enrollmentFeePlanId ? (plans.get(row.enrollmentFeePlanId) ?? null) : null;
      const open: PublicDiplomaBatchDto[] = batches
        .filter((batch) => batch.diplomaId === row.id)
        .map((batch) => ({
          name: batch.name,
          startsOn: columnToCalendarDate(batch.startsOn),
          status: batch.status as Extract<BatchStatus, 'open' | 'running'>,
          hasFreeSeat: batch.capacity === null || (counts.get(batch.id)?.enrolled ?? 0) < batch.capacity,
        }));
      const upcoming = open.map((batch) => batch.startsOn).filter((day) => day >= academy.today);
      // A plan that is not active prices nothing now (joining reads it so — DiplomaEnrollmentsService.join()).
      const price = plan && plan.isActive ? { amount: Number(plan.total), currency: plan.currency } : null;
      // The courses' rule (courseOfferOf()): a seat counts only where the diploma can be priced, so a paid diploma
      // without a usable price never reads as open to a visitor.
      const priced = !row.enrollmentFeePlanId || price !== null;
      const card: PublicDiplomaDto = {
        id: row.id,
        code: row.code,
        name: text(row.name, row.code),
        description: row.description === null ? null : text(row.description),
        coverImageUrl: row.coverImageUrl,
        sequential: row.sequential,
        pricing: row.enrollmentFeePlanId ? 'paid' : 'free',
        price,
        courses: toDiplomaCourses(row).map((course) => ({ ...course, published: published.has(course.id) })),
        openBatches: open.length,
        hasFreeSeat: priced && open.some((batch) => batch.hasFreeSeat),
        nextStartsOn: upcoming.length > 0 ? upcoming.reduce((first, day) => (day < first ? day : first)) : null,
      };
      return { ...card, batches: open };
    });
  }
}
