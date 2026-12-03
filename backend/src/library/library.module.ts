import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { LessonBooksController, LibraryController } from './library.controller.js';
import { LessonBooksService } from './lesson-books.service.js';
import { LibraryCatalogService } from './library-catalog.service.js';
import { LibraryService } from './library.service.js';

/**
 * MOD-22 — the curriculum library (phase 1 of the owner's spec of 2026-12-03): a central list of textbooks linked to
 * subjects × grades (× a section), imported from approved sources or added by hand, reviewed and published by the
 * office, and the books each lesson is taught from. The curriculum (API-226) and the learner's lesson (API-231) read
 * the lesson's books through library.read.ts. PrismaModule is global.
 */
@Module({
  imports: [AuditModule],
  controllers: [LibraryController, LessonBooksController],
  providers: [LibraryService, LibraryCatalogService, LessonBooksService],
})
export class LibraryModule {}
