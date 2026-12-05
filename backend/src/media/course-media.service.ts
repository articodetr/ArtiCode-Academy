// Lesson files (TSK-092): uploading a file for a course (API-370) and serving
// it (API-371). The bytes live in `media_files` (one row per stored name, with
// the course, the uploader and the original name), like the homepage pictures
// (CH-0412): a Render web service has no persistent disk, and every database
// backup carries the files.
//
// Who may upload: whoever may write the course's lessons — `courses.manage`,
// or the teacher of the school subject whose hidden course this is
// (teachesSchoolCourse — the API-227/228 rule). The course row is read
// first (404), then the author rule (403), then the bytes.
//
// A file nobody references is not kept: every upload first deletes the
// course's files older than LESSON_MEDIA_ORPHAN_AGE_MS that neither a lesson
// (content or resources), a lesson element (TSK-089 — learning_item_blocks)
// nor the course cover names — an upload whose lesson
// was never saved, or content replaced since. Deleting a course deletes its
// files (ON DELETE CASCADE).
import { HttpException, Injectable, Logger } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { inspectImage } from '../academy/homepage-images.media.js';
import { AuditService } from '../audit/audit.service.js';
import { authError } from '../auth/auth.errors.js';
import type { AuthPrincipal, RequestContext } from '../auth/principal.js';
import { coursesError } from '../courses/courses.errors.js';
import { canManageCourses, MANAGE_COURSES_PERMISSION } from '../courses/courses.policy.js';
import { COURSES_ENTITY_TYPE } from '../courses/courses.service.js';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { teachesSchoolCourse } from '../school/school.access.js';
import type { CourseMediaDto } from './course-media.dto.js';
import { mediaError } from './media.errors.js';
import {
  bytesMatchType,
  LESSON_MEDIA_CONTENT_TYPES,
  LESSON_MEDIA_FILE_PATTERN,
  LESSON_MEDIA_ORPHAN_AGE_MS,
  LESSON_MEDIA_TYPES,
  lessonMediaTypeOf,
  MEDIA_TOTAL_MAX_BYTES,
  ownMediaPath,
  referencedMediaFiles,
} from './media.rules.js';
import type { ByteRange, LessonMediaType } from './media.rules.js';

export const COURSE_MEDIA_UPLOADED_ACTION = 'courses.media.uploaded';

/** The largest picture side a lesson picture may have (the homepage limit), and its pixel count. */
const IMAGE_MAX_SIDE = 8000;
const IMAGE_MAX_PIXELS = 40_000_000;

export interface StoredMediaHead {
  file: string;
  contentType: string;
  bytes: number;
  originalName: string | null;
  /** A strong ETag: the name never changes its bytes (a new upload is a new name). */
  etag: string;
}

