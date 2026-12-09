// TSK-098 (roadmap §4x) — the diploma routes, API-384..API-404 (master doc 10.2). No new permission key: the office
// works with `courses.manage` (diplomas), `classes.manage` (batches) and `enrollments.manage` (students); readers need
// `courses.read`; the learner routes go by ownership (and `enrollments.self_enroll` to join).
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
import { requestContext } from '../auth/cookies.js';
import { CurrentUser, RequirePermissions } from '../auth/decorators.js';
import type { AuthPrincipal } from '../auth/principal.js';
import { DiplomaEnrollmentsService } from './diploma-enrollments.service.js';
import {
  AddDiplomaStudentDto,
  BatchDto,
  BatchStatusActionDto,
  CatalogDiplomaDto,
  CatalogDiplomaListDto,
  CreateBatchDto,
  CreateDiplomaDto,
  DiplomaDetailDto,
  DiplomaEnrollmentActionDto,
  DiplomaEnrollmentDto,
  DiplomaEnrollmentListDto,
  DiplomaListDto,
  DiplomaStatusActionDto,
  DiplomaTranscriptDto,
  ListDiplomaEnrollmentsQueryDto,
  ListDiplomasQueryDto,
  MyDiplomasDto,
  MyDiplomasQueryDto,
  ReplaceBatchTeachersDto,
  ReplaceDiplomaCoursesDto,
  UpdateBatchDto,
  UpdateDiplomaDto,
} from './diplomas.dto.js';
import {
  MANAGE_BATCHES_PERMISSION,
  MANAGE_DIPLOMA_ENROLLMENTS_PERMISSION,
  MANAGE_DIPLOMAS_PERMISSION,
  READ_DIPLOMAS_PERMISSION,
  SELF_ENROLL_PERMISSION,
} from './diplomas.policy.js';
import { DiplomasService } from './diplomas.service.js';
import { MyDiplomasService } from './my-diplomas.service.js';

const UNAUTHORIZED = { type: AuthErrorDto, description: 'unauthenticated | token_expired | token_invalid | session_invalid' };
const UUID = new ParseUUIDPipe();

/** API-384..API-390 and API-391 — diplomas, their courses, and a new batch. */
@ApiTags('diplomas')
@ApiBearerAuth()
@Controller('diplomas')
@ApiUnauthorizedResponse(UNAUTHORIZED)
@ApiForbiddenResponse({ type: AuthErrorDto, description: 'permission_denied | origin_forbidden' })
export class DiplomasController {
  constructor(private readonly diplomas: DiplomasService) {}

  @Get()
  @RequirePermissions(READ_DIPLOMAS_PERMISSION)
  @ApiOperation({ summary: 'List diplomas (API-384)', description: '`courses.manage` sees every diploma and may filter by `status`; a reader sees the published ones.' })
  @ApiOkResponse({ type: DiplomaListDto })
  list(@Query() query: ListDiplomasQueryDto, @CurrentUser() caller: AuthPrincipal): Promise<DiplomaListDto> {
    return this.diplomas.list(query, caller);
  }

  @Post()
  @RequirePermissions(MANAGE_DIPLOMAS_PERMISSION)
  @ApiOperation({ summary: 'Create a draft diploma (API-385)', description: 'Code `DIP-00001`; a price (`enrollmentFeePlanId`) needs `fee_plans.manage` too. One `diplomas.created`.' })
  @ApiCreatedResponse({ type: DiplomaDetailDto })
  @ApiBadRequestResponse({ description: 'validation' })
  @ApiNotFoundResponse({ description: 'fee_plan_not_found' })
  @ApiConflictResponse({ description: 'fee_plan_inactive' })
  create(@Body() body: CreateDiplomaDto, @CurrentUser() caller: AuthPrincipal, @Req() req: Request): Promise<DiplomaDetailDto> {
    return this.diplomas.create(body, caller, requestContext(req));
  }

