// TSK-098 — the reads shared by the diploma services: the selects and their mapping to the response shapes.
import type { LocalizedText } from '../authorization/localized-text.js';
import { readPlanLines } from '../finance/fee-plans.service.js';
import { moneyText } from '../finance/fee-plans.rules.js';
import { Prisma } from '../generated/prisma/client.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { text } from '../school/school.read.js';
import type { FeePlanRefDto } from '../school/school-years.dto.js';
import { columnToCalendarDate as calendarDateOf } from '../schedule/schedule.time.js';
import type { BatchClassDto, BatchDto, BatchRefDto, DiplomaCourseDto, DiplomaDto, DiplomaRefDto, DiplomaTeacherRefDto } from './diplomas.dto.js';
import { allowedBatchActions, allowedDiplomaActions } from './diplomas.policy.js';
import type { BatchStatus, DiplomaStatus } from './diplomas.policy.js';

type Tx = Prisma.TransactionClient;
export type Db = PrismaService['db'] | Tx;

export const DIPLOMA_SELECT = {
  id: true,
  code: true,
  name: true,
  description: true,
  coverImageUrl: true,
  sequential: true,
  status: true,
  enrollmentFeePlanId: true,
  updatedAt: true,
  courses: {
    orderBy: { position: 'asc' },
    select: {
      position: true,
      course: {
        select: {
          id: true,
          code: true,
          name: true,
          coverImageUrl: true,
          description: true,
          durationHours: true,
          _count: { select: { syllabusItems: { where: { isPublished: true } } } },
        },
      },
    },
  },
  _count: { select: { batches: true } },
} satisfies Prisma.DiplomaSelect;

export type DiplomaRow = Prisma.DiplomaGetPayload<{ select: typeof DIPLOMA_SELECT }>;

export function toDiplomaCourses(row: DiplomaRow): DiplomaCourseDto[] {
  return row.courses.map((link) => ({
    id: link.course.id,
    code: link.course.code,
    name: text(link.course.name, link.course.code),
    coverImageUrl: link.course.coverImageUrl,
    position: link.position,
    lessonCount: link.course._count.syllabusItems,
    description: link.course.description === null ? null : text(link.course.description),
    durationHours: link.course.durationHours === null ? null : Number(link.course.durationHours),
  }));
}

export function toDiplomaDto(row: DiplomaRow, feePlan: FeePlanRefDto | null): DiplomaDto {
  return {
    id: row.id,
    code: row.code,
    name: text(row.name, row.code),
    description: row.description === null ? null : text(row.description),
    coverImageUrl: row.coverImageUrl,
    sequential: row.sequential,
    status: row.status as DiplomaStatus,
    allowedActions: allowedDiplomaActions(row.status as DiplomaStatus),
    feePlan,
    courses: toDiplomaCourses(row),
    batchCount: row._count.batches,
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function toDiplomaRef(row: { id: string; code: string; name: Prisma.JsonValue }): DiplomaRefDto {
  return { id: row.id, code: row.code, name: text(row.name, row.code) };
}

/** The fee plans of these ids as their reference (the lines summed, in the academy currency). */
export async function feePlanRefs(db: Db, ids: readonly (string | null)[]): Promise<Map<string, FeePlanRefDto>> {
  const wanted = [...new Set(ids.filter((id): id is string => id !== null))];
  if (wanted.length === 0) return new Map();
  const [plans, academy] = await Promise.all([
    db.feePlan.findMany({ where: { id: { in: wanted } }, select: { id: true, name: true, lines: true, isActive: true } }),
    db.academy.findFirst({ select: { currency: true } }),
  ]);
  return new Map(
    plans.map((plan) => {
      const total = readPlanLines(plan.lines).reduce((sum, line) => sum.plus(line.amount), new Prisma.Decimal(0));
      return [plan.id, { id: plan.id, name: text(plan.name), total: moneyText(total), currency: academy?.currency ?? '', isActive: plan.isActive }];
    }),
  );
}

export const TEACHER_REF_SELECT = { id: true, fullName: true, displayName: true } satisfies Prisma.UserSelect;

export function toTeacherRef(row: { id: string; fullName: string; displayName: string | null } | null | undefined): DiplomaTeacherRefDto | null {
  return row ? { id: row.id, fullName: row.fullName, displayName: row.displayName } : null;
}

export const BATCH_SELECT = {
  id: true,
  diplomaId: true,
  code: true,
  name: true,
  startsOn: true,
  capacity: true,
  status: true,
  classes: {
    select: {
      courseId: true,
      classId: true,
      diplomaCourse: { select: { position: true } },
      class: {
        select: {
          code: true,
          teachers: { where: { role: 'lead' }, select: { teacher: { select: TEACHER_REF_SELECT } } },
          _count: { select: { enrollments: { where: { status: { in: ['active', 'completed'] } } } } },
        },
      },
    },
  },
} satisfies Prisma.DiplomaBatchSelect;

export type BatchRow = Prisma.DiplomaBatchGetPayload<{ select: typeof BATCH_SELECT }>;

export function toBatchRef(row: { id: string; code: string; name: string; startsOn: Date; status: string }): BatchRefDto {
  return { id: row.id, code: row.code, name: row.name, startsOn: calendarDateOf(row.startsOn), status: row.status as BatchStatus };
}

/** Pending requests and active/completed students of each batch. */
export async function batchCounts(db: Db, batchIds: readonly string[]): Promise<Map<string, { pending: number; enrolled: number }>> {
  const out = new Map<string, { pending: number; enrolled: number }>();
  if (batchIds.length === 0) return out;
  const rows = await db.diplomaEnrollment.groupBy({ by: ['batchId', 'status'], where: { batchId: { in: [...batchIds] } }, _count: { _all: true } });
  for (const id of batchIds) out.set(id, { pending: 0, enrolled: 0 });
  for (const row of rows) {
    const entry = out.get(row.batchId)!;
    if (row.status === 'pending') entry.pending += row._count._all;
    if (row.status === 'active' || row.status === 'completed') entry.enrolled += row._count._all;
  }
  return out;
}

export function toBatchDto(row: BatchRow, counts: { pending: number; enrolled: number } | undefined): BatchDto {
  const classes: BatchClassDto[] = [...row.classes]
    .sort((a, b) => a.diplomaCourse.position - b.diplomaCourse.position)
    .map((link) => ({
      courseId: link.courseId,
      classId: link.classId,
      classCode: link.class.code,
      teacher: toTeacherRef(link.class.teachers[0]?.teacher),
      students: link.class._count.enrollments,
    }));
  return {
    ...toBatchRef(row),
    diplomaId: row.diplomaId,
    capacity: row.capacity,
    allowedActions: allowedBatchActions(row.status as BatchStatus),
    pending: counts?.pending ?? 0,
    enrolled: counts?.enrolled ?? 0,
    classes,
  };
}

/** `ar` of a localized value, for the hidden class names. */
export function arabicOf(value: LocalizedText): string {
  return value.ar;
}
