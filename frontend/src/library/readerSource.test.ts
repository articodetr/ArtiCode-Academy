// TEST-395 (local, provisional — TSK-090): the rules of the textbook reader — which links can be read inside the page, the pages a lesson
// asks for, and the zoom scale. Pure.
import { describe, expect, it } from 'vitest'
import { driveFileIdOf, movePage, pageRangeOf, pdfPageSrc, readerSourceOf, stepZoom } from './readerSource'

const DRIVE_ID = '1561K7AwfpcwyNutsEk5o65IbR6m7yD7c'

describe('readerSource', () => {
  it('reads a Google Drive file id from its view, preview and open links only', () => {
    expect(driveFileIdOf(`https://drive.google.com/file/d/${DRIVE_ID}/view`)).toBe(DRIVE_ID)
    expect(driveFileIdOf(`https://drive.google.com/file/d/${DRIVE_ID}/view?usp=sharing`)).toBe(DRIVE_ID)
    expect(driveFileIdOf(`https://drive.google.com/open?id=${DRIVE_ID}`)).toBe(DRIVE_ID)
    expect(driveFileIdOf(`http://drive.google.com/file/d/${DRIVE_ID}/view`)).toBeNull()
    expect(driveFileIdOf(`https://drive.google.com.evil.test/file/d/${DRIVE_ID}/view`)).toBeNull()
    expect(driveFileIdOf('https://drive.google.com/file/d/short/view')).toBeNull()
    expect(driveFileIdOf('https://drive.google.com/file/d/%22%3E%3Cscript%3E/view')).toBeNull()
    expect(driveFileIdOf('not a link')).toBeNull()
  })

  it('embeds Drive through Google’s preview and a direct https PDF through the browser; nothing else', () => {
    expect(readerSourceOf(`https://drive.google.com/file/d/${DRIVE_ID}/view`)).toEqual({ kind: 'drive', fileId: DRIVE_ID, src: `https://drive.google.com/file/d/${DRIVE_ID}/preview` })
    expect(readerSourceOf('https://books.example.org/quran/grade1.PDF#page=3')).toEqual({ kind: 'pdf', base: 'https://books.example.org/quran/grade1.PDF' })
    expect(readerSourceOf('http://books.example.org/grade1.pdf')).toBeNull()
    expect(readerSourceOf('https://meoh.gov.ye/services/subjects')).toBeNull()
    expect(readerSourceOf(null)).toBeNull()
  })

  it('keeps the pages inside the part the lesson asks for', () => {
    expect(pageRangeOf(5, 9)).toEqual({ first: 5, last: 9 })
    expect(pageRangeOf(5, null)).toEqual({ first: 5, last: 5 })
    expect(pageRangeOf(null, null)).toEqual({ first: 1, last: null })
    const range = pageRangeOf(5, 9)
    expect(movePage(5, -1, range)).toBe(5)
    expect(movePage(8, 1, range)).toBe(9)
    expect(movePage(9, 1, range)).toBe(9)
    expect(movePage(40, 1, pageRangeOf(null, null))).toBe(41)
  })

  it('steps the zoom on its scale and builds the PDF address', () => {
    expect(stepZoom(100, 1)).toBe(125)
    expect(stepZoom(200, 1)).toBe(200)
    expect(stepZoom(50, -1)).toBe(50)
    expect(stepZoom(130, -1)).toBe(75)
    expect(pdfPageSrc('https://books.example.org/a.pdf', 6, 125)).toBe('https://books.example.org/a.pdf#page=6&zoom=125')
  })
})
