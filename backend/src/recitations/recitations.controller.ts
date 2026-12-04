import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Query, Req, Res, UseGuards } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiBody,
  ApiConflictResponse,
  ApiConsumes,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiHeader,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiPayloadTooLargeResponse,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
  ApiUnsupportedMediaTypeResponse,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { AuthThrottlerGuard } from '../auth/auth-throttler.guard.js';
import { AuthErrorDto } from '../auth/auth.dto.js';
import { requestContext } from '../auth/cookies.js';
import { CurrentUser, RequirePermissions } from '../auth/decorators.js';
import type { AuthPrincipal } from '../auth/principal.js';
import { parseByteRange } from '../media/media.rules.js';
import { ListClassRecitationsQueryDto, ListMyRecitationsQueryDto, MyItemRecitationsDto, RecitationDto, RecitationListDto, ReviewRecitationDto } from './recitations.dto.js';
import { recitationError } from './recitations.errors.js';
import { RECITATION_CONTENT_TYPES } from './recitations.rules.js';
import { RecitationsService } from './recitations.service.js';

/** 20 recordings per hour per (IP, user): a learner records again only after a review. */
const SUBMIT_LIMIT = { login: { limit: 20, ttl: 60 * 60 * 1000 } };

const LEARNER_ACCESS =
  'not_enrolled — no active or completed enrollment of the caller’s own in an open class of the course; level_not_open { itemId, opensOn } — the lesson’s level opens later (the MOD-20 rule of API-231)';

/**
 * TSK-094 — the learner's recorded recitation (D-R191..D-R195). No permission
 * key: the learner by their own enrollment, a guardian by the link to their
 * child (with the `guardian` role), a teacher by the class they teach (or
 * `classes.manage`) — anyone else 404.
 */
@ApiTags('recitations')
@ApiBearerAuth()
@Controller()
@ApiUnauthorizedResponse({ type: AuthErrorDto, description: 'unauthenticated | token_expired | token_invalid | session_invalid' })
export class RecitationsController {
  constructor(private readonly recitations: RecitationsService) {}

  @Get('me/learning/items/:itemId/recitations')
  @RequirePermissions()
  @ApiParam({ name: 'itemId', format: 'uuid' })
  @ApiOperation({
    summary: 'My recitations of a lesson (API-372)',
    description:
      'The caller’s own recitations of this lesson, newest first (at most three are kept), whether the lesson accepts one and why a new one cannot be sent now (`blocker`: not_accepted → not_active → pending). No audit event.',
  })
  @ApiOkResponse({ type: MyItemRecitationsDto })
  @ApiForbiddenResponse({ description: LEARNER_ACCESS })
  @ApiNotFoundResponse({ description: 'lesson_not_found' })
  mine(@Param('itemId', new ParseUUIDPipe()) itemId: string, @CurrentUser() caller: AuthPrincipal): Promise<MyItemRecitationsDto> {
    return this.recitations.mine(itemId, caller);
  }

  @Post('me/learning/items/:itemId/recitations')
  @HttpCode(HttpStatus.CREATED)
  @RequirePermissions()
  @UseGuards(AuthThrottlerGuard)
  @Throttle(SUBMIT_LIMIT)
  @ApiParam({ name: 'itemId', format: 'uuid' })
  @ApiConsumes(...RECITATION_CONTENT_TYPES)
  @ApiHeader({ name: 'X-Duration-Seconds', required: true, description: 'The recording’s length in seconds (1..300; a decimal is rounded up)' })
  @ApiBody({ description: 'The recording itself (not JSON, not multipart)', schema: { type: 'string', format: 'binary' } })
  @ApiOperation({
    summary: 'Send my recitation of a lesson (API-373)',
    description:
      'The body IS the recording: WebM, Ogg, MP4 (M4A), MP3 or WAV audio, at most 10 MiB and five minutes; the type is checked from the bytes. Only through an `active` enrollment, for a lesson that accepts recitations, and while no earlier recitation of this lesson waits for review. ' +
      'Only the newest three recitations of the lesson are kept — older ones are deleted with their audio. One `recitations.submitted` event; the teachers of the class are notified (`recitation.submitted`). 20 per hour per (IP, user).',
  })
  @ApiCreatedResponse({ type: RecitationDto })
  @ApiBadRequestResponse({ description: 'recitation_invalid { reason: empty | type_mismatch | duration }' })
  @ApiForbiddenResponse({ description: `${LEARNER_ACCESS}; origin_forbidden` })
  @ApiNotFoundResponse({ description: 'lesson_not_found' })
  @ApiConflictResponse({ description: 'recitation_not_accepted; recitation_not_active; recitation_pending { recitationId }' })
  @ApiPayloadTooLargeResponse({ description: 'recitation_too_large { maxBytes }' })
  @ApiUnsupportedMediaTypeResponse({ description: 'recitation_type_unsupported { contentTypes }' })
  @ApiTooManyRequestsResponse({ type: AuthErrorDto, description: 'rate_limited' })
  submit(@Param('itemId', new ParseUUIDPipe()) itemId: string, @Req() req: Request, @CurrentUser() caller: AuthPrincipal): Promise<RecitationDto> {
    const contentType = req.headers['content-type'];
    const duration = req.headers['x-duration-seconds'];
    return this.recitations.submit(
      itemId,
      typeof contentType === 'string' ? contentType : undefined,
      req.body as unknown,
      typeof duration === 'string' ? duration : undefined,
      caller,
      requestContext(req),
    );
  }

