// Lesson files (TSK-092): the pure rules of an uploaded lesson file. No
// framework, no database — the controller, the service, configureApp() (the
// route-scoped raw body parser) and the lesson content schema all read these.
//
// What a file is is decided from its BYTES, never from its name or the
// Content-Type alone: the declared type must be one of LESSON_MEDIA_TYPES and
// the bytes must start like that format. A picture is also parsed and loses
// its metadata (the homepage-images parser — a photo's GPS position is never
// published); a PDF or an audio file is stored as sent.
//
// Video is not uploaded: a free database cannot hold it (decision of
// 2026-12-04 — option A of #19, files in the database with limits); a video
// lesson stays a YouTube, Vimeo or https file link.

export const LESSON_MEDIA_TYPES = {
  'image/png': { extension: 'png', family: 'image', maxBytes: 5 * 1024 * 1024 },
  'image/jpeg': { extension: 'jpg', family: 'image', maxBytes: 5 * 1024 * 1024 },
  'image/webp': { extension: 'webp', family: 'image', maxBytes: 5 * 1024 * 1024 },
  'application/pdf': { extension: 'pdf', family: 'pdf', maxBytes: 20 * 1024 * 1024 },
  'audio/mpeg': { extension: 'mp3', family: 'audio', maxBytes: 20 * 1024 * 1024 },
  'audio/mp4': { extension: 'm4a', family: 'audio', maxBytes: 20 * 1024 * 1024 },
  'audio/ogg': { extension: 'ogg', family: 'audio', maxBytes: 20 * 1024 * 1024 },
  'audio/wav': { extension: 'wav', family: 'audio', maxBytes: 20 * 1024 * 1024 },
  'audio/webm': { extension: 'weba', family: 'audio', maxBytes: 20 * 1024 * 1024 },
} as const;

export type LessonMediaType = keyof typeof LESSON_MEDIA_TYPES;
export type LessonMediaFamily = (typeof LESSON_MEDIA_TYPES)[LessonMediaType]['family'];

export const LESSON_MEDIA_CONTENT_TYPES = Object.keys(LESSON_MEDIA_TYPES) as LessonMediaType[];

/** The largest body any lesson file may have — the raw body parser's limit. */
export const LESSON_MEDIA_MAX_BYTES = Math.max(...Object.values(LESSON_MEDIA_TYPES).map((type) => type.maxBytes));

/**
 * Every uploaded file of the academy together (lesson files and homepage
 * pictures) may not pass this: the free Neon database holds 1 GB in all, and
 * the rest of the data needs room too.
 */
export const MEDIA_TOTAL_MAX_BYTES = 700 * 1024 * 1024;

/** Lesson files nobody references are deleted once this old (an upload whose lesson was never saved). */
export const LESSON_MEDIA_ORPHAN_AGE_MS = 24 * 60 * 60 * 1000;

const EXTENSIONS = Object.values(LESSON_MEDIA_TYPES).map((type) => type.extension);

/** A stored lesson file name: 32 random lower-case hex characters and one of the known extensions. */
export const LESSON_MEDIA_FILE_PATTERN = new RegExp(`^[0-9a-f]{32}\\.(${EXTENSIONS.join('|')})$`);

/**
 * The path an uploaded file is served at, as stored in lesson content and on
 * the course: same-origin and root-relative, so it works behind any domain.
 */
export const OWN_MEDIA_PATH_PATTERN = new RegExp(`^/api/media/[0-9a-f]{32}\\.(${EXTENSIONS.join('|')})$`);

export function ownMediaPath(file: string): string {
  return `/api/media/${file}`;
}

/** The stored names a text references (lesson content and resources serialised as JSON, or a cover URL). */
export function referencedMediaFiles(text: string): Set<string> {
  const found = new Set<string>();
  for (const match of text.matchAll(new RegExp(`/api/media/([0-9a-f]{32}\\.(?:${EXTENSIONS.join('|')}))`, 'g'))) found.add(match[1]!);
  return found;
}

/** The lesson media type of a Content-Type header (parameters ignored, case-insensitive), or null. */
export function lessonMediaTypeOf(header: string | string[] | undefined): LessonMediaType | null {
  if (typeof header !== 'string') return null;
  const value = header.split(';', 1)[0]!.trim().toLowerCase();
  return Object.hasOwn(LESSON_MEDIA_TYPES, value) ? (value as LessonMediaType) : null;
}

function startsWith(bytes: Uint8Array, signature: readonly number[], offset = 0): boolean {
  if (bytes.length < offset + signature.length) return false;
  return signature.every((value, index) => bytes[offset + index] === value);
}

const ascii = (text: string): number[] => [...text].map((char) => char.charCodeAt(0));

/**
 * Whether the bytes start like the declared non-image type. A picture is
 * checked by its own parser (inspectImage) instead.
 */
export function bytesMatchType(bytes: Uint8Array, type: LessonMediaType): boolean {
  switch (type) {
    case 'application/pdf':
      return startsWith(bytes, ascii('%PDF-'));
    case 'audio/mpeg':
      // An ID3 tag, or an MPEG audio frame header (11 sync bits).
      return startsWith(bytes, ascii('ID3')) || (bytes.length >= 2 && bytes[0] === 0xff && (bytes[1]! & 0xe0) === 0xe0);
    case 'audio/mp4':
      return startsWith(bytes, ascii('ftyp'), 4);
    case 'audio/ogg':
      return startsWith(bytes, ascii('OggS'));
    case 'audio/wav':
      return startsWith(bytes, ascii('RIFF')) && startsWith(bytes, ascii('WAVE'), 8);
    case 'audio/webm':
      return startsWith(bytes, [0x1a, 0x45, 0xdf, 0xa3]);
    default:
      return false;
  }
}

/**
 * The uploader's file name from the `X-File-Name` header (percent-encoded
 * UTF-8, as encodeURIComponent writes it): only the last path segment,
 * trimmed, control characters removed, at most 200 characters — or null.
 */
export function uploadedFileName(header: string | string[] | undefined): string | null {
  if (typeof header !== 'string' || header.length === 0 || header.length > 2000) return null;
  let decoded: string;
  try {
    decoded = decodeURIComponent(header);
  } catch {
    return null;
  }
  // eslint-disable-next-line no-control-regex
  const name = (decoded.split(/[/\\]/).pop() ?? '').replace(/[\u0000-\u001f\u007f]/g, '').trim();
  if (name.length === 0) return null;
  const chars = [...name];
  return chars.length > 200 ? chars.slice(0, 200).join('').trim() : name;
}

export type ByteRange = { start: number; end: number };

/**
 * One `Range: bytes=…` of a file of `size` bytes (RFC 9110): `start-end`,
 * `start-` or `-suffix`. Null = no (usable) Range header: answer the whole
 * file. `'unsatisfiable'` = 416. Several ranges are answered whole (a browser
 * asks for one when it seeks in an audio file).
 */
export function parseByteRange(header: string | undefined, size: number): ByteRange | 'unsatisfiable' | null {
  if (typeof header !== 'string') return null;
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!match) return null;
  const [, from, to] = match;
  if (from === '' && to === '') return null;
  if (from === '') {
    const suffix = Number(to);
    if (suffix === 0) return 'unsatisfiable';
    return { start: Math.max(0, size - suffix), end: size - 1 };
  }
  const start = Number(from);
  if (start >= size) return 'unsatisfiable';
  const end = to === '' ? size - 1 : Math.min(Number(to), size - 1);
  if (end < start) return null;
  return { start, end };
}
