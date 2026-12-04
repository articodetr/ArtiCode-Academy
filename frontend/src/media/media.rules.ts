// TSK-092 — lesson files: the local mirror of backend/src/media/media.rules.ts
// (keep them in sync). The browser checks a file before sending it so a wrong
// type or an over-size file is refused at once; the server decides again from
// the bytes (API-370).

export type MediaFamily = 'image' | 'pdf' | 'audio'

export const LESSON_MEDIA_TYPES = {
  'image/png': { family: 'image', maxBytes: 5 * 1024 * 1024 },
  'image/jpeg': { family: 'image', maxBytes: 5 * 1024 * 1024 },
  'image/webp': { family: 'image', maxBytes: 5 * 1024 * 1024 },
  'application/pdf': { family: 'pdf', maxBytes: 20 * 1024 * 1024 },
  'audio/mpeg': { family: 'audio', maxBytes: 20 * 1024 * 1024 },
  'audio/mp4': { family: 'audio', maxBytes: 20 * 1024 * 1024 },
  'audio/ogg': { family: 'audio', maxBytes: 20 * 1024 * 1024 },
  'audio/wav': { family: 'audio', maxBytes: 20 * 1024 * 1024 },
  'audio/webm': { family: 'audio', maxBytes: 20 * 1024 * 1024 },
} as const satisfies Record<string, { family: MediaFamily; maxBytes: number }>

export type LessonMediaType = keyof typeof LESSON_MEDIA_TYPES

/** The other names browsers and systems give the same types. */
const ALIASES: Record<string, LessonMediaType> = {
  'image/jpg': 'image/jpeg',
  'image/pjpeg': 'image/jpeg',
  'audio/mp3': 'audio/mpeg',
  'audio/x-mp3': 'audio/mpeg',
  'audio/x-m4a': 'audio/mp4',
  'audio/m4a': 'audio/mp4',
  'audio/aac': 'audio/mp4',
  'audio/x-wav': 'audio/wav',
  'audio/wave': 'audio/wav',
  'audio/vnd.wave': 'audio/wav',
}

/** When the browser gives no type at all, the extension decides. */
const BY_EXTENSION: Record<string, LessonMediaType> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  pdf: 'application/pdf',
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  ogg: 'audio/ogg',
  oga: 'audio/ogg',
  wav: 'audio/wav',
  weba: 'audio/webm',
  webm: 'audio/webm',
}

/** The `accept` attribute of a file input for the families a field takes. */
export function acceptOf(families: readonly MediaFamily[]): string {
  const types = (Object.keys(LESSON_MEDIA_TYPES) as LessonMediaType[]).filter((type) => families.includes(LESSON_MEDIA_TYPES[type].family))
  const extensions = Object.entries(BY_EXTENSION)
    .filter(([, type]) => families.includes(LESSON_MEDIA_TYPES[type].family))
    .map(([extension]) => `.${extension}`)
  return [...types, ...extensions].join(',')
}

/** The lesson media type of a chosen file, or null when it is not one. */
export function mediaTypeOfFile(file: Pick<File, 'name' | 'type'>): LessonMediaType | null {
  const declared = file.type.split(';', 1)[0]!.trim().toLowerCase()
  if (declared in LESSON_MEDIA_TYPES) return declared as LessonMediaType
  if (declared in ALIASES) return ALIASES[declared]!
  if (declared !== '' && declared !== 'application/octet-stream') return null
  const extension = file.name.split('.').pop()?.toLowerCase() ?? ''
  return BY_EXTENSION[extension] ?? null
}

export type LocalFileProblem = { kind: 'type' } | { kind: 'size'; maxBytes: number } | { kind: 'empty' }

/** Why a chosen file cannot be sent to a field that takes `families`, or null with the type to send it as. */
export function checkLocalFile(file: Pick<File, 'name' | 'type' | 'size'>, families: readonly MediaFamily[]): { problem: LocalFileProblem } | { type: LessonMediaType } {
  const type = mediaTypeOfFile(file)
  if (type === null || !families.includes(LESSON_MEDIA_TYPES[type].family)) return { problem: { kind: 'type' } }
  if (file.size === 0) return { problem: { kind: 'empty' } }
  const { maxBytes } = LESSON_MEDIA_TYPES[type]
  if (file.size > maxBytes) return { problem: { kind: 'size', maxBytes } }
  return { type }
}

/** The same-origin path of a file uploaded for a course (API-371). */
export const OWN_MEDIA_PATH = /^\/api\/media\/[0-9a-f]{32}\.(png|jpg|webp|pdf|mp3|m4a|ogg|wav|weba)$/

export function isOwnMediaPath(value: unknown): value is string {
  return typeof value === 'string' && OWN_MEDIA_PATH.test(value.trim())
}

/** Whole megabytes for a message (5, 20). */
export function megabytes(bytes: number): number {
  return Math.round(bytes / (1024 * 1024))
}