  @Get('me/recitations')
  @RequirePermissions()
  @ApiOperation({
    summary: 'My recitations and my children’s (API-377)',
    description:
      'The caller’s own recitations (`relation: self`) and, while the caller holds the `guardian` role, those of their linked, not soft-deleted children (`relation: child`, read only). Newest first, at most 200, with the lesson, the class and the teacher’s review. No audit event.',
  })
  @ApiOkResponse({ type: RecitationListDto })
  myList(@Query() query: ListMyRecitationsQueryDto, @CurrentUser() caller: AuthPrincipal): Promise<RecitationListDto> {
    return this.recitations.myList(query, caller);
  }

  @Get('classes/:id/recitations')
  @RequirePermissions()
  @ApiParam({ name: 'id', format: 'uuid', description: 'Class id' })
  @ApiOperation({
    summary: 'The recitations sent in a class (API-374)',
    description: 'For the teachers of the class, or `classes.manage`. Newest first, at most 200; `pendingCount` counts those waiting for review. No audit event.',
  })
  @ApiOkResponse({ type: RecitationListDto })
  @ApiNotFoundResponse({ description: 'class_not_found — no such class, or not one the caller teaches' })
  ofClass(@Param('id', new ParseUUIDPipe()) classId: string, @Query() query: ListClassRecitationsQueryDto, @CurrentUser() caller: AuthPrincipal): Promise<RecitationListDto> {
    return this.recitations.ofClass(classId, query, caller);
  }

  @Post('recitations/:id/review')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions()
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOperation({
    summary: 'Rate or return a recitation (API-375)',
    description:
      '`review` with a rating (excellent | very_good | good | needs_redo) and an optional comment, or `return` with a required comment — the learner may then record again. A teacher of the class or `classes.manage`; only a recitation waiting for review. ' +
      'The rating is feedback, never a grade. One `recitations.reviewed` or `recitations.returned` event (never the comment); the learner and their guardians are notified.',
  })
  @ApiOkResponse({ type: RecitationDto })
  @ApiBadRequestResponse({ description: 'Validation failed; recitation_review_invalid { problem: rating_required | rating_not_allowed | comment_required }' })
  @ApiForbiddenResponse({ type: AuthErrorDto, description: 'origin_forbidden' })
  @ApiNotFoundResponse({ description: 'recitation_not_found' })
  @ApiConflictResponse({ description: 'recitation_not_pending { status }' })
  review(@Param('id', new ParseUUIDPipe()) id: string, @Body() body: ReviewRecitationDto, @Req() req: Request, @CurrentUser() caller: AuthPrincipal): Promise<RecitationDto> {
    return this.recitations.review(id, body, caller, requestContext(req));
  }

  @Get('recitations/:id/audio')
  @RequirePermissions()
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOperation({
    summary: 'Play a recitation (API-376)',
    description:
      'The recording, for its learner, their guardian (with the `guardian` role), the teachers of the class and `classes.manage` — anyone else 404. `Cache-Control: private, no-store`, `Accept-Ranges: bytes`, one `Range` answered 206. The page fetches it with its bearer token and plays a local copy. No audit event.',
  })
  @ApiOkResponse({ description: 'The recording', schema: { type: 'string', format: 'binary' } })
  @ApiNotFoundResponse({ description: 'recitation_not_found' })
  async audio(@Param('id', new ParseUUIDPipe()) id: string, @Req() req: Request, @Res() res: Response, @CurrentUser() caller: AuthPrincipal): Promise<void> {
    const head = await this.recitations.audioHead(id, caller);
    res.set({
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      'Cross-Origin-Resource-Policy': 'same-origin',
      'Accept-Ranges': 'bytes',
      'Content-Type': head.contentType,
      'Content-Disposition': 'inline',
    });
    const range = parseByteRange(req.headers.range, head.bytes);
    if (range === 'unsatisfiable') {
      res.set('Content-Range', `bytes */${head.bytes}`);
      throw recitationError.rangeInvalid(head.bytes);
    }
    const bytes = await this.recitations.audioBytes(head.id, range, head.bytes);
    if (range) res.status(206).set('Content-Range', `bytes ${range.start}-${range.end}/${head.bytes}`);
    else res.status(200);
    res.set('Content-Length', String(bytes.length)).end(bytes);
  }
}
