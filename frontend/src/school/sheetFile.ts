// UX-07 (D-R216/D-R217): reads the first sheet of a student file in the browser — an Excel workbook (.xlsx) or a CSV
// — into rows of plain text, without a library: an .xlsx is a ZIP of XML parts, opened here with the browser's own
// DecompressionStream and DOMParser. Plain values only: a formula gives its last saved value, merged cells give their
// first cell, an old .xls (not a ZIP) is refused. Nothing leaves the browser; the rows are checked by studentImport.ts.

/** The largest file read at all (a class list of a thousand rows is far below it). */
export const SHEET_FILE_MAX_BYTES = 2 * 1024 * 1024
/** The largest unpacked part of a workbook — refuses a ZIP that unpacks to far more than it weighs. */
const PART_MAX_BYTES = 20 * 1024 * 1024
/** The rows read, the header included; the import refuses more students than this anyway. */
export const SHEET_ROWS_MAX = 2001

export type SheetFailure = 'too_large' | 'unsupported' | 'unreadable' | 'empty'

export class SheetFileError extends Error {
  readonly reason: SheetFailure

  constructor(reason: SheetFailure) {
    super(reason)
    this.reason = reason
  }
}

export type SheetKind = 'xlsx' | 'csv'

/** The kind of a file by its name, or null for anything else (an old .xls included). */
export function sheetKindOf(name: string): SheetKind | null {
  const lower = name.toLowerCase()
  if (lower.endsWith('.xlsx')) return 'xlsx'
  if (lower.endsWith('.csv') || lower.endsWith('.txt')) return 'csv'
  return null
}

/** Reads the first sheet of the file: its rows, each a list of trimmed cell texts; empty rows are dropped. */
export async function readSheetFile(file: Blob & { name: string }): Promise<string[][]> {
  if (file.size > SHEET_FILE_MAX_BYTES) throw new SheetFileError('too_large')
  const kind = sheetKindOf(file.name)
  if (!kind) throw new SheetFileError('unsupported')
  const bytes = new Uint8Array(await file.arrayBuffer())
  let rows: string[][]
  try {
    rows = kind === 'xlsx' ? await readXlsx(bytes) : parseCsv(decodeText(bytes))
  } catch (caught) {
    if (caught instanceof SheetFileError) throw caught
    throw new SheetFileError('unreadable')
  }
  const kept = rows.map((row) => row.map((cell) => cell.trim())).filter((row) => row.some((cell) => cell !== ''))
  if (kept.length === 0) throw new SheetFileError('empty')
  return kept.slice(0, SHEET_ROWS_MAX)
}

// ---------------------------------------------------------------------------
// CSV
// ---------------------------------------------------------------------------

/** UTF-8 (with or without a BOM); a file that is not UTF-8 is read as Windows-1256, the Arabic Excel default. */
export function decodeText(bytes: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes).replace(/^﻿/, '')
  } catch {
    return new TextDecoder('windows-1256').decode(bytes)
  }
}

/** RFC 4180 with quoted fields; the separator is the one of `,` `;` and tab that the first line uses most. */
export function parseCsv(text: string): string[][] {
  const firstLine = text.split(/\r?\n/, 1)[0] ?? ''
  const separator = [',', ';', '\t'].map((sep) => ({ sep, n: firstLine.split(sep).length })).sort((a, b) => b.n - a.n)[0]!.sep
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i]!
    if (quoted) {
      if (char === '"') {
        if (text[i + 1] === '"') {
          cell += '"'
          i += 1
        } else quoted = false
      } else cell += char
    } else if (char === '"' && cell === '') quoted = true
    else if (char === separator) {
      row.push(cell)
      cell = ''
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[i + 1] === '\n') i += 1
      row.push(cell)
      rows.push(row)
      row = []
      cell = ''
      if (rows.length >= SHEET_ROWS_MAX) return rows
    } else cell += char
  }
  if (cell !== '' || row.length > 0) {
    row.push(cell)
    rows.push(row)
  }
  return rows
}

// ---------------------------------------------------------------------------
// XLSX — a ZIP archive of XML parts
// ---------------------------------------------------------------------------

interface ZipEntry {
  method: number
  compressedSize: number
  size: number
  offset: number
}

/** The entries of a ZIP archive by name, from its central directory. */
export function zipEntries(bytes: Uint8Array): Map<string, ZipEntry> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  // The end-of-central-directory record is in the last 64 KiB + 22 bytes.
  let end = -1
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65_557); i -= 1) {
    if (view.getUint32(i, true) === 0x06054b50) {
      end = i
      break
    }
  }
  if (end < 0) throw new SheetFileError('unreadable')
  const count = view.getUint16(end + 10, true)
  let at = view.getUint32(end + 16, true)
  const names = new TextDecoder()
  const entries = new Map<string, ZipEntry>()
  for (let n = 0; n < count; n += 1) {
    if (at + 46 > bytes.length || view.getUint32(at, true) !== 0x02014b50) throw new SheetFileError('unreadable')
    const nameLength = view.getUint16(at + 28, true)
    const extraLength = view.getUint16(at + 30, true)
    const commentLength = view.getUint16(at + 32, true)
    entries.set(names.decode(bytes.subarray(at + 46, at + 46 + nameLength)), {
      method: view.getUint16(at + 10, true),
      compressedSize: view.getUint32(at + 20, true),
      size: view.getUint32(at + 24, true),
      offset: view.getUint32(at + 42, true),
    })
    at += 46 + nameLength + extraLength + commentLength
  }
  return entries
}

