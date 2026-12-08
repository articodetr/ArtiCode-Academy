import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Query, Req } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiForbiddenResponse,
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
import { MANAGE_SCHOOL_PERMISSION, MANAGE_SCHOOL_STUDENTS_PERMISSION, READ_SCHOOL_RESULTS_PERMISSION } from './school.policy.js';
import {
  CloseSchoolYearDto,
  ListWaitingQueryDto,
  PromoteResultDto,
  PromoteSectionStudentsDto,
  TranscriptDto,
  WaitingListDto,
  WaitingMemberDto,
  YearCloseResultDto,
  YearPreviewDto,
} from './school-years.dto.js';
import { SchoolYearsService } from './school-years.service.js';

const UNAUTHORIZED = { type: AuthErrorDto, description: 'unauthenticated | token_expired | token_invalid | session_invalid' };

/** TSK-097 (API-378..382) — closing a section's year, promotions and activations. */
@ApiTags('school')
@ApiBearerAuth()
@Controller('school')
@RequirePermissions(MANAGE_SCHOOL_PERMISSION, MANAGE_SCHOOL_STUDENTS_PERMISSION)
@ApiUnauthorizedResponse(UNAUTHORIZED)
@ApiForbiddenResponse({ type: AuthErrorDto, description: 'permission_denied — `classes.manage` and `enrollments.manage` (and `grades.read_all` to preview or close a year); origin_forbidden' })
export class SchoolYearsController {
  constructor(private readonly years: SchoolYearsService) {}

  @Get('sections/:id/year')
  @RequirePermissions(MANAGE_SCHOOL_PERMISSION, MANAGE_SCHOOL_STUDENTS_PERMISSION, READ_SCHOOL_RESULTS_PERMISSION)
  @ApiOperation({
    summary: 'Preview closing the section’s year',
    description:
      'Each current student with the subjects’ final grades, the average and whether they passed every taught subject (preselected for promotion); the next grade, its same-named section and its fee plan; ' +
      '`blocker` = section_without_subjects | next_section_missing; a suggested year name and the names already used. Read only, never audited.',
  })
  @ApiOkResponse({ type: YearPreviewDto })
  @ApiNotFoundResponse({ description: 'section_not_found' })
  preview(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() caller: AuthPrincipal): Promise<YearPreviewDto> {
    return this.years.preview(id, caller);
  }

  @Post('sections/:id/year/close')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(MANAGE_SCHOOL_PERMISSION, MANAGE_SCHOOL_STUDENTS_PERMISSION, READ_SCHOOL_RESULTS_PERMISSION)
  @ApiOperation({
    summary: 'Close the section’s year',
    description:
      'In one transaction: a frozen record per current student, each subject’s class of the year completed and kept, a fresh class on the same course with the same lead teacher; ' +
      'the `promote` students leave for the same-named section of the next grade WAITING for activation, with an invoice from that grade’s fee plan; the others repeat and join the new classes; ' +
      'in the last grade the `promote` students are marked completed and stay. One `school.year.closed` event; `school.promoted` notifications.',
  })
  @ApiOkResponse({ type: YearCloseResultDto })
  @ApiBadRequestResponse({ description: 'validation' })
  @ApiNotFoundResponse({ description: 'section_not_found' })
  @ApiConflictResponse({ description: 'year_name_taken | section_without_subjects' })
  @ApiUnprocessableEntityResponse({ description: 'next_section_missing { gradeId, sectionName } | student_not_in_section { studentIds }' })
  close(@Param('id', ParseUUIDPipe) id: string, @Body() body: CloseSchoolYearDto, @CurrentUser() caller: AuthPrincipal, @Req() req: Request): Promise<YearCloseResultDto> {
    return this.years.close(id, body, caller, requestContext(req));
  }

  @Post('sections/:id/promote')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Promote current students by hand',
    description:
      'Withdraws them from the section’s classes (records stay) and moves them WAITING to the same-named section of the next grade, with an invoice from its fee plan — one `school.students.promoted` event.',
  })
  @ApiOkResponse({ type: PromoteResultDto })
  @ApiNotFoundResponse({ description: 'section_not_found' })
  @ApiUnprocessableEntityResponse({ description: 'last_grade | next_section_missing | student_not_in_section' })
  promote(@Param('id', ParseUUIDPipe) id: string, @Body() body: PromoteSectionStudentsDto, @CurrentUser() caller: AuthPrincipal, @Req() req: Request): Promise<PromoteResultDto> {
    return this.years.promote(id, body, caller, requestContext(req));
  }

  @Get('waiting')
  @ApiOperation({ summary: 'Students waiting for activation', description: 'Every open waiting membership with its section and its invoice’s payment state; `sectionId` narrows. Read only.' })
  @ApiOkResponse({ type: WaitingListDto })
  waiting(@Query() query: ListWaitingQueryDto, @CurrentUser() caller: AuthPrincipal): Promise<WaitingListDto> {
    return this.years.waiting(query, caller);
  }

  @Post('memberships/:id/activate')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Activate a waiting student',
    description: 'Refused while the promotion’s invoice has a balance; then active in the section and enrolled in its taught classes — one `school.students.activated` event, a `school.activated` notification.',
  })
  @ApiOkResponse({ type: WaitingMemberDto })
  @ApiNotFoundResponse({ description: 'membership_not_found' })
  @ApiConflictResponse({ description: 'membership_not_waiting | payment_required { invoiceId, paymentState, total, paid, balance } | unit_not_active' })
  @ApiUnprocessableEntityResponse({ description: 'user_not_eligible | not_a_student' })
  activate(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() caller: AuthPrincipal, @Req() req: Request): Promise<WaitingMemberDto> {
    return this.years.activate(id, caller, requestContext(req));
  }
}

/** TSK-097 (API-383) — a student's transcript; no key at the guard, the service decides who reads it. */
@ApiTags('school')
@ApiBearerAuth()
@Controller('school/students/:id/transcript')
@ApiUnauthorizedResponse(UNAUTHORIZED)
export class SchoolTranscriptController {
  constructor(private readonly years: SchoolYearsService) {}

  @Get()
  @RequirePermissions()
  @ApiOperation({
    summary: 'A student’s transcript',
    description:
      'The closed years from their frozen records (newest first) and the year in progress. Read by the student, a linked guardian (holding the `guardian` role), the office (`classes.manage` + `grades.read_all`) ' +
      'and a teacher who teaches them now; anyone else — 404. Read only, never audited.',
  })
  @ApiOkResponse({ type: TranscriptDto })
  @ApiNotFoundResponse({ description: 'student_not_found' })
  transcript(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() caller: AuthPrincipal): Promise<TranscriptDto> {
    return this.years.transcript(id, caller);
  }
}
