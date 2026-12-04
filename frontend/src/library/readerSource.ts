// TSK-090 (local) — the rules of the textbook reader inside a lesson. Pure.
//
// The library never re-hosts a book (D-R181): the reader embeds the book where it lives.
//   - Google Drive (every entry of the approved catalog): Google's own preview page `…/file/d/<id>/preview`. It opens
//     at the first page and has its own page bar and zoom; an embed cannot be sent to a page, so the reader names the
//     pages to read and leaves the moving to Google's viewer (a documented limit).
//   - A direct PDF link (`….pdf`): the browser's own PDF viewer, sent to a page and a zoom by the `#page=N&zoom=Z`
//     fragment (Chromium, Edge and Firefox read it; Safari ignores the zoom).
//   - Anything else: no embed — the learner opens the book at its source.
// No PDF.js: it would be a new dependency (CLAUDE.md) and would have to download the whole file across origins,
// which Google Drive refuses without its own API.

export type ReaderSource = { kind: 'drive'; src: string; fileId: string } | { kind: 'pdf'; base: string }

const DRIVE_ID = /^[A-Za-z0-9_-]{10,200}$/

/** The id of a Google Drive file link (`/file/d/<id>/…` or `/open?id=<id>`), or null. */
export function driveFileIdOf(url: string): string | null {
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return null
  }
  if (parsed.protocol !== 'https:' || parsed.hostname !== 'drive.google.com') return null
  const path = /^\/file\/d\/([^/]+)(?:\/|$)/.exec(parsed.pathname)
  const id = path ? path[1]! : parsed.pathname === '/open' ? parsed.searchParams.get('id') : null
  return id && DRIVE_ID.test(id) ? id : null
}

/** How a book link can be read inside the page, or null when it can only be opened at its source. */
export function readerSourceOf(url: string | null | undefined): ReaderSource | null {
  if (!url) return null
  const fileId = driveFileIdOf(url)
  if (fileId) return { kind: 'drive', fileId, src: `https://drive.google.com/file/d/${fileId}/preview` }
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return null
  }
  if (parsed.protocol !== 'https:' || !parsed.hostname.includes('.')) return null
  if (!/\.pdf$/i.test(parsed.pathname)) return null
  parsed.hash = ''
  return { kind: 'pdf', base: parsed.toString() }
}

/** The pages a lesson asks for: from its first page (else the book's first) to its last (null = no last page). */
export function pageRangeOf(pageFrom: number | null, pageTo: number | null): { first: number; last: number | null } {
  const first = pageFrom ?? 1
  const last = pageTo ?? (pageFrom === null ? null : pageFrom)
  return { first, last: last !== null && last < first ? first : last }
}

/** A page moved by `step` and kept inside the lesson's range. */
export function movePage(page: number, step: number, range: { first: number; last: number | null }): number {
  const next = page + step
  if (next < range.first) return range.first
  if (range.last !== null && next > range.last) return range.last
  return next
}

export const READER_ZOOMS = [50, 75, 100, 125, 150, 200] as const
export const READER_DEFAULT_ZOOM = 100

/** The next zoom step up (+1) or down (−1), staying on the scale. */
export function stepZoom(zoom: number, direction: 1 | -1): number {
  const index = READER_ZOOMS.findIndex((step) => step === zoom)
  const at = index < 0 ? READER_ZOOMS.indexOf(READER_DEFAULT_ZOOM) : index
  const next = Math.min(READER_ZOOMS.length - 1, Math.max(0, at + direction))
  return READER_ZOOMS[next]!
}

/** The address of a direct PDF at a page and a zoom. */
export function pdfPageSrc(base: string, page: number, zoom: number): string {
  return `${base}#page=${page}&zoom=${zoom}`
}
