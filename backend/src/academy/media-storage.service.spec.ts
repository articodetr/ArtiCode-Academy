// Homepage images — the media store (media-storage.service.ts) with an
// in-memory `media_files` table and a real temporary legacy directory: writes
// go to the table only (never to the disk), reads come from the table and fall
// back to a legacy file (imported on the way), the path guard of the legacy
// reads, best-effort deletes of the row and the legacy file, and the sweep of
// leftovers.
import { Logger } from '@nestjs/common';
import { mkdtemp, mkdir, readdir, rm, symlink, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { MEDIA_FILE_PATTERN } from './homepage-images.settings.js';
import {
  LEGACY_FILE_MAX_BYTES,
  MediaStorageService,
  MediaStorageUnavailableError,
  TEMPORARY_FILE_PATTERN,
  contentTypeOfMediaFile,
  mediaPathOf,
  newMediaFileName,
  resolveMediaDirectory,
} from './media-storage.service.js';

const NAME = `${'3d'.repeat(16)}.png`;
const HOUR = 60 * 60 * 1000;

interface Row {
  file: string;
  contentType: string;
  bytes: number;
  data: Uint8Array;
  createdAt: Date;
}

type Where = { file?: string; AND?: Array<{ createdAt?: { lt: Date }; file?: { in?: string[]; notIn?: string[] } }> };

/** A database failure as Prisma throws it: a code and a message that must never reach a log or an answer. */
function prismaError(code: string): Error {
  return Object.assign(new Error(`database said something secret about ${code}`), { code });
}

/** The `media_files` table in memory; the bytes come back as a plain Uint8Array, as Prisma returns a bytea. */
function fakePrisma() {
  const rows = new Map<string, Row>();
  const failures: Partial<Record<'create' | 'findUnique' | 'createMany' | 'deleteMany', Error>> = {};
  const matches = (row: Row, where: Where): boolean => {
    if (where.file !== undefined) return row.file === where.file;
    return (where.AND ?? []).every((condition) => {
      if (condition.createdAt && !(row.createdAt < condition.createdAt.lt)) return false;
      if (condition.file?.in && !condition.file.in.includes(row.file)) return false;
      if (condition.file?.notIn && condition.file.notIn.includes(row.file)) return false;
      return true;
    });
  };
  const insert = (data: Omit<Row, 'createdAt'>) => rows.set(data.file, { ...data, data: new Uint8Array(data.data), createdAt: new Date() });
  const mediaFile = {
    create: vi.fn(async ({ data }: { data: Omit<Row, 'createdAt'> }) => {
      if (failures.create) throw failures.create;
      if (rows.has(data.file)) throw prismaError('P2002');
      insert(data);
      return { file: data.file };
    }),
    findUnique: vi.fn(async ({ where, select }: { where: { file: string }; select: Record<string, true> }) => {
      if (failures.findUnique) throw failures.findUnique;
      const row = rows.get(where.file);
      if (!row) return null;
      return Object.fromEntries(Object.keys(select).map((key) => [key, row[key as keyof Row]]));
    }),
    createMany: vi.fn(async ({ data, skipDuplicates }: { data: Array<Omit<Row, 'createdAt'>>; skipDuplicates: boolean }) => {
      if (failures.createMany) throw failures.createMany;
      let count = 0;
      for (const item of data) {
        if (rows.has(item.file)) {
          if (!skipDuplicates) throw prismaError('P2002');
          continue;
        }
        insert(item);
        count += 1;
      }
      return { count };
    }),
    deleteMany: vi.fn(async ({ where }: { where: Where }) => {
      if (failures.deleteMany) throw failures.deleteMany;
      let count = 0;
      for (const row of rows.values()) {
        if (matches(row, where)) {
          rows.delete(row.file);
          count += 1;
        }
      }
      return { count };
    }),
  };
  return { prisma: { db: { mediaFile } }, rows, failures, mediaFile };
}

function storageAt(directory: string) {
  const fake = fakePrisma();
  const storage = new MediaStorageService(fake.prisma as never, { get: () => directory } as never);
  return { storage, ...fake };
}

async function drain(stream: NodeJS.ReadableStream): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks);
}

