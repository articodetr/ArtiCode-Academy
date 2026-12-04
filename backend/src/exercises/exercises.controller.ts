import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Put, Req } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
  ApiUnauthorizedResponse,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import type { Request } from 'express';
import { AuthErrorDto } from '../auth/auth.dto.js';
import { requestContext } from '../auth/cookies.js';
import { CurrentUser, RequirePermissions } from '../auth/decorators.js';
import type { AuthPrincipal } from '../auth/principal.js';
import { READ_ENROLLMENTS_PERMISSION } from '../classes/classes.policy.js';
import { CheckExerciseDto, ClassExerciseResultsDto, ExerciseCheckResultDto, LessonBlocksDto, ReplaceLessonBlocksDto } from './exercises.dto.js';
import { ExercisesService } from './exercises.service.js';

const UNAUTHORIZED = { type: AuthErrorDto, description: 'unauthenticated | token_expired | token_invalid | session_invalid' };

/**
 * TSK-089 (local, provisional — roadmap §4u) — a lesson's elements and exercises for the curriculum's authors. No key
 * at the guard: `courses.manage`, or the teacher of the school subject whose course this is (checked in the service).
 */
@ApiTags('learning')
@ApiBearerAuth()
@Controller('courses/:id/curriculum')
@RequirePermissions()
@ApiParam({ name: 'id', format: 'uuid', description: 'Course id' })
@ApiUnauthorizedResponse(UNAUTHORIZED)
export class ExercisesController {
  constructor(private readonly exercises: ExercisesService) {}

  @Get('items/:itemId/blocks')
  @ApiParam({ name: 'itemId', format: 'uuid', description: 'Lesson (syllabus item) id of this course' })
  @ApiOperation({
    summary: 'The elements and exercises of a lesson (API-377)',
    description:
      'In order: media elements with their content and exercises with their settings, the bank question WITH its key (when the caller sees its bank), the learner’s view of it (`presented`, opaque keys for ordering/matching) and the attempts made. ' +
      'Readable by the curriculum’s authors and by a teacher of a class of the course (`canManage: false`); anyone else 404.',
  })
  @ApiOkResponse({ type: LessonBlocksDto })
  @ApiNotFoundResponse({ description: 'course_not_found | lesson_not_found { itemId }' })
  list(@Param('id', ParseUUIDPipe) id: string, @Param('itemId', ParseUUIDPipe) itemId: string, @CurrentUser() caller: AuthPrincipal): Promise<LessonBlocksDto> {
    return this.exercises.list(id, itemId, caller);
  }

  @Put('items/:itemId/blocks')
  @ApiParam({ name: 'itemId', format: 'uuid', description: 'Lesson (syllabus item) id of this course' })
  @ApiOperation({
    summary: 'Replace the elements of a lesson (API-378)',
    description:
      'The complete, ordered list `blocks [{ id?, kind, title?, content?, questionId?, points?, isRequired?, attemptsAllowed?, revealAnswer? }]` (at most 30). A media element carries content of its kind; an exercise names a bank question ' +
      '(a NEW link needs a `ready` question of a bank the caller sees) and may set its points (default: the question’s), whether it is required, 1..20 attempts or unlimited, and when the answer shows. ' +
      'An exercise learners answered is not removed and keeps its question. One `courses.curriculum.blocks.changed { code, itemId, blocks, exercises, added, updated, removed }` event when the list differs.',
  })
  @ApiOkResponse({ type: LessonBlocksDto })
  @ApiBadRequestResponse({ description: 'Validation failed | blocks_invalid { problems, unknownIds, duplicateIds }' })
  @ApiForbiddenResponse({ type: AuthErrorDto, description: 'permission_denied — `courses.manage`, or teaching the school subject whose course this is; origin_forbidden' })
  @ApiNotFoundResponse({ description: 'course_not_found | lesson_not_found { itemId }' })
  @ApiConflictResponse({ description: 'exercise_has_attempts { blockIds }' })
  @ApiUnprocessableEntityResponse({ description: 'question_not_available { questionIds }' })
  replace(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('itemId', ParseUUIDPipe) itemId: string,
    @Body() body: ReplaceLessonBlocksDto,
    @CurrentUser() caller: AuthPrincipal,
    @Req() req: Request,
  ): Promise<LessonBlocksDto> {
    return this.exercises.replace(id, itemId, body.blocks, caller, requestContext(req));
  }

  @Post('exercises/check')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Check an answer to a question, as a learner would (API-379)',
    description: 'For the author’s preview: grades `response` against a question of a bank the caller sees and answers the key — nothing is stored, no event.',
  })
  @ApiOkResponse({ type: ExerciseCheckResultDto })
  @ApiBadRequestResponse({ description: 'Validation failed | exercise_response_invalid { problem }' })
  @ApiForbiddenResponse({ type: AuthErrorDto, description: 'permission_denied | origin_forbidden' })
  @ApiNotFoundResponse({ description: 'course_not_found | question_not_found { questionId }' })
  check(@Param('id', ParseUUIDPipe) id: string, @Body() body: CheckExerciseDto, @CurrentUser() caller: AuthPrincipal): Promise<ExerciseCheckResultDto> {
    return this.exercises.check(id, body, caller);
  }
}

/** TSK-089 (local) — how a class answered the exercises of its course (API-381); read as the roster is read. */
@ApiTags('learning')
@ApiBearerAuth()
@Controller()
@ApiUnauthorizedResponse(UNAUTHORIZED)
export class ClassExercisesController {
  constructor(private readonly exercises: ExercisesService) {}

  @Get('classes/:id/exercise-results')
  @RequirePermissions(READ_ENROLLMENTS_PERMISSION)
  @ApiParam({ name: 'id', format: 'uuid', description: 'The class' })
  @ApiOperation({
    summary: 'The exercise results of a class (API-381)',
    description:
      'Every exercise of the course’s published lessons in curriculum order with how many of the class’s active/completed students answered it, answered it correctly (the pass rate, floored) and the attempts, ' +
      'and one row per student with the exercises answered, correct, their points and the required ones still pending. Readable by holders of `enrollments.manage` and by the teachers of the class; anyone else 404. Read-only, no event.',
  })
  @ApiOkResponse({ type: ClassExerciseResultsDto })
  @ApiNotFoundResponse({ description: 'class_not_found' })
  @ApiForbiddenResponse({ type: AuthErrorDto, description: 'permission_denied — `enrollments.read`' })
  results(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() caller: AuthPrincipal): Promise<ClassExerciseResultsDto> {
    return this.exercises.classResults(id, caller);
  }
}
