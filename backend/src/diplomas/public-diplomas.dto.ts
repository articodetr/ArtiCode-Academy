// TSK-098 follow-up (CH-0458, D-R240) — the public diplomas: the published diplomas a visitor who is not signed in may
// browse while the academy opens its catalog to visitors (`settings.catalog.publicBrowsing`), beside the public courses
// (API-236/237). API-405 (list) and API-406 (one diploma). Nothing about a caller, no teacher name, no batch or class
// id or code, no enrollment count — a batch says only its name, its start day and whether it has a free seat.
import { ApiProperty } from '@nestjs/swagger';
import type { LocalizedText } from '../authorization/localized-text.js';
import { COURSE_PRICINGS } from '../courses/courses.dto.js';
import type { CoursePricing } from '../courses/courses.dto.js';
import { LocalizedTextDto } from '../roles/roles.dto.js';

export class PublicDiplomaPriceDto {
  @ApiProperty({ type: Number, example: 1200, description: 'The total of the diploma plan' })
  amount: number;

  @ApiProperty({ example: 'SAR', description: 'The academy currency (D15)' })
  currency: string;
}

export class PublicDiplomaCourseDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty()
  code: string;

  @ApiProperty({ type: () => LocalizedTextDto })
  name: LocalizedText;

  @ApiProperty({ type: String, nullable: true })
  coverImageUrl: string | null;

  @ApiProperty({ type: 'integer', description: 'Its place in the diploma, from 1' })
  position: number;

  @ApiProperty({ type: 'integer', description: 'Published lessons of its curriculum' })
  lessonCount: number;

  @ApiProperty({ type: () => LocalizedTextDto, nullable: true })
  description: LocalizedText | null;

  @ApiProperty({ type: Number, nullable: true })
  durationHours: number | null;

  @ApiProperty({ description: 'The course is published — its public page (API-237) exists; false = listed without a link' })
  published: boolean;
}

export class PublicDiplomaBatchDto {
  @ApiProperty()
  name: string;

  @ApiProperty({ example: '2026-12-24', description: 'YYYY-MM-DD' })
  startsOn: string;

  @ApiProperty({ enum: ['open', 'running'] })
  status: 'open' | 'running';

  @ApiProperty({ description: 'A seat is left (a batch without a limit always has one)' })
  hasFreeSeat: boolean;
}

export class PublicDiplomaDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty()
  code: string;

  @ApiProperty({ type: () => LocalizedTextDto })
  name: LocalizedText;

  @ApiProperty({ type: () => LocalizedTextDto, nullable: true })
  description: LocalizedText | null;

  @ApiProperty({ type: String, nullable: true })
  coverImageUrl: string | null;

  @ApiProperty({ description: 'true = the courses are studied in their order' })
  sequential: boolean;

  @ApiProperty({ enum: COURSE_PRICINGS, description: 'free = no diploma plan; paid = a plan is set (its price may still be unavailable — `price` null)' })
  pricing: CoursePricing;

  @ApiProperty({ type: PublicDiplomaPriceDto, nullable: true, description: 'Null for a free diploma, or a paid one whose plan is not active now' })
  price: PublicDiplomaPriceDto | null;

  @ApiProperty({ type: [PublicDiplomaCourseDto], description: 'Its courses in their order' })
  courses: PublicDiplomaCourseDto[];

  @ApiProperty({ type: 'integer', description: 'Batches taking enrollments now (open or running)' })
  openBatches: number;

  @ApiProperty({ description: 'One of those batches has a free seat AND the diploma can be priced (free, or its plan is active) — the courses\' rule' })
  hasFreeSeat: boolean;

  @ApiProperty({ type: String, nullable: true, example: '2026-12-24', description: 'The earliest start day of those batches that has not passed yet (academy zone); null = none' })
  nextStartsOn: string | null;
}

export class PublicDiplomaListDto {
  @ApiProperty({ type: [PublicDiplomaDto], description: 'The published diplomas by code' })
  items: PublicDiplomaDto[];
}

export class PublicDiplomaDetailDto extends PublicDiplomaDto {
  @ApiProperty({ type: [PublicDiplomaBatchDto], description: 'The batches taking enrollments now, by start day' })
  batches: PublicDiplomaBatchDto[];
}
