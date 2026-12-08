import { Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import type { AuthPrincipal, RequestContext } from '../auth/principal.js';
import { sameLocalizedText } from '../authorization/localized-text.js';
import type { LocalizedText } from '../authorization/localized-text.js';
import { rosterProjectionOf } from '../enrollments/roster-student.js';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { toLocalizedText } from '../roles/roles.dto.js';
import type {
  CreateSchoolGradeDto,
  CreateSchoolSectionDto,
  MoveSchoolGradeDto,
  SchoolGradeDetailDto,
  SchoolGradeDto,
  SchoolGradeListDto,
  SchoolOverviewDto,
  SchoolSetupDto,
  SchoolSectionDetailDto,
  UpdateSchoolGradeDto,
  UpdateSchoolSectionDto,
} from './school.dto.js';
import { violates } from './school.db.js';
import { schoolError } from './school.errors.js';
import { compareSections, CURRENT_MEMBER, optionalText, readSectionDetail, SECTION_REF_SELECT, SECTION_SELECT, SUBJECT_REF_SELECT, text, toSectionDto, toSectionRef, toSubjectRef } from './school.read.js';
import { distinct } from './school.policy.js';
import { SCHOOL_AUDIT_ACTIONS, SCHOOL_ENTITY_TYPES } from './school.audit.js';
import { SchoolSubjectsService } from './school-subjects.service.js';
import { linksOf, lockGrade, lockSchoolNames, lockSection, lockSectionsOfGrade, refreshNames, syncTeaching } from './school.sync.js';

type Tx = Prisma.TransactionClient;
type Db = PrismaService['db'] | Tx;

const GRADE_SELECT = {
  id: true,
  name: true,
  description: true,
  sortOrder: true,
  isActive: true,
  feePlanId: true,
  createdAt: true,
  updatedAt: true,
  _count: { select: { sections: true } },
} satisfies Prisma.SchoolGradeSelect;

type GradeRow = Prisma.SchoolGradeGetPayload<{ select: typeof GRADE_SELECT }>;

/** More than Prisma's default 5 s: a change of a whole grade may touch every class of its sections, and others wait for it. */
const STRUCTURE_TX = { maxWait: 10_000, timeout: 60_000 } as const;

/** Every write that assigns or moves grade positions runs under this advisory lock (as the levels' and subjects'). */
async function lockGradeOrder(tx: Tx): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('articode.school_grades.order'))`;
}

function optionalJson(value: LocalizedText | null): Prisma.InputJsonValue | typeof Prisma.DbNull {
  return value === null ? Prisma.DbNull : (value as Prisma.InputJsonValue);
}

/**
 * MOD-21 — the grades and the sections (`classes.manage`). Names are unique (a grade among the grades, a section
 * inside its grade); renaming one renames the hidden courses and classes under it in the same transaction.
 * Deactivating a grade or a section stops its subjects from being taught and keeps every record; activating it
 * brings them back (school.sync.ts). Only what was never used is deleted: a grade without sections, a section that
 * never had a student or a subject. Exactly one `school.*` event per effective write; a write that changes nothing
 * records nothing.
 */
@Injectable()
export class SchoolStructureService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly subjects: SchoolSubjectsService,
  ) {}

  async overview(): Promise<SchoolOverviewDto> {
    const db = this.prisma.db;
    const taught = { isActive: true, section: { isActive: true, grade: { isActive: true } } } satisfies Prisma.SectionSubjectWhereInput;
    const [grades, activeGrades, sections, activeSections, students, teachers, subjects] = await Promise.all([
      db.schoolGrade.count(),
      db.schoolGrade.count({ where: { isActive: true } }),
      db.schoolSection.count(),
      db.schoolSection.count({ where: { isActive: true, grade: { isActive: true } } }),
      db.sectionStudent.count({ where: CURRENT_MEMBER }),
      db.user.count({ where: { classTeacherships: { some: { class: { sectionSubjects: { some: taught } } } } } }),
      db.subject.count({ where: { isActive: true } }),
    ]);
    return { grades, activeGrades, sections, activeSections, students, teachers, subjects, setup: await this.setup() };
  }

  /** UX-07 (D-R216): the gaps of the active structure, each with its count and its first unit in school order. */
  private async setup(): Promise<SchoolSetupDto> {
    const db = this.prisma.db;
    const activeSection = { isActive: true, grade: { isActive: true } } satisfies Prisma.SchoolSectionWhereInput;
    const activeLink = { isActive: true, section: activeSection } satisfies Prisma.SectionSubjectWhereInput;
    const noTeacher = { ...activeLink, class: { teachers: { none: {} } } } satisfies Prisma.SectionSubjectWhereInput;
    const [emptyGrades, noSubjects, untaught, noStudents, sectionSubjects] = await Promise.all([
      db.schoolGrade.findMany({
        where: { isActive: true, sections: { none: { isActive: true } } },
        orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
        select: { id: true, name: true, isActive: true },
      }),
      db.schoolSection.findMany({ where: { ...activeSection, subjects: { none: { isActive: true } } }, select: SECTION_REF_SELECT }),
      db.sectionSubject.findMany({ where: noTeacher, select: { section: { select: SECTION_REF_SELECT } } }),
      db.schoolSection.findMany({ where: { ...activeSection, members: { none: CURRENT_MEMBER } }, select: SECTION_REF_SELECT }),
      db.sectionSubject.count({ where: activeLink }),
    ]);
    const firstOf = (rows: Parameters<typeof toSectionRef>[0][]) => {
      const [first] = [...rows].sort(compareSections);
      return first ? toSectionRef(first) : null;
    };
    const firstGrade = emptyGrades[0];
    return {
      gradesWithoutSections: { count: emptyGrades.length, first: firstGrade ? { id: firstGrade.id, name: text(firstGrade.name), isActive: firstGrade.isActive } : null },
      sectionsWithoutSubjects: { count: noSubjects.length, first: firstOf(noSubjects) },
      subjectsWithoutTeacher: { count: untaught.length, first: firstOf(untaught.map((row) => row.section)) },
      sectionsWithoutStudents: { count: noStudents.length, first: firstOf(noStudents) },
      sectionSubjects,
    };
  }

  // -------------------------------------------------------------------------
  // Grades
  // -------------------------------------------------------------------------

  async listGrades(): Promise<SchoolGradeListDto> {
    const db = this.prisma.db;
    const rows = await db.schoolGrade.findMany({ orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }], select: GRADE_SELECT });
    return { items: await this.toGradeDtos(db, rows) };
  }

  async getGrade(id: string): Promise<SchoolGradeDetailDto> {
    const db = this.prisma.db;
    const row = await db.schoolGrade.findUnique({ where: { id }, select: GRADE_SELECT });
    if (!row) throw schoolError.gradeNotFound(id);
    const [grade] = await this.toGradeDtos(db, [row]);
    const sections = await db.schoolSection.findMany({ where: { gradeId: id }, select: SECTION_SELECT });
    const subjects = await db.subject.findMany({
      where: { sectionSubjects: { some: { isActive: true, section: { gradeId: id } } } },
      orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
      select: SUBJECT_REF_SELECT,
    });
    return { ...grade!, sections: sections.sort(compareSections).map(toSectionDto), subjects: subjects.map(toSubjectRef) };
  }

  async createGrade(input: CreateSchoolGradeDto, caller: AuthPrincipal, ctx: RequestContext): Promise<SchoolGradeDto> {
    const name = toLocalizedText(input.name);
    const isActive = input.isActive ?? true;
    let id: string;
    try {
      id = await this.prisma.db.$transaction(async (tx) => {
        await lockGradeOrder(tx);
        const last = await tx.schoolGrade.aggregate({ _max: { sortOrder: true } });
        const created = await tx.schoolGrade.create({
          data: {
            name: name as Prisma.InputJsonValue,
            description: optionalJson(input.description ? toLocalizedText(input.description) : null),
            isActive,
            sortOrder: (last._max.sortOrder ?? -1) + 1,
            createdById: caller.id,
          },
          select: { id: true },
        });
        await this.record(tx, SCHOOL_AUDIT_ACTIONS.gradeCreated, SCHOOL_ENTITY_TYPES.grade, created.id, { isActive }, caller, ctx);
        return created.id;
      }, STRUCTURE_TX);
    } catch (error) {
      if (violates(error, 'uq_school_grades_name')) throw schoolError.gradeNameTaken(name.ar);
      throw error;
    }
    return this.grade(id);
  }

  async updateGrade(id: string, input: UpdateSchoolGradeDto, caller: AuthPrincipal, ctx: RequestContext): Promise<SchoolGradeDto> {
    if (input.name === undefined && input.description === undefined && input.isActive === undefined && input.feePlanId === undefined) throw schoolError.nothingToUpdate();
    const name = input.name === undefined ? undefined : toLocalizedText(input.name);
    const description = input.description === undefined ? undefined : input.description === null ? null : toLocalizedText(input.description);
    try {
      await this.prisma.db.$transaction(async (tx) => {
        if (name !== undefined) await lockSchoolNames(tx);
        const grade = await lockGrade(tx, id);
        if (!grade) throw schoolError.gradeNotFound(id);
        const current = await tx.schoolGrade.findUniqueOrThrow({ where: { id }, select: { description: true, feePlanId: true } });
        const data: Prisma.SchoolGradeUpdateInput = {};
        const fields: string[] = [];
        if (name !== undefined && !sameLocalizedText(grade.name, name)) {
          data.name = name as Prisma.InputJsonValue;
          fields.push('name');
        }
        if (description !== undefined && !sameOptional(optionalText(current.description), description)) {
          data.description = optionalJson(description);
          fields.push('description');
        }
        if (input.isActive !== undefined && input.isActive !== grade.isActive) {
          data.isActive = input.isActive;
          fields.push('isActive');
        }
        if (input.feePlanId !== undefined && input.feePlanId !== current.feePlanId) {
          if (input.feePlanId !== null) {
            // FOR KEY SHARE: the plan cannot be deleted while it is being linked.
            const plans = await tx.$queryRaw<{ is_active: boolean }[]>`SELECT is_active FROM fee_plans WHERE id = ${input.feePlanId}::uuid FOR KEY SHARE`;
            if (!plans[0]) throw schoolError.feePlanNotFound(input.feePlanId);
            if (!plans[0].is_active) throw schoolError.feePlanInactive(input.feePlanId);
          }
          data.feePlan = input.feePlanId === null ? { disconnect: true } : { connect: { id: input.feePlanId } };
          fields.push('feePlanId');
        }
        if (fields.length === 0) return;
        const sections = fields.includes('isActive') ? await lockSectionsOfGrade(tx, { ...grade, isActive: input.isActive! }) : [];
        await tx.schoolGrade.update({ where: { id }, data, select: { id: true } });
        const renamed = fields.includes('name') ? await refreshNames(tx, { section: { gradeId: id } }) : 0;
        const synced = await syncTeaching(
          tx,
          await linksOf(
            tx,
            sections.map((section) => section.id),
          ),
          new Map(sections.map((section) => [section.id, section])),
          caller.id,
        );
        await this.record(
          tx,
          SCHOOL_AUDIT_ACTIONS.gradeUpdated,
          SCHOOL_ENTITY_TYPES.grade,
          id,
          { fields, ...(input.isActive !== undefined && fields.includes('isActive') ? { isActive: input.isActive, ...synced } : {}), ...(renamed > 0 ? { renamed } : {}) },
          caller,
          ctx,
        );
      }, STRUCTURE_TX);
    } catch (error) {
      if (violates(error, 'uq_school_grades_name')) throw schoolError.gradeNameTaken(name?.ar ?? '');
      throw error;
    }
    return this.grade(id);
  }

  /** Swaps the grade with its neighbour (the order unique is deferred — ADR-046); nothing at the end of the list. */
  async moveGrade(id: string, input: MoveSchoolGradeDto, caller: AuthPrincipal, ctx: RequestContext): Promise<SchoolGradeListDto> {
    await this.prisma.db.$transaction(async (tx) => {
      await lockGradeOrder(tx);
      const row = await tx.schoolGrade.findUnique({ where: { id }, select: { id: true, sortOrder: true } });
      if (!row) throw schoolError.gradeNotFound(id);
      const up = input.direction === 'up';
      const neighbour = await tx.schoolGrade.findFirst({
        where: { sortOrder: up ? { lt: row.sortOrder } : { gt: row.sortOrder } },
        orderBy: { sortOrder: up ? 'desc' : 'asc' },
        select: { id: true, sortOrder: true },
      });
      if (!neighbour) return;
      // Both rows in id order, like every lock of grades: a transfer between two grades shares them in that order.
      // FOR UPDATE from the start: `sort_order` is unique, so its update may need that lock.
      const ids = [row.id, neighbour.id].sort();
      await tx.$queryRaw`SELECT id FROM school_grades WHERE id IN (${ids[0]}::uuid, ${ids[1]}::uuid) ORDER BY id FOR UPDATE`;
      await tx.schoolGrade.update({ where: { id: row.id }, data: { sortOrder: neighbour.sortOrder }, select: { id: true } });
      await tx.schoolGrade.update({ where: { id: neighbour.id }, data: { sortOrder: row.sortOrder }, select: { id: true } });
      const metadata = { direction: input.direction, from: row.sortOrder, to: neighbour.sortOrder, swappedWith: neighbour.id };
      await this.record(tx, SCHOOL_AUDIT_ACTIONS.gradeMoved, SCHOOL_ENTITY_TYPES.grade, id, metadata, caller, ctx);
    }, STRUCTURE_TX);
    return this.listGrades();
  }

  async deleteGrade(id: string, caller: AuthPrincipal, ctx: RequestContext): Promise<void> {
    await this.prisma.db.$transaction(async (tx) => {
      // A move reads its neighbour under this lock: it must not be deleted before it is moved.
      await lockGradeOrder(tx);
      // FOR UPDATE: the insert of a section takes FOR KEY SHARE on this row and waits.
      const locked = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM school_grades WHERE id = ${id}::uuid FOR UPDATE`;
      if (locked.length === 0) throw schoolError.gradeNotFound(id);
      const sectionCount = await tx.schoolSection.count({ where: { gradeId: id } });
      if (sectionCount > 0) throw schoolError.gradeInUse(sectionCount);
      await tx.schoolGrade.delete({ where: { id }, select: { id: true } });
      await this.record(tx, SCHOOL_AUDIT_ACTIONS.gradeDeleted, SCHOOL_ENTITY_TYPES.grade, id, {}, caller, ctx);
    }, STRUCTURE_TX);
  }

  // -------------------------------------------------------------------------
  // Sections
  // -------------------------------------------------------------------------

  getSection(id: string, caller: AuthPrincipal): Promise<SchoolSectionDetailDto> {
    return readSectionDetail(this.prisma.db, id, rosterProjectionOf(caller));
  }

  /** Creates a section in an active grade, with the subjects it starts with — one event for the whole write. */
  async createSection(input: CreateSchoolSectionDto, caller: AuthPrincipal, ctx: RequestContext): Promise<SchoolSectionDetailDto> {
    const name = toLocalizedText(input.name);
    const subjectIds = distinct(input.subjectIds ?? []);
    let id: string;
    try {
      id = await this.subjects.retryingCodes(() =>
        this.prisma.db.$transaction(async (tx) => {
          await lockSchoolNames(tx);
          // Shared like every write inside a section: a deactivation or a deletion of the grade waits.
          const locked = await tx.$queryRaw<{ is_active: boolean; name: Prisma.JsonValue }[]>`
            SELECT is_active, name FROM school_grades WHERE id = ${input.gradeId}::uuid FOR SHARE`;
          const grade = locked[0];
          if (!grade) throw schoolError.gradeNotFound(input.gradeId);
          if (!grade.is_active) throw schoolError.unitNotActive('grade', input.gradeId);
          const created = await tx.schoolSection.create({
            data: { gradeId: input.gradeId, name: name as Prisma.InputJsonValue, createdById: caller.id },
            select: { id: true },
          });
          const section = { id: created.id, name, isActive: true, grade: { id: input.gradeId, name: text(grade.name), isActive: true } };
          for (const subjectId of subjectIds) await this.subjects.addTo(tx, section, subjectId, null, caller.id);
          await this.record(tx, SCHOOL_AUDIT_ACTIONS.sectionCreated, SCHOOL_ENTITY_TYPES.section, created.id, { gradeId: input.gradeId, subjectIds }, caller, ctx);
          return created.id;
        }, STRUCTURE_TX),
      );
    } catch (error) {
      if (violates(error, 'uq_school_sections_grade_name')) throw schoolError.sectionNameTaken(name.ar);
      throw error;
    }
    return this.getSection(id, caller);
  }

  async updateSection(id: string, input: UpdateSchoolSectionDto, caller: AuthPrincipal, ctx: RequestContext): Promise<SchoolSectionDetailDto> {
    if (input.name === undefined && input.isActive === undefined) throw schoolError.nothingToUpdate();
    const name = input.name === undefined ? undefined : toLocalizedText(input.name);
    try {
      await this.prisma.db.$transaction(async (tx) => {
        if (name !== undefined) await lockSchoolNames(tx);
        const section = await lockSection(tx, id);
        if (!section) throw schoolError.sectionNotFound(id);
        const data: Prisma.SchoolSectionUpdateInput = {};
        const fields: string[] = [];
        if (name !== undefined && !sameLocalizedText(section.name, name)) {
          data.name = name as Prisma.InputJsonValue;
          fields.push('name');
        }
        if (input.isActive !== undefined && input.isActive !== section.isActive) {
          data.isActive = input.isActive;
          fields.push('isActive');
        }
        if (fields.length === 0) return;
        await tx.schoolSection.update({ where: { id }, data, select: { id: true } });
        const renamed = fields.includes('name') ? await refreshNames(tx, { sectionId: id }) : 0;
        const toggled = fields.includes('isActive');
        const synced = toggled ? await syncTeaching(tx, await linksOf(tx, [id]), new Map([[id, { ...section, isActive: input.isActive! }]]), caller.id) : null;
        await this.record(
          tx,
          SCHOOL_AUDIT_ACTIONS.sectionUpdated,
          SCHOOL_ENTITY_TYPES.section,
          id,
          { fields, ...(synced ? { isActive: input.isActive, ...synced } : {}), ...(renamed > 0 ? { renamed } : {}) },
          caller,
          ctx,
        );
      }, STRUCTURE_TX);
    } catch (error) {
      if (violates(error, 'uq_school_sections_grade_name')) throw schoolError.sectionNameTaken(name?.ar ?? '');
      throw error;
    }
    return this.getSection(id, caller);
  }

  async deleteSection(id: string, caller: AuthPrincipal, ctx: RequestContext): Promise<void> {
    await this.prisma.db.$transaction(async (tx) => {
      const section = await lockSection(tx, id);
      if (!section) throw schoolError.sectionNotFound(id);
      const memberCount = await tx.sectionStudent.count({ where: { OR: [{ sectionId: id }, { transferredToId: id }] } });
      const subjectCount = await tx.sectionSubject.count({ where: { sectionId: id } });
      if (memberCount > 0 || subjectCount > 0) throw schoolError.sectionInUse(memberCount, subjectCount);
      await tx.schoolSection.delete({ where: { id }, select: { id: true } });
      await this.record(tx, SCHOOL_AUDIT_ACTIONS.sectionDeleted, SCHOOL_ENTITY_TYPES.section, id, { gradeId: section.grade.id }, caller, ctx);
    }, STRUCTURE_TX);
  }

  // -------------------------------------------------------------------------

  private async grade(id: string): Promise<SchoolGradeDto> {
    const db = this.prisma.db;
    const row = await db.schoolGrade.findUnique({ where: { id }, select: GRADE_SELECT });
    if (!row) throw schoolError.gradeNotFound(id);
    const [dto] = await this.toGradeDtos(db, [row]);
    return dto!;
  }

  /** The grades with their counts: one grouped query for the students and one for the distinct subjects. */
  private async toGradeDtos(db: Db, rows: readonly GradeRow[]): Promise<SchoolGradeDto[]> {
    if (rows.length === 0) return [];
    const gradeIds = rows.map((row) => row.id);
    const members = await db.sectionStudent.findMany({ where: { ...CURRENT_MEMBER, section: { gradeId: { in: gradeIds } } }, select: { section: { select: { gradeId: true } } } });
    const links = await db.sectionSubject.findMany({
      where: { isActive: true, section: { gradeId: { in: gradeIds } } },
      select: { subjectId: true, section: { select: { gradeId: true } } },
    });
    return rows.map((row) => ({
      id: row.id,
      name: text(row.name),
      description: optionalText(row.description),
      sortOrder: row.sortOrder,
      isActive: row.isActive,
      feePlanId: row.feePlanId,
      counts: {
        sections: row._count.sections,
        students: members.filter((member) => member.section.gradeId === row.id).length,
        subjects: new Set(links.filter((link) => link.section.gradeId === row.id).map((link) => link.subjectId)).size,
      },
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    }));
  }

  private record(tx: Tx, action: string, entityType: string, entityId: string, metadata: Record<string, unknown>, caller: AuthPrincipal, ctx: RequestContext) {
    return this.audit.record({ action, actorUserId: caller.id, entityType, entityId, metadata, ...ctx }, tx);
  }
}

function sameOptional(a: LocalizedText | null, b: LocalizedText | null): boolean {
  if (a === null || b === null) return a === b;
  return sameLocalizedText(a, b);
}
