// Homepage images (MOD-02/MOD-14): where the uploaded pictures are kept — the
// table `media_files` of the academy database (one row per stored name, its
// bytes in `data`). A host without a persistent disk (a Render web service)
// loses its local files on every deploy or restart; the database keeps them,
// and every database backup carries them.
//
// The legacy media directory: earlier versions wrote the pictures as files
// under MEDIA_STORAGE_DIR (relative to the process's working directory unless
// absolute — default `storage/media`; /var/lib/articode/media on the `media`
// volume of the Docker deployment). That directory is now READ ONLY, as a
// fallback: a name without a row is looked up there, and a picture found there
// is imported into `media_files` (best effort) so the next read comes from the
// database. Nothing is ever written to the disk, so a missing or read-only
// directory never fails an upload. remove() deletes the legacy copy too, and
// sweep() still clears the directory's leftovers.
//
// Path safety (legacy reads): every name is checked against MEDIA_FILE_PATTERN
// (32 hex + a known extension) BEFORE any file-system call, then resolved
// inside the directory and compared with it, so no `..`, separator, drive
// letter or other name can reach another file. Reads refuse anything that is
// not a regular file (a symbolic link planted in the directory is not
// followed: lstat, then O_NOFOLLOW where the platform has it, then fstat of the
// opened descriptor). Errors and log lines name the file only, never the
// directory or a database message.
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomBytes } from 'node:crypto';
import { constants, promises as fs } from 'node:fs';
import { isAbsolute, join, resolve } from 'node:path';
import { Readable } from 'node:stream';
import type { Env } from '../config/env.schema.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { IMAGE_EXTENSIONS, IMAGE_MAX_BYTES } from './homepage-images.media.js';
import type { ImageContentType, ImageExtension } from './homepage-images.media.js';
import { isMediaFileName } from './homepage-images.settings.js';

/** The database could not store the picture (→ 503 media_storage_unavailable). */
export class MediaStorageUnavailableError extends Error {
  constructor(readonly code: string) {
    super(`media storage unavailable (${code})`);
    this.name = 'MediaStorageUnavailableError';
  }
}

/**
 * The code of a storage failure — a file-system one (`EACCES`, `ENOENT`, …) or
 * a Prisma one (`P2002`, `P1001`, …) — never its message, which may name a path
 * or a value. `UNKNOWN` when the error carries no code.
 */
export function fsErrorCode(error: unknown): string {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === 'string' ? code : 'UNKNOWN';
}

/** MEDIA_STORAGE_DIR → an absolute directory (relative = to the working directory). */
export function resolveMediaDirectory(configured: string, cwd: string = process.cwd()): string {
  return isAbsolute(configured) ? resolve(configured) : resolve(cwd, configured);
}

/** The absolute path of a stored file name inside `directory`, or null for any other name. */
export function mediaPathOf(directory: string, name: string): string | null {
  if (!isMediaFileName(name)) return null;
  const path = resolve(join(directory, name));
  return path === join(resolve(directory), name) ? path : null;
}

/** `<32 random lower-case hex>.<extension>` — never the uploader's file name. */
export function newMediaFileName(extension: ImageExtension): string {
  return `${randomBytes(16).toString('hex')}.${extension}`;
}

/** The Content-Type of a stored name, from its extension (the name pattern allows the three image types only). */
export function contentTypeOfMediaFile(name: string): ImageContentType | null {
  const extension = name.slice(name.lastIndexOf('.') + 1);
  const found = (Object.entries(IMAGE_EXTENSIONS) as Array<[ImageContentType, string]>).find(([, value]) => value === extension);
  return found ? found[0] : null;
}

/** The name of a temporary upload of the legacy directory: `.tmp-` and 32 random lower-case hex characters. */
export const TEMPORARY_FILE_PATTERN = /^\.tmp-[0-9a-f]{32}$/;

/** A legacy file larger than an upload may be is never read (an upload never wrote one). */
export const LEGACY_FILE_MAX_BYTES = IMAGE_MAX_BYTES;

/** An opened stored picture: its size and a stream of its bytes. */
export interface OpenedMedia {
  size: number;
  stream: Readable;
}

/** What sweep() deleted: temporary files of the legacy directory, and unreferenced rows and legacy files. */
export interface MediaSweepResult {
  temporary: number;
  orphans: number;
}

/** Narrows a sweep to the given names (the e2e suites, which share one database). */
export interface MediaSweepOptions {
  onlyFiles?: readonly string[];
}

/** `O_NOFOLLOW` where the platform has it (not on Windows, where the lstat and fstat checks stand alone). */
const READ_FLAGS = constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0);