  @Get(':id')
  @RequirePermissions(READ_DIPLOMAS_PERMISSION)
  @ApiOperation({ summary: 'One diploma with its courses and batches (API-386)', description: 'A reader sees a published diploma and its open or running batches.' })
  @ApiOkResponse({ type: DiplomaDetailDto })
  @ApiNotFoundResponse({ description: 'diploma_not_found' })
  get(@Param('id', UUID) id: string, @CurrentUser() caller: AuthPrincipal): Promise<DiplomaDetailDto> {
    return this.diplomas.get(id, caller);
  }

  @Patch(':id')
  @RequirePermissions(MANAGE_DIPLOMAS_PERMISSION)
  @ApiOperation({ summary: 'Change a diploma (API-387)', description: 'PATCH semantics; `null` clears the description, cover and price. One `diplomas.updated { fields }` per effective change.' })
  @ApiOkResponse({ type: DiplomaDetailDto })
  @ApiBadRequestResponse({ description: 'nothing_to_update | validation' })
  @ApiNotFoundResponse({ description: 'diploma_not_found | fee_plan_not_found' })
  @ApiConflictResponse({ description: 'fee_plan_inactive' })
  update(@Param('id', UUID) id: string, @Body() body: UpdateDiplomaDto, @CurrentUser() caller: AuthPrincipal, @Req() req: Request): Promise<DiplomaDetailDto> {
    return this.diplomas.update(id, body, caller, requestContext(req));
  }

  @Put(':id/courses')
  @RequirePermissions(MANAGE_DIPLOMAS_PERMISSION)
  @ApiOperation({ summary: 'Replace the ordered course list (API-388)', description: 'Published courses only; a course a batch used never leaves (D-R237). One `diplomas.courses.changed`.' })
  @ApiOkResponse({ type: DiplomaDetailDto })
  @ApiBadRequestResponse({ description: 'courses_invalid' })
  @ApiNotFoundResponse({ description: 'diploma_not_found | course_not_found' })
  @ApiUnprocessableEntityResponse({ description: 'course_not_published' })
  @ApiConflictResponse({ description: 'course_in_use' })
  replaceCourses(@Param('id', UUID) id: string, @Body() body: ReplaceDiplomaCoursesDto, @CurrentUser() caller: AuthPrincipal, @Req() req: Request): Promise<DiplomaDetailDto> {
    return this.diplomas.replaceCourses(id, body, caller, requestContext(req));
  }

  @Post(':id/status')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(MANAGE_DIPLOMAS_PERMISSION)
  @ApiOperation({ summary: 'Publish, unpublish, archive or restore a diploma (API-389)' })
  @ApiOkResponse({ type: DiplomaDetailDto })
  @ApiNotFoundResponse({ description: 'diploma_not_found' })
  @ApiConflictResponse({ description: 'invalid_transition | diploma_without_courses' })
  changeStatus(@Param('id', UUID) id: string, @Body() body: DiplomaStatusActionDto, @CurrentUser() caller: AuthPrincipal, @Req() req: Request): Promise<DiplomaDetailDto> {
    return this.diplomas.changeStatus(id, body, caller, requestContext(req));
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermissions(MANAGE_DIPLOMAS_PERMISSION)
  @ApiOperation({ summary: 'Delete a draft diploma without batches (API-390)' })
  @ApiNoContentResponse()
  @ApiNotFoundResponse({ description: 'diploma_not_found' })
  @ApiConflictResponse({ description: 'diploma_not_deletable | diploma_has_batches' })
  remove(@Param('id', UUID) id: string, @CurrentUser() caller: AuthPrincipal, @Req() req: Request): Promise<void> {
    return this.diplomas.remove(id, caller, requestContext(req));
  }

  @Post(':id/batches')
  @RequirePermissions(MANAGE_BATCHES_PERMISSION)
  @ApiOperation({
    summary: 'Create a batch (API-391)',
    description: 'One hidden, planned class per course with its teacher (D-R230); code `DB-00001`. One `diplomas.batches.created`.',
  })
  @ApiCreatedResponse({ type: BatchDto })
  @ApiBadRequestResponse({ description: 'teachers_invalid | validation' })
  @ApiNotFoundResponse({ description: 'diploma_not_found' })
  @ApiUnprocessableEntityResponse({ description: 'not_a_teacher | user_not_eligible' })
  @ApiConflictResponse({ description: 'diploma_not_published | diploma_without_courses' })
  createBatch(@Param('id', UUID) id: string, @Body() body: CreateBatchDto, @CurrentUser() caller: AuthPrincipal, @Req() req: Request): Promise<BatchDto> {
    return this.diplomas.createBatch(id, body, caller, requestContext(req));
  }
}

/** API-392..API-395 and API-397 — one batch, its state, its teachers and a student added by the office. */
@ApiTags('diplomas')
@ApiBearerAuth()
@Controller('diploma-batches')
@ApiUnauthorizedResponse(UNAUTHORIZED)
@ApiForbiddenResponse({ type: AuthErrorDto, description: 'permission_denied | origin_forbidden' })
export class DiplomaBatchesController {
  constructor(
    private readonly diplomas: DiplomasService,
    private readonly enrollments: DiplomaEnrollmentsService,
  ) {}

