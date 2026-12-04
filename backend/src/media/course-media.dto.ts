import { ApiProperty } from '@nestjs/swagger';
import { LESSON_MEDIA_CONTENT_TYPES } from './media.rules.js';
import type { LessonMediaFamily, LessonMediaType } from './media.rules.js';

/** API-370: a stored lesson file. `url` is what lesson content, attachments and the course cover keep. */
export class CourseMediaDto {
  @ApiProperty({ example: '0f1e2d3c4b5a69788796a5b4c3d2e1f0.mp3', description: '32 random hex characters and the extension of its type' })
  file: string;

  @ApiProperty({ example: '/api/media/0f1e2d3c4b5a69788796a5b4c3d2e1f0.mp3', description: 'Same-origin path of the file (API-371) — put it in the lesson’s url' })
  url: string;

  @ApiProperty({ enum: LESSON_MEDIA_CONTENT_TYPES })
  contentType: LessonMediaType;

  @ApiProperty({ enum: ['image', 'pdf', 'audio'] })
  family: LessonMediaFamily;

  @ApiProperty({ description: 'Stored size (a picture loses its metadata, so it can be smaller than the upload)' })
  bytes: number;

  @ApiProperty({ type: String, nullable: true, description: 'The uploader’s file name from X-File-Name, or null' })
  name: string | null;
}
