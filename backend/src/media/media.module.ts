import { Module } from '@nestjs/common';
import { CourseMediaController } from './course-media.controller.js';
import { CourseMediaService } from './course-media.service.js';

/** TSK-092 — lesson files: API-370 (upload) and API-371 (public read). */
@Module({
  controllers: [CourseMediaController],
  providers: [CourseMediaService],
  exports: [CourseMediaService],
})
export class MediaModule {}