  @Get(':id')
  @RequirePermissions(READ_DIPLOMAS_PERMISSION)
  @ApiOperation({ summary: 'One batch (API-395)', description: 'Without `classes.manage`, an open or running batch only.' })
  @ApiOkResponse({ type: BatchDto })
  @ApiNotFoundResponse({ description: 'batch_not_found' })
  get(@Param('id', UUID) id: string, @CurrentUser() caller: AuthPrincipal): Promise<BatchDto> {
    return this.diplomas.getBatch(id, caller);
  }

  @Patch(':id')
  @RequirePermissions(MANAGE_BATCHES_PERMISSION)
  @ApiOperation({ summary: 'Change a batch’s name, start day or seats (API-392)' })
  @ApiOkResponse({ type: BatchDto })
  @ApiBadRequestResponse({ description: 'nothing_to_update | validation' })
  @ApiNotFoundResponse({ description: 'batch_not_found' })
  update(@Param('id', UUID) id: string, @Body() body: UpdateBatchDto, @CurrentUser() caller: AuthPrincipal, @Req() req: Request): Promise<BatchDto> {
    return this.diplomas.updateBatch(id, body, caller, requestContext(req));
  }

  @Post(':id/status')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(MANAGE_BATCHES_PERMISSION)
  @ApiOperation({
    summary: 'Open, start, complete or cancel a batch (API-393)',
    description: 'Open and start need a published lesson in every course (D-R237); cancel only without requests or students; complete completes the classes.',
  })
  @ApiOkResponse({ type: BatchDto })
  @ApiNotFoundResponse({ description: 'batch_not_found' })
  @ApiConflictResponse({ description: 'invalid_transition | course_without_lessons | batch_has_students | diploma_not_published' })
  changeStatus(@Param('id', UUID) id: string, @Body() body: BatchStatusActionDto, @CurrentUser() caller: AuthPrincipal, @Req() req: Request): Promise<BatchDto> {
    return this.diplomas.changeBatchStatus(id, body, caller, requestContext(req));
  }

  @Put(':id/teachers')
  @RequirePermissions(MANAGE_BATCHES_PERMISSION)
  @ApiOperation({ summary: 'Set the teacher of each course (API-394)', description: 'One teacher per course; the entries name the courses they change.' })
  @ApiOkResponse({ type: BatchDto })
  @ApiBadRequestResponse({ description: 'teachers_invalid' })
  @ApiNotFoundResponse({ description: 'batch_not_found' })
  @ApiUnprocessableEntityResponse({ description: 'not_a_teacher | user_not_eligible' })
  replaceTeachers(@Param('id', UUID) id: string, @Body() body: ReplaceBatchTeachersDto, @CurrentUser() caller: AuthPrincipal, @Req() req: Request): Promise<BatchDto> {
    return this.diplomas.replaceTeachers(id, body, caller, requestContext(req));
  }

