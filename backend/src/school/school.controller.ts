import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Put, Query, Req } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import type { Request } from 'express';
import { AuthErrorDto } from '../auth/auth.dto.js';
import { authError } from '../auth/auth.errors.js';
import { requestContext } from '../auth/cookies.js';
import { CurrentUser, RequirePermissions } from '../auth/decorators.js';
import type { AuthPrincipal } from '../auth/principal.js';
import {
  AddSubjectDto,
  AddSubjectToGradeResultDto,
  CreateSchoolGradeDto,
  CreateSchoolSectionDto,
  ListSchoolStudentsQueryDto,
  MoveSchoolGradeDto,
  MySchoolDto,
  MySchoolQueryDto,
  PlaceSectionStudentsDto,
  SchoolGradeDetailDto,
  SchoolGradeDto,
  SchoolGradeListDto,
  SchoolOverviewDto,
  SchoolSectionDetailDto,
  SchoolStudentListDto,
  SectionResultsDto,
  SectionSubjectDto,
  SetSectionSubjectTeacherDto,
  TeachingSubjectListDto,
  TransferResultDto,
  TransferSectionStudentsDto,
  UpdateSchoolGradeDto,
  UpdateSchoolSectionDto,
  UpdateSectionSubjectDto,
} from './school.dto.js';
import { MySchoolService } from './my-school.service.js';
import { ASSIGN_SCHOOL_TEACHERS_PERMISSION, MANAGE_SCHOOL_PERMISSION, MANAGE_SCHOOL_STUDENTS_PERMISSION, READ_SCHOOL_RESULTS_PERMISSION } from './school.policy.js';
import { SchoolResultsService } from './school-results.service.js';
import { SchoolStructureService } from './school-structure.service.js';
import { SchoolStudentsService } from './school-students.service.js';
import { SchoolSubjectsService } from './school-subjects.service.js';

const UNAUTHORIZED = { type: AuthErrorDto, description: 'unauthenticated | token_expired | token_invalid | session_invalid' };

/** TSK-097: pricing a grade (its fee plan) needs the fee plans' key besides `classes.manage` — as pricing a course. */
function assertMayPriceGrade(body: UpdateSchoolGradeDto, caller: AuthPrincipal): void {
  if (body.feePlanId !== undefined && !caller.permissions.includes('fee_plans.manage')) throw authError.permissionDenied(['fee_plans.manage']);
}

/** Naming a teacher while adding a subject needs the teachers' key besides `classes.manage`. */
function assertMayNameTeacher(body: AddSubjectDto, caller: AuthPrincipal): void {
  if (body.teacherUserId !== undefined && !caller.permissions.includes(ASSIGN_SCHOOL_TEACHERS_PERMISSION)) {
    throw authError.permissionDenied([ASSIGN_SCHOOL_TEACHERS_PERMISSION]);
  }
}

/** MOD-21 (API-320..326, 342) — the overview and the grades of the school; every route needs `classes.manage`. */
@ApiTags('school')
@ApiBearerAuth()
@Controller('school')
@RequirePermissions(MANAGE_SCHOOL_PERMISSION)
@ApiUnauthorizedResponse(UNAUTHORIZED)
@ApiForbiddenResponse({ type: AuthErrorDto, description: 'permission_denied — `classes.manage` (and `classes.teachers.assign` when a teacher is named); origin_forbidden' })
export class SchoolGradesController {
  constructor(
    private readonly structure: SchoolStructureService,
    private readonly subjects: SchoolSubjectsService,
  ) {}

  @Get('overview')
  @ApiOperation({ summary: 'The counts of the school', description: 'Grades and sections (all and active), the students in a section now, the teachers of a subject taught now, and the active subjects.' })
  @ApiOkResponse({ type: SchoolOverviewDto })
  overview(): Promise<SchoolOverviewDto> {
    return this.structure.overview();
  }

  @Get('grades')
  @ApiOperation({ summary: 'List the grades', description: 'Every grade in its order with its sections, current students and distinct active subjects.' })
  @ApiOkResponse({ type: SchoolGradeListDto })
  list(): Promise<SchoolGradeListDto> {
    return this.structure.listGrades();
  }

  @Post('grades')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a grade', description: 'Appended at the end of the order with one `school.grades.created` event.' })
  @ApiCreatedResponse({ type: SchoolGradeDto })
  @ApiBadRequestResponse({ description: 'Validation failed' })
  @ApiConflictResponse({ description: 'grade_name_taken' })
  create(@Body() body: CreateSchoolGradeDto, @CurrentUser() caller: AuthPrincipal, @Req() req: Request): Promise<SchoolGradeDto> {
    return this.structure.createGrade(body, caller, requestContext(req));
  }