describe('MediaStorageService', () => {
  let root: string;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'articode-media-spec-'));
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await rm(root, { recursive: true, force: true });
  });

  it('resolves MEDIA_STORAGE_DIR: absolute as given, relative to the working directory', () => {
    expect(resolveMediaDirectory(root)).toBe(resolve(root));
    expect(resolveMediaDirectory('storage/media', root)).toBe(resolve(root, 'storage/media'));
    expect(resolveMediaDirectory('../media', join(root, 'backend'))).toBe(resolve(root, 'media'));
  });

  it('maps only a stored name to a path, always inside the directory', () => {
    expect(mediaPathOf(root, NAME)).toBe(join(resolve(root), NAME));
    for (const bad of [
      '..',
      `../${NAME}`,
      `..\\${NAME}`,
      `sub/${NAME}`,
      resolve(root, NAME),
      'C:\\Windows\\win.ini',
      '/etc/passwd',
      `${NAME}/..`,
      '.tmp-0123',
      `${'3D'.repeat(16)}.png`,
      `${'3d'.repeat(16)}.svg`,
      '',
    ]) {
      expect(mediaPathOf(root, bad), bad).toBeNull();
    }
  });

  it('names a new file with 32 random lower-case hex characters and the extension, and knows its Content-Type', () => {
    const names = new Set(Array.from({ length: 50 }, () => newMediaFileName('webp')));
    expect(names.size).toBe(50);
    for (const name of names) expect(name).toMatch(MEDIA_FILE_PATTERN);
    expect(newMediaFileName('jpg')).toMatch(/^[0-9a-f]{32}\.jpg$/);
    expect(contentTypeOfMediaFile(`${'ab'.repeat(16)}.png`)).toBe('image/png');
    expect(contentTypeOfMediaFile(`${'ab'.repeat(16)}.jpg`)).toBe('image/jpeg');
    expect(contentTypeOfMediaFile(`${'ab'.repeat(16)}.webp`)).toBe('image/webp');
    expect(contentTypeOfMediaFile(`${'ab'.repeat(16)}.svg`)).toBeNull();
  });

  it('writes one row (name, type, size, bytes) and nothing to the disk — not even the directory — then reads it back', async () => {
    const directory = join(root, 'nested', 'media');
    const { storage, rows, mediaFile } = storageAt(directory);
    const bytes = Buffer.from('picture bytes');
    const name = await storage.write(bytes, 'png');
    expect(name).toMatch(MEDIA_FILE_PATTERN);
    expect([...rows.keys()]).toEqual([name]);
    const row = rows.get(name)!;
    expect(row).toMatchObject({ file: name, contentType: 'image/png', bytes: bytes.length });
    expect(Buffer.from(row.data).equals(bytes)).toBe(true);
    expect(await readdir(root)).toEqual([]); // no directory, no temporary file, no picture
    expect((await storage.read(name))!.equals(bytes)).toBe(true);
    expect(await storage.stat(name)).toEqual({ size: bytes.length });
    const opened = (await storage.open(name))!;
    expect(opened.size).toBe(bytes.length);
    expect((await drain(opened.stream)).equals(bytes)).toBe(true);
    // stat() never reads the bytes.
    const statCall = mediaFile.findUnique.mock.calls.find(([args]) => !('data' in args.select));
    expect(statCall?.[0].select).toEqual({ bytes: true });
    // The JPEG and WebP types follow the extension.
    expect(rows.get(await storage.write(Buffer.from('j'), 'jpg'))!.contentType).toBe('image/jpeg');
    expect(rows.get(await storage.write(Buffer.from('w'), 'webp'))!.contentType).toBe('image/webp');
  });

  it('streams a large picture whole, in one chunk', async () => {
    const { storage } = storageAt(root);
    const bytes = Buffer.alloc(2_000_000, 7);
    const name = await storage.write(bytes, 'webp');
    const opened = (await storage.open(name))!;
    expect(opened.size).toBe(bytes.length);
    expect((await drain(opened.stream)).equals(bytes)).toBe(true);
  });

  it('answers MediaStorageUnavailableError (the error code only, never the database message) when the row cannot be written — a read-only or missing directory never matters', async () => {
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const blocker = join(root, 'not-a-directory');
    await writeFile(blocker, 'x');
    const { storage, failures, rows } = storageAt(join(blocker, 'media'));
    // A directory that cannot even exist: the upload still succeeds.
    const name = await storage.write(Buffer.from('x'), 'png');
    expect(rows.has(name)).toBe(true);

    failures.create = prismaError('P1001');
    const failure = await storage.write(Buffer.from('y'), 'png').catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(MediaStorageUnavailableError);
    expect((failure as MediaStorageUnavailableError).code).toBe('P1001');
    expect((failure as Error).message).not.toContain('secret');
    failures.create = new Error('no code at all');
    expect(((await storage.write(Buffer.from('z'), 'png').catch((error: unknown) => error)) as MediaStorageUnavailableError).code).toBe('UNKNOWN');
    expect(rows.size).toBe(1);
    expect(await readdir(root)).toEqual(['not-a-directory']);
  });

  it('reads nothing for a malformed or unknown name, without asking the database for a malformed one', async () => {
    const { storage, mediaFile } = storageAt(root);
    expect(await storage.read(NAME)).toBeNull(); // neither a row nor a file
    expect(await storage.open(NAME)).toBeNull();
    expect(await storage.stat(NAME)).toBeNull();
    const calls = mediaFile.findUnique.mock.calls.length;
    for (const bad of ['../outside.png', `${'3D'.repeat(16)}.png`, 'x.svg', '']) {
      expect(await storage.read(bad), bad).toBeNull();
      expect(await storage.open(bad), bad).toBeNull();
      expect(await storage.stat(bad), bad).toBeNull();
    }
    expect(mediaFile.findUnique.mock.calls.length).toBe(calls);
  });

  it('falls back to a legacy file, imports it into the table once, and serves it from the table afterwards', async () => {
    const log = vi.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    const { storage, rows, mediaFile } = storageAt(root);
    const bytes = Buffer.from('a picture of an earlier version');
    const legacy = `${'5c'.repeat(16)}.webp`;
    await writeFile(join(root, legacy), bytes);

    // HEAD sizes the legacy file without importing it.
    expect(await storage.stat(legacy)).toEqual({ size: bytes.length });
    expect(rows.size).toBe(0);

    const opened = (await storage.open(legacy))!;
    expect(opened.size).toBe(bytes.length);
    expect((await drain(opened.stream)).equals(bytes)).toBe(true);
    expect(rows.get(legacy)).toMatchObject({ file: legacy, contentType: 'image/webp', bytes: bytes.length });
    expect(Buffer.from(rows.get(legacy)!.data).equals(bytes)).toBe(true);
    expect(mediaFile.createMany).toHaveBeenCalledTimes(1);
    expect(mediaFile.createMany.mock.calls[0]![0].skipDuplicates).toBe(true);
    expect(log.mock.calls.map(([message]) => String(message))).toEqual([`imported the legacy homepage image ${legacy} into the database`]);

    // The legacy file is kept; the next read comes from the row (even once the file is gone).
    expect(await readdir(root)).toEqual([legacy]);
    await rm(join(root, legacy));
    expect((await storage.read(legacy))!.equals(bytes)).toBe(true);
    expect(mediaFile.createMany).toHaveBeenCalledTimes(1);
  });

  it('serves a legacy file even when its import fails, and imports nothing a concurrent request imported first', async () => {
    const warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    vi.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    const { storage, rows, failures } = storageAt(root);
    const legacy = `${'6d'.repeat(16)}.jpg`;
    await writeFile(join(root, legacy), 'jpeg bytes');
    failures.createMany = prismaError('P1017');
    expect((await storage.read(legacy))!.toString()).toBe('jpeg bytes');
    expect(rows.size).toBe(0);
    expect(warn.mock.calls.map(([message]) => String(message))).toEqual([`could not import the legacy homepage image ${legacy} into the database (P1017)`]);
    delete failures.createMany;
    expect((await storage.read(legacy))!.toString()).toBe('jpeg bytes');
    expect(rows.get(legacy)!.contentType).toBe('image/jpeg');
  });

  it('never reads a legacy directory, symbolic link or oversized file, and imports none of them', async () => {
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const { storage, rows } = storageAt(root);
    await mkdir(join(root, NAME)); // a directory with a stored name
    expect(await storage.read(NAME)).toBeNull();
    expect(await storage.stat(NAME)).toBeNull();

    const large = `${'7e'.repeat(16)}.png`;
    await writeFile(join(root, large), Buffer.alloc(LEGACY_FILE_MAX_BYTES + 1, 1));
    expect(await storage.read(large)).toBeNull();
    expect(await storage.stat(large)).toBeNull();

    const empty = `${'8f'.repeat(16)}.png`;
    await writeFile(join(root, empty), Buffer.alloc(0));
    expect(await storage.read(empty)).toBeNull();

    const secret = join(root, 'secret.txt');
    await writeFile(secret, 'not a picture');
    const link = `${'4e'.repeat(16)}.png`;
    let linked = true;
    try {
      await symlink(secret, join(root, link));
    } catch {
      linked = false; // Windows without the symlink privilege: nothing to check
    }
    if (linked) {
      expect(await storage.read(link)).toBeNull();
      expect(await storage.stat(link)).toBeNull();
    }
    expect(rows.size).toBe(0);
  });

  it('lets a failing database read fail (never a missing picture)', async () => {
    const { storage, failures } = storageAt(root);
    await writeFile(join(root, NAME), 'legacy');
    failures.findUnique = prismaError('P1001');
    await expect(storage.open(NAME)).rejects.toMatchObject({ code: 'P1001' });
    await expect(storage.stat(NAME)).rejects.toMatchObject({ code: 'P1001' });
  });

  it('removes a picture best effort — its row and its legacy file: true when both are gone (nothing included), false for a malformed name or a failure, never a throw', async () => {
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const { storage, rows, failures } = storageAt(root);
    const name = await storage.write(Buffer.from('x'), 'jpg');
    await writeFile(join(root, name), 'legacy copy');
    expect(await storage.remove(name)).toBe(true);
    expect(rows.size).toBe(0);
    expect(await readdir(root)).toEqual([]);
    expect(await storage.remove(name)).toBe(true); // nothing left to delete
    expect(await storage.remove('../x.png')).toBe(false);

    const kept = await storage.write(Buffer.from('y'), 'png');
    failures.deleteMany = prismaError('P1001');
    expect(await storage.remove(kept)).toBe(false);
    expect(rows.has(kept)).toBe(true);
    delete failures.deleteMany;

    await mkdir(join(root, NAME)); // unlink of a directory fails: logged, not thrown
    expect(await storage.remove(NAME)).toBe(false);
  });

  it('sweeps old unreferenced rows and the legacy leftovers only — never a referenced, a recent or a foreign one', async () => {
    const { storage, rows } = storageAt(root);
    const now = Date.now();
    const old = new Date(now - 2 * HOUR);
    const rowNames = {
      oldOrphan: await storage.write(Buffer.from('a'), 'png'),
      newOrphan: await storage.write(Buffer.from('b'), 'png'),
      oldReferenced: await storage.write(Buffer.from('c'), 'webp'),
    };
    rows.get(rowNames.oldOrphan)!.createdAt = old;
    rows.get(rowNames.oldReferenced)!.createdAt = old;
    const names = {
      oldTemporary: `.tmp-${'a1'.repeat(16)}`,
      newTemporary: `.tmp-${'b2'.repeat(16)}`,
      oldOrphan: `${'c3'.repeat(16)}.png`,
      newOrphan: `${'d4'.repeat(16)}.jpg`,
      oldReferenced: `${'e5'.repeat(16)}.webp`,
      oldForeign: 'notes.txt',
      oldTemporaryLookalike: '.tmp-not-ours',
    };
    for (const name of Object.values(names)) await writeFile(join(root, name), 'x');
    for (const name of [names.oldTemporary, names.oldOrphan, names.oldReferenced, names.oldForeign, names.oldTemporaryLookalike]) await utimes(join(root, name), old, old);
    await mkdir(join(root, `${'f6'.repeat(16)}.png`)); // a directory with a stored name
    expect(TEMPORARY_FILE_PATTERN.test(names.oldTemporary)).toBe(true);

    const result = await storage.sweep(new Set([names.oldReferenced, rowNames.oldReferenced]), HOUR, now);
    expect(result).toEqual({ temporary: 1, orphans: 2 });
    expect([...rows.keys()].sort()).toEqual([rowNames.newOrphan, rowNames.oldReferenced].sort());
    expect((await readdir(root)).sort()).toEqual(
      [names.newTemporary, names.newOrphan, names.oldReferenced, names.oldForeign, names.oldTemporaryLookalike, `${'f6'.repeat(16)}.png`].sort(),
    );
    // A missing directory sweeps no file and does not throw.
    expect(await storageAt(join(root, 'missing')).storage.sweep(new Set(), HOUR, now)).toEqual({ temporary: 0, orphans: 0 });
  });

  it('narrows a sweep to the given names, and sweeps no row when the database fails', async () => {
    const warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const { storage, rows, failures } = storageAt(root);
    const now = Date.now();
    const old = new Date(now - 2 * HOUR);
    const mine = await storage.write(Buffer.from('mine'), 'png');
    const theirs = await storage.write(Buffer.from('theirs'), 'png');
    for (const name of [mine, theirs]) rows.get(name)!.createdAt = old;
    const theirFile = `${'9a'.repeat(16)}.png`;
    await writeFile(join(root, theirFile), 'x');
    await utimes(join(root, theirFile), old, old);

    expect(await storage.sweep(new Set(), HOUR, now, { onlyFiles: [] })).toEqual({ temporary: 0, orphans: 0 });
    expect(await storage.sweep(new Set(), HOUR, now, { onlyFiles: [mine] })).toEqual({ temporary: 0, orphans: 1 });
    expect([...rows.keys()]).toEqual([theirs]);
    expect(await readdir(root)).toEqual([theirFile]);

    failures.deleteMany = prismaError('P1001');
    expect(await storage.sweep(new Set(), HOUR, now)).toEqual({ temporary: 0, orphans: 1 }); // the legacy file only
    expect(rows.has(theirs)).toBe(true);
    expect(warn.mock.calls.map(([message]) => String(message))).toEqual(['the unreferenced homepage images were not swept (P1001)']);
  });
});
