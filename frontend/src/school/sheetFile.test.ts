// UX-07 (D-R217, TEST-397): the student file reader — CSV in UTF-8 and in Windows-1256, quoted fields and the three
// separators, and a real .xlsx (a ZIP of XML parts, stored and deflated) built here with CompressionStream.
import { describe, expect, it } from 'vitest'
import { SheetFileError, columnIndex, decodeText, parseCsv, readSheetFile, readXlsx, sheetKindOf } from './sheetFile'

async function deflateRaw(data: Uint8Array): Promise<Uint8Array> {
  const source = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(data)
      controller.close()
    },
  })
  const reader = source.pipeThrough(new CompressionStream('deflate-raw') as unknown as ReadableWritablePair<Uint8Array, Uint8Array>).getReader()
  const chunks: Uint8Array[] = []
  for (let read = await reader.read(); !read.done; read = await reader.read()) chunks.push(read.value)
  const out = new Uint8Array(chunks.reduce((sum, chunk) => sum + chunk.length, 0))
  let at = 0
  for (const chunk of chunks) {
    out.set(chunk, at)
    at += chunk.length
  }
  return out
}

/** A ZIP archive of the given parts — deflated unless `stored` names them. CRCs are left 0: the reader ignores them. */
async function zipOf(parts: Record<string, string>, stored: readonly string[] = []): Promise<Uint8Array> {
  const encoder = new TextEncoder()
  const locals: Uint8Array[] = []
  const centrals: Uint8Array[] = []
  let offset = 0
  for (const [name, text] of Object.entries(parts)) {
    const raw = encoder.encode(text)
    const method = stored.includes(name) ? 0 : 8
    const data = method === 0 ? raw : await deflateRaw(raw)
    const nameBytes = encoder.encode(name)
    const local = new Uint8Array(30 + nameBytes.length + data.length)
    const lv = new DataView(local.buffer)
    lv.setUint32(0, 0x04034b50, true)
    lv.setUint16(8, method, true)
    lv.setUint32(18, data.length, true)
    lv.setUint32(22, raw.length, true)
    lv.setUint16(26, nameBytes.length, true)
    local.set(nameBytes, 30)
    local.set(data, 30 + nameBytes.length)
    const central = new Uint8Array(46 + nameBytes.length)
    const cv = new DataView(central.buffer)
    cv.setUint32(0, 0x02014b50, true)
    cv.setUint16(10, method, true)
    cv.setUint32(20, data.length, true)
    cv.setUint32(24, raw.length, true)
    cv.setUint16(28, nameBytes.length, true)
    cv.setUint32(42, offset, true)
    central.set(nameBytes, 46)
    locals.push(local)
    centrals.push(central)
    offset += local.length
  }
  const centralSize = centrals.reduce((sum, part) => sum + part.length, 0)
  const end = new Uint8Array(22)
  const ev = new DataView(end.buffer)
  ev.setUint32(0, 0x06054b50, true)
  ev.setUint16(8, centrals.length, true)
  ev.setUint16(10, centrals.length, true)
  ev.setUint32(12, centralSize, true)
  ev.setUint32(16, offset, true)
  const out = new Uint8Array(offset + centralSize + 22)
  let at = 0
  for (const part of [...locals, ...centrals, end]) {
    out.set(part, at)
    at += part.length
  }
  return out
}

const NS = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"'