@Injectable()
export class CourseMediaService {
  private readonly logger = new Logger(CourseMediaService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async upload(
    courseId: string,
    contentTypeHeader: string | undefined,
    body: unknown,
    originalName: string | null,
    caller: AuthPrincipal,
    ctx: RequestContext,
  ): Promise<CourseMediaDto> {
    const course = await this.prisma.db.course.findUnique({ where: { id: courseId }, select: { id: true, code: true } });
    if (!course) throw coursesError.courseNotFound(courseId);
    if (!canManageCourses(caller.permissions) && !(await teachesSchoolCourse(this.prisma.db, caller.id, courseId))) {
      throw authError.permissionDenied([MANAGE_COURSES_PERMISSION]);
    }

    const type = lessonMediaTypeOf(contentTypeHeader);
    if (type === null) throw mediaError.typeUnsupported(LESSON_MEDIA_CONTENT_TYPES);
    // The raw parser left a Buffer only for an accepted type with a bearer token; anything else is no file.
    if (!Buffer.isBuffer(body) || body.length === 0) throw mediaError.invalid('empty');
    const rule = LESSON_MEDIA_TYPES[type];
    if (body.length > rule.maxBytes) throw mediaError.tooLarge(type, rule.maxBytes);
    const bytes = this.verified(body, type);

    await this.sweepOrphans(courseId);

    const file = `${randomBytes(16).toString('hex')}.${rule.extension}`;
    try {
      await this.prisma.db.$transaction(async (tx) => {
        // One upload at a time per academy for the total: the advisory lock serialises the sum and the insert.
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('articode.media_files.quota'))`;
        const used = await tx.mediaFile.aggregate({ _sum: { bytes: true } });
        const usedBytes = used._sum.bytes ?? 0;
        if (usedBytes + bytes.length > MEDIA_TOTAL_MAX_BYTES) throw mediaError.quotaExceeded(usedBytes, MEDIA_TOTAL_MAX_BYTES);
        await tx.mediaFile.create({
          data: { file, contentType: type, bytes: bytes.length, data: new Uint8Array(bytes), courseId, uploadedBy: caller.id, originalName },
          select: { file: true },
        });
        await this.audit.record(
          {
            action: COURSE_MEDIA_UPLOADED_ACTION,
            actorUserId: caller.id,
            entityType: COURSES_ENTITY_TYPE,
            entityId: courseId,
            metadata: { code: course.code, file, contentType: type, bytes: bytes.length },
            ...ctx,
          },
          tx,
        );
      });
    } catch (error) {
      if (error instanceof HttpException) throw error;
      this.logger.warn(`could not store the lesson file ${file} (${errorCode(error)})`);
      throw mediaError.storageUnavailable();
    }
    return { file, url: ownMediaPath(file), contentType: type, family: rule.family, bytes: bytes.length, name: originalName };
  }

  /** The bytes to store, or 400 media_invalid. A picture loses its metadata (never re-encoded). */
  private verified(body: Buffer, type: LessonMediaType): Buffer {
    if (LESSON_MEDIA_TYPES[type].family !== 'image') {
      if (!bytesMatchType(body, type)) throw mediaError.invalid('type_mismatch');
      return body;
    }
    const inspection = inspectImage(body, type as 'image/png' | 'image/jpeg' | 'image/webp');
    if (!inspection.ok) throw mediaError.invalid(inspection.reason === 'corrupt' ? 'corrupt' : 'type_mismatch');
    const { width, height, bytes } = inspection.image;
    if (width > IMAGE_MAX_SIDE || height > IMAGE_MAX_SIDE || width * height > IMAGE_MAX_PIXELS) throw mediaError.invalid('dimensions');
    return bytes;
  }

  /**
   * Deletes the course's lesson files older than the orphan age that no
   * lesson, no lesson element and no cover of the course names. Never throws: a failed sweep is
   * retried by the next upload.
   */
  async sweepOrphans(courseId: string, now: number = Date.now()): Promise<number> {
    try {
      const candidates = await this.prisma.db.mediaFile.findMany({
        where: { courseId, createdAt: { lt: new Date(now - LESSON_MEDIA_ORPHAN_AGE_MS) } },
        select: { file: true },
      });
      if (candidates.length === 0) return 0;
      const referenced = await this.referencedBy(courseId);
      const orphans = candidates.map((row) => row.file).filter((file) => !referenced.has(file));
      if (orphans.length === 0) return 0;
      const deleted = await this.prisma.db.mediaFile.deleteMany({ where: { courseId, file: { in: orphans } } });
      return deleted.count;
    } catch (error) {
      this.logger.warn(`the unreferenced lesson files were not swept (${errorCode(error)})`);
      return 0;
    }
  }

  /**
   * Every stored name the course's lessons (content, resources), their
   * elements (TSK-089: a media element carries a lesson content, which may name
   * an uploaded file — API-381 checks it with parseLessonContent()) and its
   * cover reference.
   */
  private async referencedBy(courseId: string): Promise<Set<string>> {
    const course = await this.prisma.db.course.findUnique({ where: { id: courseId }, select: { coverImageUrl: true } });
    const items = await this.prisma.db.courseSyllabusItem.findMany({ where: { courseId }, select: { content: true, resources: true } });
    const blocks = await this.prisma.db.lessonBlock.findMany({ where: { courseId, content: { not: Prisma.DbNull } }, select: { content: true } });
    const text = JSON.stringify([
      course?.coverImageUrl ?? null,
      ...items.map((item) => [item.content, item.resources]),
      ...blocks.map((block) => block.content),
    ]);
    return referencedMediaFiles(text);
  }

  /** The head of a stored lesson file (no bytes), or 404. A homepage picture is not served here. */
  async head(file: string): Promise<StoredMediaHead> {
    if (!LESSON_MEDIA_FILE_PATTERN.test(file)) throw mediaError.notFound();
    const row = await this.prisma.db.mediaFile.findFirst({
      where: { file, courseId: { not: null } },
      select: { file: true, contentType: true, bytes: true, originalName: true },
    });
    if (!row) throw mediaError.notFound();
    return { ...row, etag: `"${row.file}"` };
  }

  /** The bytes of a range of a stored file (a seek in an audio file reads only its part). */
  async read(file: string, range: ByteRange | null, size: number): Promise<Buffer> {
    const start = range?.start ?? 0;
    const length = (range?.end ?? size - 1) - start + 1;
    const rows = await this.prisma.db.$queryRaw<{ part: Uint8Array }[]>`
      SELECT substring(data FROM ${start + 1}::int FOR ${length}::int) AS part FROM media_files WHERE file = ${file} AND course_id IS NOT NULL`;
    if (rows.length === 0) throw mediaError.notFound();
    const part = rows[0]!.part;
    return Buffer.isBuffer(part) ? part : Buffer.from(part.buffer, part.byteOffset, part.byteLength);
  }
}

function errorCode(error: unknown): string {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === 'string' ? code : 'UNKNOWN';
}