  @Get('grades/:id')
  @ApiOperation({ summary: 'One grade with its sections and subjects' })
  @ApiOkResponse({ type: SchoolGradeDetailDto })
  @ApiNotFoundResponse({ description: 'grade_not_found' })
  get(@Param('id', ParseUUIDPipe) id: string): Promise<SchoolGradeDetailDto> {
    return this.structure.getGrade(id);
  }

  @Patch('grades/:id')
  @ApiOperation({
    summary: 'Update a grade',
    description:
      'PATCH of `name`, `description` (null clears it), `isActive` and — with `fee_plans.manage` too — `feePlanId` (TSK-097; null = free). A new name also renames the hidden courses and classes under the grade. `isActive: false` stops every subject of the grade from being taught ' +
      'and keeps every record; `true` teaches the active ones again with their current students. One `school.grades.updated` event; no difference = no write.',
  })
  @ApiOkResponse({ type: SchoolGradeDto })
  @ApiBadRequestResponse({ description: 'nothing_to_update; validation' })
  @ApiNotFoundResponse({ description: 'grade_not_found' })
  @ApiConflictResponse({ description: 'grade_name_taken | fee_plan_inactive (TSK-097)' })
  update(@Param('id', ParseUUIDPipe) id: string, @Body() body: UpdateSchoolGradeDto, @CurrentUser() caller: AuthPrincipal, @Req() req: Request): Promise<SchoolGradeDto> {
    assertMayPriceGrade(body, caller);
    return this.structure.updateGrade(id, body, caller, requestContext(req));
  }

  @Post('grades/:id/move')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Move a grade up or down', description: 'Swaps it with its neighbour with one `school.grades.moved` event; nothing at the end of the list. Answers the list.' })
  @ApiOkResponse({ type: SchoolGradeListDto })
  @ApiNotFoundResponse({ description: 'grade_not_found' })
  move(@Param('id', ParseUUIDPipe) id: string, @Body() body: MoveSchoolGradeDto, @CurrentUser() caller: AuthPrincipal, @Req() req: Request): Promise<SchoolGradeListDto> {
    return this.structure.moveGrade(id, body, caller, requestContext(req));
  }

  @Delete('grades/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete an unused grade', description: 'Only a grade without any section; deactivate the others.' })
  @ApiNoContentResponse({ description: 'Deleted' })
  @ApiNotFoundResponse({ description: 'grade_not_found' })
  @ApiConflictResponse({ description: 'grade_in_use { sectionCount }' })
  remove(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() caller: AuthPrincipal, @Req() req: Request): Promise<void> {
    return this.structure.deleteGrade(id, caller, requestContext(req));
  }

  @Post('grades/:id/subjects')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Add a subject to a whole grade',
    description:
      'Adds it to every active section that does not have it, each with its own content, exams and grades; a section that already has it is left alone. ' +
      'One `school.grades.subject.added` event (none when every section had it). Naming a teacher also needs `classes.teachers.assign`.',
  })
  @ApiOkResponse({ type: AddSubjectToGradeResultDto })
  @ApiNotFoundResponse({ description: 'grade_not_found | subject_not_found | user_not_found' })
  @ApiConflictResponse({ description: 'unit_not_active | grade_without_sections' })
  @ApiUnprocessableEntityResponse({ description: 'subject_inactive | user_not_eligible | not_a_teacher' })
  async addSubject(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: AddSubjectDto,
    @CurrentUser() caller: AuthPrincipal,
    @Req() req: Request,
  ): Promise<AddSubjectToGradeResultDto> {
    assertMayNameTeacher(body, caller);
    const result = await this.subjects.addToGrade(id, body, caller, requestContext(req));
    return { grade: await this.structure.getGrade(id), ...result };
  }
}

/**
 * MOD-21 (API-327..335) — the sections, their subjects, students and results. The structure needs `classes.manage`;
 * the student routes need `enrollments.manage` and the results `grades.read_all` too (a method-level key replaces
 * the class-level one, so each names every key it needs).
 */