/**
 * The bytes as Prisma takes a `bytea` value: a Uint8Array over its own
 * ArrayBuffer — a copy, so a small Buffer that is a slice of Node's shared pool
 * never hands the pool (or another request's bytes) to the driver.
 */
function databaseBytes(bytes: Buffer): Uint8Array<ArrayBuffer> {
  return new Uint8Array(bytes);
}

/** A Buffer over the bytes Prisma returns for a `bytea` column (a Uint8Array), without a copy. */
function bufferOf(data: Uint8Array): Buffer {
  return Buffer.isBuffer(data) ? data : Buffer.from(data.buffer, data.byteOffset, data.byteLength);
}

/** One chunk: the whole picture (Readable.from never iterates a Buffer byte by byte). */
function streamOf(bytes: Buffer): Readable {
  return Readable.from([bytes], { objectMode: false });
}

@Injectable()
export class MediaStorageService {
  private readonly logger = new Logger(MediaStorageService.name);
  /** The legacy media directory (read only — see the header). */
  readonly directory: string;

  constructor(
    private readonly prisma: PrismaService,
    config: ConfigService<Env, true>,
  ) {
    this.directory = resolveMediaDirectory(config.get('MEDIA_STORAGE_DIR', { infer: true }));
  }

  /**
   * Stores the bytes under a new random name: one INSERT into `media_files`
   * (atomic — a crash never leaves a half-written picture). Any failure throws
   * MediaStorageUnavailableError with the error's code only. Nothing is
   * written to the disk.
   */
  async write(bytes: Buffer, extension: ImageExtension): Promise<string> {
    const name = newMediaFileName(extension);
    const contentType = contentTypeOfMediaFile(name);
    if (contentType === null || bytes.length === 0) throw new MediaStorageUnavailableError('EINVAL');
    try {
      await this.prisma.db.mediaFile.create({ data: { file: name, contentType, bytes: bytes.length, data: databaseBytes(bytes) }, select: { file: true } });
    } catch (error) {
      this.logger.warn(`could not store the homepage image ${name} (${fsErrorCode(error)})`);
      throw new MediaStorageUnavailableError(fsErrorCode(error));
    }
    return name;
  }

  /**
   * Opens a stored picture for streaming, or null when the name is not a
   * stored name or there is neither a row nor a legacy regular file. A legacy
   * file is imported into the database on the way (best effort). A failing
   * database read throws (→ 500), it is never taken for a missing picture.
   */
  async open(name: string): Promise<OpenedMedia | null> {
    const bytes = await this.read(name);
    return bytes === null ? null : { size: bytes.length, stream: streamOf(bytes) };
  }

  /** The size of a stored picture without reading its bytes (HEAD), or null like open(). Imports nothing. */
  async stat(name: string): Promise<{ size: number } | null> {
    if (!isMediaFileName(name)) return null;
    const row = await this.prisma.db.mediaFile.findUnique({ where: { file: name }, select: { bytes: true } });
    if (row) return { size: row.bytes };
    const path = mediaPathOf(this.directory, name);
    if (path === null) return null;
    try {
      const stat = await fs.lstat(path);
      return stat.isFile() && stat.size > 0 && stat.size <= LEGACY_FILE_MAX_BYTES ? { size: stat.size } : null;
    } catch (error) {
      if (fsErrorCode(error) !== 'ENOENT') this.logger.warn(`could not read the homepage image ${name} (${fsErrorCode(error)})`);
      return null;
    }
  }

  /** The whole stored picture, or null like open() — the row's bytes, else the legacy file's (imported on the way). */
  async read(name: string): Promise<Buffer | null> {
    if (!isMediaFileName(name)) return null;
    const row = await this.prisma.db.mediaFile.findUnique({ where: { file: name }, select: { data: true } });
    if (row) return bufferOf(row.data);
    const legacy = await this.readLegacy(name);
    if (legacy !== null) await this.importLegacy(name, legacy);
    return legacy;
  }

  /**
   * Best effort: deletes a stored picture — its row and its legacy file — and
   * never throws (nothing to delete is fine; any failure is logged with the
   * file name and the error code only). Returns whether both are gone.
   */
  async remove(name: string): Promise<boolean> {
    if (!isMediaFileName(name)) return false;
    let removed = true;
    try {
      await this.prisma.db.mediaFile.deleteMany({ where: { file: name } });
    } catch (error) {
      this.logger.warn(`could not delete the homepage image ${name} (${fsErrorCode(error)})`);
      removed = false;
    }
    const path = mediaPathOf(this.directory, name);
    if (path !== null) {
      try {
        await fs.unlink(path);
      } catch (error) {
        if (fsErrorCode(error) !== 'ENOENT') {
          this.logger.warn(`could not delete the legacy homepage image ${name} (${fsErrorCode(error)})`);
          removed = false;
        }
      }
    }
    return removed;
  }