/** A workbook whose first sheet is `xl/worksheets/data.xml` (found through the relationships, not by its usual name). */
function workbookOf(rowsXml: string, shared: readonly string[]): Promise<Uint8Array> {
  return zipOf({
    'xl/workbook.xml': `<?xml version="1.0"?><workbook ${NS}><sheets><sheet name="الطلاب" sheetId="1" r:id="rId7"/></sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId7" Target="worksheets/data.xml"/></Relationships>',
    'xl/sharedStrings.xml': `<?xml version="1.0"?><sst ${NS}>${shared.map((text) => `<si><t>${text}</t></si>`).join('')}<si><r><t>سارة </t></r><r><t>علي</t></r></si></sst>`,
    'xl/worksheets/data.xml': `<?xml version="1.0"?><worksheet ${NS}><sheetData>${rowsXml}</sheetData></worksheet>`,
  }, ['xl/workbook.xml'])
}

describe('sheetFile (UX-07, TEST-397)', () => {
  it('knows the kinds it reads by their names, and refuses an old .xls', () => {
    expect(sheetKindOf('طلاب.XLSX')).toBe('xlsx')
    expect(sheetKindOf('list.csv')).toBe('csv')
    expect(sheetKindOf('list.xls')).toBeNull()
    expect(columnIndex('A1')).toBe(0)
    expect(columnIndex('AB12')).toBe(27)
  })

  it('parses CSV with quotes, doubled quotes, new lines inside a field, and the separator the header uses', () => {
    expect(parseCsv('الاسم,البريد\r\n"أحمد, علي",a@x.io\n"قال ""نعم""",\n')).toEqual([['الاسم', 'البريد'], ['أحمد, علي', 'a@x.io'], ['قال "نعم"', '']])
    expect(parseCsv('الاسم;الهاتف\nسارة;+966500000000')).toEqual([['الاسم', 'الهاتف'], ['سارة', '+966500000000']])
    expect(parseCsv('name\tnote\nA\t"two\nlines"')).toEqual([['name', 'note'], ['A', 'two\nlines']])
  })

  it('reads UTF-8 with a BOM, and Windows-1256 (an Arabic Excel CSV) when the bytes are not UTF-8', () => {
    expect(decodeText(new Uint8Array([0xef, 0xbb, 0xbf, ...new TextEncoder().encode('الاسم')]))).toBe('الاسم')
    // «سارة» in Windows-1256.
    expect(decodeText(new Uint8Array([0xd3, 0xc7, 0xd1, 0xc9]))).toBe('سارة')
  })

  it('reads the first sheet of a real .xlsx — shared, inline, rich-text and number cells, gaps and empty rows', async () => {
    const rows = await readXlsx(
      await workbookOf(
        '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" t="s"><v>1</v></c></row>' +
          '<row r="2"><c r="A2" t="s"><v>2</v></c><c r="B2" t="inlineStr"><is><t>x@y.io</t></is></c><c r="C2"><v>38000</v></c></row>' +
          '<row r="3"/>',
        ['الاسم', 'تاريخ الميلاد'],
      ),
    )
    expect(rows).toEqual([['الاسم', '', 'تاريخ الميلاد'], ['سارة علي', 'x@y.io', '38000'], []])
  })

  it('reads a file end to end, drops empty rows, and names what is wrong with a bad one', async () => {
    const csv = new File(['﻿الاسم\n\nسارة\n'], 'students.csv', { type: 'text/csv' })
    expect(await readSheetFile(csv)).toEqual([['الاسم'], ['سارة']])
    const xlsx = new File([(await workbookOf('<row r="1"><c r="A1" t="s"><v>0</v></c></row>', ['الاسم'])) as BlobPart], 'students.xlsx')
    expect(await readSheetFile(xlsx)).toEqual([['الاسم']])

    const reason = async (file: File) => {
      try {
        await readSheetFile(file)
        return 'read'
      } catch (caught) {
        return caught instanceof SheetFileError ? caught.reason : 'other'
      }
    }
    expect(await reason(new File(['x'], 'old.xls'))).toBe('unsupported')
    expect(await reason(new File(['not a zip'], 'fake.xlsx'))).toBe('unsupported')
    expect(await reason(new File(['PK broken'], 'broken.xlsx'))).toBe('unreadable')
    expect(await reason(new File(['\n , \n'], 'blank.csv'))).toBe('empty')
    expect(await reason(new File([new Uint8Array(2 * 1024 * 1024 + 1)], 'big.csv'))).toBe('too_large')
  })
})