@ApiTags('school')
@ApiBearerAuth()
@Controller('school/sections')
@RequirePermissions(MANAGE_SCHOOL_PERMISSION)
@ApiUnauthorizedResponse(UNAUTHORIZED)
@ApiForbiddenResponse({
  type: AuthErrorDto,
  description: 'permission_denied — `classes.manage` (structure), with `enrollments.manage` (students) or `grades.read_all` (results); origin_forbidden',
})
export class SchoolSectionsController {
  constructor(
    private readonly structure: SchoolStructureService,
    private readonly subjects: SchoolSubjectsService,
    private readonly students: SchoolStudentsService,
    private readonly results: SchoolResultsService,
  ) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a section', description: 'Inside an active grade, with the subjects it starts with — one `school.sections.created` event.' })
  @ApiCreatedResponse({ type: SchoolSectionDetailDto })
  @ApiNotFoundResponse({ description: 'grade_not_found | subject_not_found' })
  @ApiConflictResponse({ description: 'section_name_taken | unit_not_active' })
  @ApiUnprocessableEntityResponse({ description: 'subject_inactive' })
  create(@Body() body: CreateSchoolSectionDto, @CurrentUser() caller: AuthPrincipal, @Req() req: Request): Promise<SchoolSectionDetailDto> {
    return this.structure.createSection(body, caller, requestContext(req));
  }

  @Get(':id')
  @ApiOperation({ summary: 'One section', description: 'The section with its subjects (teacher, class, counts) and its current students (D-R07 projection).' })
  @ApiOkResponse({ type: SchoolSectionDetailDto })
  @ApiNotFoundResponse({ description: 'section_not_found' })
  get(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() caller: AuthPrincipal): Promise<SchoolSectionDetailDto> {
    return this.structure.getSection(id, caller);
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Update a section',
    description:
      'PATCH of `name` (renames the hidden courses and classes under it) and `isActive` (false stops its subjects from being taught and keeps every record; true brings them back). ' +
      'One `school.sections.updated` event; no difference = no write.',
  })
  @ApiOkResponse({ type: SchoolSectionDetailDto })
  @ApiBadRequestResponse({ description: 'nothing_to_update; validation' })
  @ApiNotFoundResponse({ description: 'section_not_found' })
  @ApiConflictResponse({ description: 'section_name_taken' })
  update(@Param('id', ParseUUIDPipe) id: string, @Body() body: UpdateSchoolSectionDto, @CurrentUser() caller: AuthPrincipal, @Req() req: Request): Promise<SchoolSectionDetailDto> {
    return this.structure.updateSection(id, body, caller, requestContext(req));
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete an unused section', description: 'Only a section that never had a student and has no subject; deactivate the others.' })
  @ApiNoContentResponse({ description: 'Deleted' })
  @ApiNotFoundResponse({ description: 'section_not_found' })
  @ApiConflictResponse({ description: 'section_in_use { memberCount, subjectCount }' })
  remove(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() caller: AuthPrincipal, @Req() req: Request): Promise<void> {
    return this.structure.deleteSection(id, caller, requestContext(req));
  }

  @Post(':id/subjects')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Add a subject to the section',
    description:
      'Creates the hidden course (this section’s own curriculum) and class (teacher, students, sessions, exams, grades), puts the teacher in as the lead and enrolls the current students — ' +
      'one `school.subjects.added` event. Naming a teacher also needs `classes.teachers.assign`.',
  })
  @ApiCreatedResponse({ type: SectionSubjectDto })
  @ApiNotFoundResponse({ description: 'section_not_found | subject_not_found | user_not_found' })
  @ApiConflictResponse({ description: 'subject_already_linked { sectionSubjectId } | unit_not_active' })
  @ApiUnprocessableEntityResponse({ description: 'subject_inactive | user_not_eligible | not_a_teacher' })
  addSubject(@Param('id', ParseUUIDPipe) id: string, @Body() body: AddSubjectDto, @CurrentUser() caller: AuthPrincipal, @Req() req: Request): Promise<SectionSubjectDto> {
    assertMayNameTeacher(body, caller);
    return this.subjects.add(id, body, caller, requestContext(req));
  }

  @Post(':id/students')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(MANAGE_SCHOOL_PERMISSION, MANAGE_SCHOOL_STUDENTS_PERMISSION)
  @ApiOperation({
    summary: 'Place students in the section',
    description:
      'Opens a membership for each student (one section at a time) and enrolls them in the class of every active subject — one `school.students.placed` event; ' +
      'a student already in the section is skipped, one in another section is refused (transfer them).',
  })
  @ApiOkResponse({ type: SchoolSectionDetailDto })
  @ApiNotFoundResponse({ description: 'section_not_found | user_not_found' })
  @ApiConflictResponse({ description: 'student_in_other_section { students } | unit_not_active' })
  @ApiUnprocessableEntityResponse({ description: 'user_not_eligible | not_a_student' })
  place(@Param('id', ParseUUIDPipe) id: string, @Body() body: PlaceSectionStudentsDto, @CurrentUser() caller: AuthPrincipal, @Req() req: Request): Promise<SchoolSectionDetailDto> {
    return this.students.place(id, body, caller, requestContext(req));
  }

  @Post(':id/students/transfer')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(MANAGE_SCHOOL_PERMISSION, MANAGE_SCHOOL_STUDENTS_PERMISSION)
  @ApiOperation({
    summary: 'Transfer students to another section',
    description:
      'Ends their membership here (kept as history), withdraws their enrollments in this section’s classes (records stay), opens the membership there and enrolls them in its classes — ' +
      'one `school.students.transferred` event.',
  })
  @ApiOkResponse({ type: TransferResultDto })
  @ApiBadRequestResponse({ description: 'transfer_same_section; validation' })
  @ApiNotFoundResponse({ description: 'section_not_found' })
  @ApiConflictResponse({ description: 'unit_not_active (the target)' })
  @ApiUnprocessableEntityResponse({ description: 'student_not_in_section { studentIds } | user_not_eligible | not_a_student' })
  transfer(@Param('id', ParseUUIDPipe) id: string, @Body() body: TransferSectionStudentsDto, @CurrentUser() caller: AuthPrincipal, @Req() req: Request): Promise<TransferResultDto> {
    return this.students.transfer(id, body, caller, requestContext(req));
  }

  @Delete(':id/students/:studentId')
  @RequirePermissions(MANAGE_SCHOOL_PERMISSION, MANAGE_SCHOOL_STUDENTS_PERMISSION)
  @ApiOperation({ summary: 'Take a student out of the section', description: 'Ends the membership and withdraws the enrollments; records stay — one `school.students.removed` event.' })
  @ApiOkResponse({ type: SchoolSectionDetailDto })
  @ApiNotFoundResponse({ description: 'section_not_found' })
  @ApiUnprocessableEntityResponse({ description: 'student_not_in_section' })
  removeStudent(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('studentId', ParseUUIDPipe) studentId: string,
    @CurrentUser() caller: AuthPrincipal,
    @Req() req: Request,
  ): Promise<SchoolSectionDetailDto> {
    return this.students.remove(id, studentId, caller, requestContext(req));
  }

  @Get(':id/results')
  @RequirePermissions(MANAGE_SCHOOL_PERMISSION, READ_SCHOOL_RESULTS_PERMISSION)
  @ApiOperation({
    summary: 'The results of a section',
    description: 'One row per student and one cell per subject: the exam marks added up (an absence is 0, an excused exam is left out) and the final grade the teacher fixed. Read only, never audited.',
  })
  @ApiOkResponse({ type: SectionResultsDto })
  @ApiNotFoundResponse({ description: 'section_not_found' })
  sectionResults(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() caller: AuthPrincipal): Promise<SectionResultsDto> {
    return this.results.section(id, caller);
  }
}