  /**
   * Deletes the leftovers of an interrupted write — only when created (rows)
   * or last modified (files) more than `olderThanMs` before `now`, so a write
   * in progress (its row before its reference commits) is never touched:
   * rows no name in `referenced` names, and in the legacy directory the
   * temporary files and the stored files no name in `referenced` names (only
   * regular files with one of the two name patterns; anything else is left
   * alone). Only rows WITHOUT a course are homepage images (TSK-092: a lesson
   * file has `course_id` and is never touched here). Never throws:
   * a failed delete or a missing directory counts nothing.
   */
  async sweep(referenced: ReadonlySet<string>, olderThanMs: number, now: number = Date.now(), options: MediaSweepOptions = {}): Promise<MediaSweepResult> {
    const result: MediaSweepResult = { temporary: 0, orphans: 0 };
    const only = options.onlyFiles === undefined ? null : new Set(options.onlyFiles);
    try {
      // Homepage pictures only (TSK-092): a lesson file belongs to a course and is never swept here.
      const conditions: Prisma.MediaFileWhereInput[] = [{ courseId: null }, { createdAt: { lt: new Date(now - olderThanMs) } }];
      if (referenced.size > 0) conditions.push({ file: { notIn: [...referenced] } });
      if (only !== null) conditions.push({ file: { in: [...only] } });
      const deleted = await this.prisma.db.mediaFile.deleteMany({ where: { AND: conditions } });
      result.orphans += deleted.count;
    } catch (error) {
      this.logger.warn(`the unreferenced homepage images were not swept (${fsErrorCode(error)})`);
    }
    let entries: Array<{ name: string; isFile(): boolean }>;
    try {
      entries = await fs.readdir(this.directory, { withFileTypes: true });
    } catch {
      return result;
    }
    for (const entry of entries) {
      if (!entry.isFile()) continue; // directories and symbolic links are never touched
      if (only !== null && !only.has(entry.name)) continue;
      const temporary = TEMPORARY_FILE_PATTERN.test(entry.name);
      const orphan = !temporary && isMediaFileName(entry.name) && !referenced.has(entry.name);
      if (!temporary && !orphan) continue;
      const path = join(this.directory, entry.name);
      try {
        const stat = await fs.lstat(path);
        if (!stat.isFile() || now - stat.mtimeMs <= olderThanMs) continue;
        await fs.unlink(path);
        if (temporary) result.temporary += 1;
        else result.orphans += 1;
      } catch {
        // gone meanwhile, or not deletable: left for the next sweep
      }
    }
    return result;
  }

  /** The bytes of a legacy regular file (never through a symbolic link), or null. */
  private async readLegacy(name: string): Promise<Buffer | null> {
    const path = mediaPathOf(this.directory, name);
    if (path === null) return null;
    let handle: fs.FileHandle | null = null;
    try {
      if (!(await fs.lstat(path)).isFile()) return null;
      handle = await fs.open(path, READ_FLAGS);
      const stat = await handle.stat();
      if (!stat.isFile() || stat.size === 0) return null;
      if (stat.size > LEGACY_FILE_MAX_BYTES) {
        this.logger.warn(`the legacy homepage image ${name} is larger than an upload may be; it is not served`);
        return null;
      }
      const bytes = await handle.readFile();
      return bytes.length > 0 ? bytes : null;
    } catch (error) {
      if (fsErrorCode(error) !== 'ENOENT') this.logger.warn(`could not open the legacy homepage image ${name} (${fsErrorCode(error)})`);
      return null;
    } finally {
      await handle?.close().catch(() => undefined);
    }
  }

  /**
   * Copies a legacy file into `media_files` (a row that appeared meanwhile —
   * another request importing it — is kept as it is). Best effort: a failure
   * is logged and the picture is still served from the bytes read. The legacy
   * file stays where it is (remove() deletes it with the row).
   */
  private async importLegacy(name: string, bytes: Buffer): Promise<void> {
    const contentType = contentTypeOfMediaFile(name);
    if (contentType === null) return;
    try {
      const created = await this.prisma.db.mediaFile.createMany({ data: [{ file: name, contentType, bytes: bytes.length, data: databaseBytes(bytes) }], skipDuplicates: true });
      if (created.count > 0) this.logger.log(`imported the legacy homepage image ${name} into the database`);
    } catch (error) {
      this.logger.warn(`could not import the legacy homepage image ${name} into the database (${fsErrorCode(error)})`);
    }
  }
}