  @Post(':id/students')
  @RequirePermissions(MANAGE_DIPLOMA_ENROLLMENTS_PERMISSION)
  @ApiOperation({
    summary: 'Add a student to a batch (API-397)',
    description: 'A free diploma: active at once and the due classes enrolled. A paid diploma: a pending request with its invoice, approved after payment (API-398).',
  })
  @ApiCreatedResponse({ type: DiplomaEnrollmentDto })
  @ApiNotFoundResponse({ description: 'batch_not_found | user_not_found' })
  @ApiUnprocessableEntityResponse({ description: 'not_a_student | user_not_eligible' })
  @ApiConflictResponse({ description: 'diploma_not_published | batch_not_enrollable | already_enrolled | batch_full' })
  addStudent(@Param('id', UUID) id: string, @Body() body: AddDiplomaStudentDto, @CurrentUser() caller: AuthPrincipal, @Req() req: Request): Promise<DiplomaEnrollmentDto> {
    return this.enrollments.join(id, body.studentId, 'admin', caller, requestContext(req));
  }
}

/** API-396, API-398 and API-404 — the office's students and requests, and a transcript. */
@ApiTags('diplomas')
@ApiBearerAuth()
@Controller('diploma-enrollments')
@ApiUnauthorizedResponse(UNAUTHORIZED)
@ApiForbiddenResponse({ type: AuthErrorDto, description: 'permission_denied | origin_forbidden' })
export class DiplomaEnrollmentsController {
  constructor(
    private readonly enrollments: DiplomaEnrollmentsService,
    private readonly mine: MyDiplomasService,
  ) {}

  @Get()
  @RequirePermissions(MANAGE_DIPLOMA_ENROLLMENTS_PERMISSION)
  @ApiOperation({ summary: 'Diploma students and requests (API-396)', description: 'Newest first, at most 500; each with its invoice state and `approvable`.' })
  @ApiOkResponse({ type: DiplomaEnrollmentListDto })
  list(@Query() query: ListDiplomaEnrollmentsQueryDto, @CurrentUser() caller: AuthPrincipal): Promise<DiplomaEnrollmentListDto> {
    return this.enrollments.list(query, caller);
  }

  @Post(':id/status')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(MANAGE_DIPLOMA_ENROLLMENTS_PERMISSION)
  @ApiOperation({
    summary: 'Approve, reject or withdraw (API-398)',
    description:
      'approve: a pending request whose invoice is paid — refused with `payment_required` before (D-R231); the due classes are enrolled. reject: a reason; the unpaid invoice is cancelled. ' +
      'withdraw: an active student leaves the batch classes; every record stays (D-R237).',
  })
  @ApiOkResponse({ type: DiplomaEnrollmentDto })
  @ApiBadRequestResponse({ description: 'rejection_reason_required | validation' })
  @ApiNotFoundResponse({ description: 'diploma_enrollment_not_found' })
  @ApiConflictResponse({ description: 'invalid_transition | payment_required | request_has_payments | batch_not_enrollable | batch_full' })
  act(@Param('id', UUID) id: string, @Body() body: DiplomaEnrollmentActionDto, @CurrentUser() caller: AuthPrincipal, @Req() req: Request): Promise<DiplomaEnrollmentDto> {
    return this.enrollments.act(id, body, caller, requestContext(req));
  }

  @Get(':id/transcript')
  @RequirePermissions()
  @ApiOperation({
    summary: 'The transcript of a diploma enrollment (API-404)',
    description: 'For the student, a linked guardian, the office and the teachers of the batch; anyone else 404. Computed from the final grades; never audited.',
  })
  @ApiOkResponse({ type: DiplomaTranscriptDto })
  @ApiNotFoundResponse({ description: 'diploma_enrollment_not_found' })
  transcript(@Param('id', UUID) id: string, @CurrentUser() caller: AuthPrincipal): Promise<DiplomaTranscriptDto> {
    return this.mine.transcript(id, caller);
  }
}

/** API-399..API-401 — the catalog of diplomas and joining a batch. */
@ApiTags('diplomas')
@ApiBearerAuth()
@Controller('catalog')
@ApiUnauthorizedResponse(UNAUTHORIZED)
@ApiForbiddenResponse({ type: AuthErrorDto, description: 'permission_denied | origin_forbidden' })
export class DiplomaCatalogController {
  constructor(
    private readonly mine: MyDiplomasService,
    private readonly enrollments: DiplomaEnrollmentsService,
  ) {}

