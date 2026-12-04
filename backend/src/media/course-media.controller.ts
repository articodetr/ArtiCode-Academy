import { Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Req, Res } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiHeader,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiPayloadTooLargeResponse,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiUnauthorizedResponse,
  ApiUnsupportedMediaTypeResponse,
} from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { AuthErrorDto } from '../auth/auth.dto.js';
import { requestContext } from '../auth/cookies.js';
import { CurrentUser, Public, RequirePermissions } from '../auth/decorators.js';
import type { AuthPrincipal } from '../auth/principal.js';
import { CourseMediaDto } from './course-media.dto.js';
import { CourseMediaService } from './course-media.service.js';
import { mediaError } from './media.errors.js';
import { LESSON_MEDIA_CONTENT_TYPES, parseByteRange, uploadedFileName } from './media.rules.js';

/** A stored name never changes its bytes (a new upload is a new name): cache it for a year. */
const MEDIA_CACHE_CONTROL = 'public, max-age=31536000, immutable';

/**
 * TSK-092 — lesson files. API-370 uploads a file for a course (the request
 * body IS the file); API-371 serves it to anyone who has its unguessable name,
 * like a lesson's outside link (the protection of a lesson is who can open the
 * lesson, not the file — MOD-20).
 */
@ApiTags('courses')
@Controller()
export class CourseMediaController {
  constructor(private readonly media: CourseMediaService) {}

  @Post('courses/:id/media')
  @HttpCode(HttpStatus.CREATED)
  @ApiBearerAuth()
  @RequirePermissions()
  @ApiParam({ name: 'id', format: 'uuid', description: 'Course id' })
  @ApiConsumes(...LESSON_MEDIA_CONTENT_TYPES)
  @ApiHeader({ name: 'X-File-Name', required: false, description: 'The file’s own name, percent-encoded (encodeURIComponent) — kept for display and downloads only' })
  @ApiBody({ description: 'The file itself (not JSON, not multipart)', schema: { type: 'string', format: 'binary' } })
  @ApiOperation({
    summary: 'Upload a lesson file (API-370)',
    description:
      'A picture (PNG, JPEG, WebP — at most 5 MiB, metadata removed, at most 8000 px a side), a PDF or an audio file (MP3, M4A, OGG, WAV, WebM — at most 20 MiB) for the lessons, attachments ' +
      'or cover of this course. Video is not uploaded: use a YouTube, Vimeo or https link. The type is decided from the bytes and must equal the Content-Type. Who may write the course’s ' +
      'lessons may upload (`courses.manage`, or the teacher of the school subject of this course). Every uploaded file of the academy together stays under 700 MiB. ' +
      'One `courses.media.uploaded { code, file, contentType, bytes }` event. Files of the course that are more than a day old and that no lesson and no cover names are deleted first.',
  })
  @ApiCreatedResponse({ type: CourseMediaDto })
  @ApiBadRequestResponse({ description: 'media_invalid { reason: empty | type_mismatch | corrupt | dimensions }' })
  @ApiUnauthorizedResponse({ type: AuthErrorDto })
  @ApiForbiddenResponse({ type: AuthErrorDto, description: 'permission_denied — `courses.manage`, or teaching the school subject of this course; origin_forbidden' })
  @ApiNotFoundResponse({ description: 'course_not_found' })
  @ApiPayloadTooLargeResponse({ description: 'media_too_large { contentType, maxBytes }; media_quota_exceeded { usedBytes, maxBytes }' })
  @ApiUnsupportedMediaTypeResponse({ description: 'media_type_unsupported { contentTypes }' })
  @ApiServiceUnavailableResponse({ description: 'media_storage_unavailable' })
  upload(@Param('id', new ParseUUIDPipe()) courseId: string, @Req() req: Request, @CurrentUser() caller: AuthPrincipal): Promise<CourseMediaDto> {
    const contentType = req.headers['content-type'];
    return this.media.upload(courseId, typeof contentType === 'string' ? contentType : undefined, req.body as unknown, uploadedFileName(req.headers['x-file-name']), caller, requestContext(req));
  }

  @Get('media/:file')
  @Public()
  @ApiParam({ name: 'file', description: 'The stored name from API-370', example: '0f1e2d3c4b5a69788796a5b4c3d2e1f0.mp3' })
  @ApiOperation({
    summary: 'Read a lesson file (API-371, public)',
    description:
      'No sign-in and no audit event: the name is unguessable. The bytes with the stored Content-Type, `Cache-Control: public, max-age=31536000, immutable`, a strong ETag (an If-None-Match ' +
      'that matches is 304), `Accept-Ranges: bytes` and one `Range: bytes=…` answered 206 (seeking in an audio file); `X-Content-Type-Options: nosniff`; `Content-Disposition: inline` with the ' +
      'original name. HEAD answers the headers without the bytes.',
  })
  @ApiOkResponse({ description: 'The file', schema: { type: 'string', format: 'binary' } })
  @ApiNotFoundResponse({ description: 'media_not_found' })
  async read(@Param('file') file: string, @Req() req: Request, @Res() res: Response): Promise<void> {
    const head = await this.media.head(file);
    const headers: Record<string, string> = {
      'Cache-Control': MEDIA_CACHE_CONTROL,
      'X-Content-Type-Options': 'nosniff',
      'Cross-Origin-Resource-Policy': 'same-site',
      'Accept-Ranges': 'bytes',
      ETag: head.etag,
    };
    res.set(headers);
    if (req.fresh) {
      res.status(304).end();
      return;
    }
    res.set({ 'Content-Type': head.contentType, 'Content-Disposition': contentDisposition(head.originalName) });
    const range = parseByteRange(req.headers.range, head.bytes);
    if (range === 'unsatisfiable') {
      res.set('Content-Range', `bytes */${head.bytes}`);
      throw mediaError.rangeInvalid(head.bytes);
    }
    if (req.method === 'HEAD') {
      res.set('Content-Length', String(head.bytes)).status(200).end();
      return;
    }
    const bytes = await this.media.read(head.file, range, head.bytes);
    if (range) res.status(206).set('Content-Range', `bytes ${range.start}-${range.end}/${head.bytes}`);
    else res.status(200);
    res.set('Content-Length', String(bytes.length)).end(bytes);
  }
}

/** `inline`, with the original name in RFC 6266 form (an ASCII fallback and the UTF-8 name). */
export function contentDisposition(name: string | null): string {
  if (!name) return 'inline';
  const fallback = name.replace(/[^\x20-\x7e]|["\\]/g, '_');
  return `inline; filename="${fallback}"; filename*=UTF-8''${encodeURIComponent(name)}`;
}