async function inflateRaw(data: Uint8Array): Promise<Uint8Array> {
  const source = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(data)
      controller.close()
    },
  })
  const stream = source.pipeThrough(new DecompressionStream('deflate-raw') as unknown as ReadableWritablePair<Uint8Array, Uint8Array>)
  const reader = stream.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    total += value.length
    if (total > PART_MAX_BYTES) {
      await reader.cancel()
      throw new SheetFileError('too_large')
    }
    chunks.push(value)
  }
  const out = new Uint8Array(total)
  let at = 0
  for (const chunk of chunks) {
    out.set(chunk, at)
    at += chunk.length
  }
  return out
}

/** One part of the archive as text, or null when it is not there. */
async function partText(bytes: Uint8Array, entries: Map<string, ZipEntry>, name: string): Promise<string | null> {
  const entry = entries.get(name)
  if (!entry) return null
  if (entry.size > PART_MAX_BYTES) throw new SheetFileError('too_large')
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const local = entry.offset
  if (local + 30 > bytes.length || view.getUint32(local, true) !== 0x04034b50) throw new SheetFileError('unreadable')
  const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true)
  const data = bytes.subarray(start, start + entry.compressedSize)
  if (entry.method === 0) return new TextDecoder().decode(data)
  if (entry.method === 8) return new TextDecoder().decode(await inflateRaw(data))
  throw new SheetFileError('unreadable')
}

function xml(text: string): Document {
  const doc = new DOMParser().parseFromString(text, 'application/xml')
  if (doc.getElementsByTagName('parsererror').length > 0) throw new SheetFileError('unreadable')
  return doc
}

/** Elements by local name, whatever namespace prefix the writer used. */
function byName(root: Document | Element, name: string): Element[] {
  return Array.from(root.getElementsByTagNameNS('*', name))
}

/** The text of a shared or inline string: every `<t>` inside it, rich-text runs included (phonetic runs left out). */
function stringText(si: Element): string {
  return byName(si, 't')
    .filter((t) => t.parentElement?.localName !== 'rPh')
    .map((t) => t.textContent ?? '')
    .join('')
}

/** `B12` → 1 (the zero-based column). */
export function columnIndex(ref: string): number {
  const letters = /^[A-Z]+/.exec(ref.toUpperCase())?.[0] ?? ''
  let index = 0
  for (const letter of letters) index = index * 26 + (letter.charCodeAt(0) - 64)
  return index - 1
}

/** The path of the workbook's first sheet: through its relationships, else the usual `xl/worksheets/sheet1.xml`. */
async function firstSheetPath(bytes: Uint8Array, entries: Map<string, ZipEntry>): Promise<string> {
  const fallback = 'xl/worksheets/sheet1.xml'
  const workbook = await partText(bytes, entries, 'xl/workbook.xml')
  const rels = await partText(bytes, entries, 'xl/_rels/workbook.xml.rels')
  if (workbook && rels) {
    const sheet = byName(xml(workbook), 'sheet')[0]
    const id = sheet?.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id') ?? sheet?.getAttribute('r:id')
    const target = byName(xml(rels), 'Relationship').find((rel) => rel.getAttribute('Id') === id)?.getAttribute('Target')
    if (target) {
      const path = target.startsWith('/') ? target.slice(1) : `xl/${target}`
      if (entries.has(path)) return path
    }
  }
  return fallback
}

export async function readXlsx(bytes: Uint8Array): Promise<string[][]> {
  if (bytes.length < 4 || bytes[0] !== 0x50 || bytes[1] !== 0x4b) throw new SheetFileError('unsupported')
  const entries = zipEntries(bytes)
  const sheetText = await partText(bytes, entries, await firstSheetPath(bytes, entries))
  if (sheetText === null) throw new SheetFileError('unreadable')
  const sharedText = await partText(bytes, entries, 'xl/sharedStrings.xml')
  const shared = sharedText ? byName(xml(sharedText), 'si').map(stringText) : []
  const rows: string[][] = []
  for (const rowElement of byName(xml(sheetText), 'row')) {
    const row: string[] = []
    let next = 0
    for (const cell of byName(rowElement, 'c')) {
      const ref = cell.getAttribute('r')
      const column = ref ? columnIndex(ref) : next
      next = column + 1
      if (column < 0 || column > 255) continue
      const type = cell.getAttribute('t')
      const value = byName(cell, 'v')[0]?.textContent ?? ''
      let content: string
      if (type === 's') content = shared[Number(value)] ?? ''
      else if (type === 'inlineStr') content = byName(cell, 'is').map(stringText).join('')
      else if (type === 'b') content = value === '1' ? 'TRUE' : 'FALSE'
      else content = value
      while (row.length < column) row.push('')
      row[column] = content
    }
    rows.push(row)
    if (rows.length >= SHEET_ROWS_MAX) break
  }
  return rows
}