  @Get('diplomas')
  @RequirePermissions(READ_DIPLOMAS_PERMISSION)
  @ApiOperation({ summary: 'Published diplomas with their open batches (API-399)' })
  @ApiOkResponse({ type: CatalogDiplomaListDto })
  list(@CurrentUser() caller: AuthPrincipal): Promise<CatalogDiplomaListDto> {
    return this.mine.catalog(caller);
  }

  @Get('diplomas/:id')
  @RequirePermissions(READ_DIPLOMAS_PERMISSION)
  @ApiOperation({ summary: 'One published diploma of the catalog (API-400)' })
  @ApiOkResponse({ type: CatalogDiplomaDto })
  @ApiNotFoundResponse({ description: 'diploma_not_found' })
  get(@Param('id', UUID) id: string, @CurrentUser() caller: AuthPrincipal): Promise<CatalogDiplomaDto> {
    return this.mine.catalogOne(id, caller);
  }

  @Post('diploma-batches/:id/enroll')
  @HttpCode(HttpStatus.CREATED)
  @RequirePermissions(SELF_ENROLL_PERMISSION)
  @ApiOperation({
    summary: 'Join a diploma batch (API-401)',
    description: 'No body. A free diploma: active at once. A paid diploma: a pending request with its invoice; the office approves it after payment (D-R231).',
  })
  @ApiCreatedResponse({ type: DiplomaEnrollmentDto })
  @ApiNotFoundResponse({ description: 'batch_not_found — no open batch of a published diploma with this id' })
  @ApiUnprocessableEntityResponse({ description: 'not_a_student' })
  @ApiConflictResponse({ description: 'batch_not_enrollable | already_enrolled | batch_full' })
  enroll(@Param('id', UUID) id: string, @CurrentUser() caller: AuthPrincipal, @Req() req: Request): Promise<DiplomaEnrollmentDto> {
    return this.enrollments.join(id, caller.id, 'self', caller, requestContext(req));
  }
}

/** API-402, API-403 — «My diplomas». */
@ApiTags('diplomas')
@ApiBearerAuth()
@Controller('me')
@ApiUnauthorizedResponse(UNAUTHORIZED)
export class MyDiplomasController {
  constructor(
    private readonly mine: MyDiplomasService,
    private readonly enrollments: DiplomaEnrollmentsService,
  ) {}

  @Get('diplomas')
  @RequirePermissions()
  @ApiOperation({
    summary: 'My diplomas (API-402)',
    description: 'The caller’s diploma enrollments with their courses, progress, grade and certificate; a guardian reads a linked child’s with `studentId` (read only).',
  })
  @ApiOkResponse({ type: MyDiplomasDto })
  @ApiForbiddenResponse({ type: AuthErrorDto, description: 'permission_denied — neither the `student` nor the `guardian` role' })
  list(@Query() query: MyDiplomasQueryDto, @CurrentUser() caller: AuthPrincipal): Promise<MyDiplomasDto> {
    this.mine.assertLearner(caller);
    return this.mine.mine(caller, query.studentId);
  }

  @Post('diploma-enrollments/:id/cancel')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions()
  @ApiOperation({ summary: 'Cancel my pending diploma request (API-403)', description: 'Its unpaid invoice is cancelled; refused once a payment was completed.' })
  @ApiOkResponse({ type: DiplomaEnrollmentDto })
  @ApiNotFoundResponse({ description: 'diploma_enrollment_not_found' })
  @ApiConflictResponse({ description: 'invalid_transition | request_has_payments' })
  cancel(@Param('id', UUID) id: string, @CurrentUser() caller: AuthPrincipal, @Req() req: Request): Promise<DiplomaEnrollmentDto> {
    return this.enrollments.cancelOwn(id, caller, requestContext(req));
  }
}