/** MOD-21 (API-336..339) — one subject of a section. */
@ApiTags('school')
@ApiBearerAuth()
@Controller('school/section-subjects')
@ApiUnauthorizedResponse(UNAUTHORIZED)
@ApiForbiddenResponse({ type: AuthErrorDto, description: 'permission_denied — `classes.manage` to write, `classes.teachers.assign` for the teacher; origin_forbidden' })
export class SectionSubjectsController {
  constructor(private readonly subjects: SchoolSubjectsService) {}

  @Get(':id')
  @ApiOperation({ summary: 'One subject of a section', description: 'For a holder of `classes.manage`, and for a teacher of its class while it is taught; anyone else gets 404.' })
  @ApiOkResponse({ type: SectionSubjectDto })
  @ApiNotFoundResponse({ description: 'section_subject_not_found' })
  get(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() caller: AuthPrincipal): Promise<SectionSubjectDto> {
    return this.subjects.get(id, caller);
  }

  @Patch(':id')
  @RequirePermissions(MANAGE_SCHOOL_PERMISSION)
  @ApiOperation({
    summary: 'Activate or deactivate a subject of a section',
    description:
      'Deactivating completes its class with its active enrollments, ends its open weekly slots, cancels its sessions still to come and hides it from its teacher and students; every record stays. ' +
      'Activating brings it back with the section’s current students. One `school.subjects.updated` event; the same value again writes nothing.',
  })
  @ApiOkResponse({ type: SectionSubjectDto })
  @ApiNotFoundResponse({ description: 'section_subject_not_found' })
  @ApiUnprocessableEntityResponse({ description: 'subject_inactive (activating a subject deactivated in the subjects list)' })
  update(@Param('id', ParseUUIDPipe) id: string, @Body() body: UpdateSectionSubjectDto, @CurrentUser() caller: AuthPrincipal, @Req() req: Request): Promise<SectionSubjectDto> {
    return this.subjects.update(id, body, caller, requestContext(req));
  }

