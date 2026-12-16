import { Controller, Get, Param, ParseUUIDPipe, UseGuards } from '@nestjs/common';
import { ApiBadRequestResponse, ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiParam, ApiTags, ApiTooManyRequestsResponse } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { AuthThrottlerGuard } from '../auth/auth-throttler.guard.js';
import { AuthErrorDto } from '../auth/auth.dto.js';
import { Public } from '../auth/decorators.js';
import { PublicDiplomaDetailDto, PublicDiplomaListDto } from './public-diplomas.dto.js';
import { PublicDiplomasService } from './public-diplomas.service.js';

/** 60 reads per minute per IP — the public courses' limit (D-R138). */
const PUBLIC_READ_LIMIT = { login: { limit: 60, ttl: 60 * 1000 } };

/**
 * CH-0458 (D-R240) — the public diplomas beside the public courses (API-236/237): API-405 and API-406. `@Public()`,
 * rate limited per IP, and 404 `catalog_not_public` while the academy keeps its catalog to signed-in users. A visitor
 * signs in to join a batch (API-401).
 */
@ApiTags('diplomas')
@Controller('public/catalog')
@ApiTooManyRequestsResponse({ type: AuthErrorDto, description: 'rate_limited — 60 requests per minute per IP' })
export class PublicDiplomasController {
  constructor(private readonly diplomas: PublicDiplomasService) {}

  @Get('diplomas')
  @Public()
  @UseGuards(AuthThrottlerGuard)
  @Throttle(PUBLIC_READ_LIMIT)
  @ApiOperation({
    summary: 'Browse the published diplomas without signing in (API-405)',
    description:
      'Only while the academy opened its catalog to visitors (`settings.catalog.publicBrowsing` true — else 404 catalog_not_public). The published diplomas by code, ' +
      'each with its courses in order (and whether each course has a public page), its price (the diploma plan total in the academy currency; null for a free ' +
      'diploma or a plan that is not active), how many batches take enrollments now, whether one has a free seat and the earliest start day still to come. ' +
      'Never a teacher, a batch or class id or code, a count of students, or anything about the caller. No sign-in, 60 requests per minute per IP, no audit event.',
  })
  @ApiOkResponse({ type: PublicDiplomaListDto })
  @ApiNotFoundResponse({ type: AuthErrorDto, description: 'catalog_not_public' })
  list(): Promise<PublicDiplomaListDto> {
    return this.diplomas.list();
  }

  @Get('diplomas/:id')
  @Public()
  @UseGuards(AuthThrottlerGuard)
  @Throttle(PUBLIC_READ_LIMIT)
  @ApiOperation({
    summary: 'One published diploma without signing in (API-406)',
    description:
      'The card of API-405 plus the batches taking enrollments now (open or running) by start day: name, start day, state and whether a seat is left. ' +
      '404 catalog_not_public first, then 404 diploma_not_found for a diploma that does not exist or is not published. No sign-in, 60 requests per minute per IP.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ type: PublicDiplomaDetailDto })
  @ApiBadRequestResponse({ description: 'The id is not a UUID' })
  @ApiNotFoundResponse({ type: AuthErrorDto, description: 'catalog_not_public | diploma_not_found' })
  get(@Param('id', new ParseUUIDPipe()) id: string): Promise<PublicDiplomaDetailDto> {
    return this.diplomas.get(id);
  }
}