  @Put(':id/teacher')
  @RequirePermissions(ASSIGN_SCHOOL_TEACHERS_PERMISSION)
  @ApiOperation({
    summary: 'Change the teacher',
    description:
      'The new lead teacher of the subject’s class (null = none). The previous one loses access at once; the lessons, exams and grades stay — one `school.subjects.teacher.changed` event; the same teacher again writes nothing.',
  })
  @ApiOkResponse({ type: SectionSubjectDto })
  @ApiNotFoundResponse({ description: 'section_subject_not_found | user_not_found' })
  @ApiUnprocessableEntityResponse({ description: 'user_not_eligible | not_a_teacher' })
  setTeacher(@Param('id', ParseUUIDPipe) id: string, @Body() body: SetSectionSubjectTeacherDto, @CurrentUser() caller: AuthPrincipal, @Req() req: Request): Promise<SectionSubjectDto> {
    return this.subjects.setTeacher(id, body, caller, requestContext(req));
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermissions(MANAGE_SCHOOL_PERMISSION)
  @ApiOperation({ summary: 'Remove an unused subject from its section', description: 'Only while it holds no lesson, exam, grade or progress; deactivate the others — one `school.subjects.removed` event.' })
  @ApiNoContentResponse({ description: 'Deleted with its empty course and class' })
  @ApiNotFoundResponse({ description: 'section_subject_not_found' })
  @ApiConflictResponse({ description: 'section_subject_in_use { records }' })
  remove(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() caller: AuthPrincipal, @Req() req: Request): Promise<void> {
    return this.subjects.remove(id, caller, requestContext(req));
  }
}

/** MOD-21 (API-340) — every student with their current section, for placing them. */
@ApiTags('school')
@ApiBearerAuth()
@Controller('school/students')
@RequirePermissions(MANAGE_SCHOOL_PERMISSION, MANAGE_SCHOOL_STUDENTS_PERMISSION)
@ApiUnauthorizedResponse(UNAUTHORIZED)
@ApiForbiddenResponse({ type: AuthErrorDto, description: 'permission_denied — `classes.manage` and `enrollments.manage`' })
export class SchoolStudentsController {
  constructor(private readonly students: SchoolStudentsService) {}

  @Get()
  @ApiOperation({
    summary: 'List the students and their sections',
    description: 'Holders of the `student` role (not soft-deleted) with their current section; `q`, `gradeId`, `sectionId`, `placement` (placed|unplaced); keyset pages.',
  })
  @ApiOkResponse({ type: SchoolStudentListDto })
  @ApiBadRequestResponse({ description: 'cursor_invalid; validation' })
  list(@Query() query: ListSchoolStudentsQueryDto, @CurrentUser() caller: AuthPrincipal): Promise<SchoolStudentListDto> {
    return this.students.list(query, caller);
  }
}

/** MOD-21 (API-341/343) — «مدرستي» and «موادي الدراسية», by ownership (no permission key). */
@ApiTags('school')
@ApiBearerAuth()
@Controller('me/school')
@ApiUnauthorizedResponse(UNAUTHORIZED)
export class MySchoolController {
  constructor(private readonly school: MySchoolService) {}

  @Get()
  @ApiOperation({
    summary: 'My school',
    description:
      'A student’s current section and grade with the subjects taught in it: the teacher by name, the course and class ids that open the lessons, exams and grades, the published lessons and exams, and the student’s progress. ' +
      'The caller reads their own, and — while holding the `guardian` role — a linked child’s (`studentId`; `students` lists whom the caller may read). Read-only: the lessons open for the student alone (API-230). ' +
      '`section: null` outside any section; a `studentId` the caller may not read matches nothing (`student: null`).',
  })
  @ApiOkResponse({ type: MySchoolDto })
  @ApiBadRequestResponse({ description: 'validation — `studentId` is not a uuid' })
  mySchool(@Query() query: MySchoolQueryDto, @CurrentUser() caller: AuthPrincipal): Promise<MySchoolDto> {
    return this.school.mySchool(caller, query.studentId);
  }

  @Get('teaching')
  @ApiOperation({ summary: 'My school subjects as a teacher', description: 'The subjects taught now whose class the caller teaches (lead or assistant), with the counts of each.' })
  @ApiOkResponse({ type: TeachingSubjectListDto })
  teaching(@CurrentUser() caller: AuthPrincipal): Promise<TeachingSubjectListDto> {
    return this.school.teaching(caller);
  }
}
