// Fixtures for the curriculum library (MOD-22): the shapes of API-350..361 as the backend returns them.
import type { AvailableBook, CatalogEntry, CatalogSource, CoverageRow, LessonBook, LibraryBook } from '../api/library'
import { GRADE_ID, SCHOOL_SUBJECT_ID } from './school'

export const BOOK_IDS = ['0195a000-0000-7000-8000-00000000d001', '0195a000-0000-7000-8000-00000000d002'] as const
export const ISLAMIC_SUBJECT_ID = '0193a000-0000-7000-8000-00000000a002'
export const QURAN_TITLE = 'القرآن الكريم والتربية الإسلامية'

export function makeBook(overrides: Partial<LibraryBook> = {}): LibraryBook {
  return {
    id: BOOK_IDS[0],
    title: { ar: QURAN_TITLE, en: 'The Holy Quran and Islamic Education' },
    part: 1,
    edition: null,
    curriculum: 'منهج عدن',
    sourceName: 'وزارة التربية والتعليم',
    sourceUrl: 'https://meoh.gov.ye/services/subjects/',
    fileUrl: 'https://drive.google.com/file/d/book-1/view',
    pageCount: 98,
    rightsNote: 'رابط فقط',
    notes: null,
    status: 'draft',
    importKey: 'meoh:g1:quran-islamic:1',
    publishedAt: null,
    createdAt: '2026-12-03T10:00:00.000Z',
    updatedAt: '2026-12-03T10:00:00.000Z',
    links: [
      { id: 'l1', subject: { id: SCHOOL_SUBJECT_ID, name: { ar: 'القرآن الكريم' } }, grade: { id: GRADE_ID, name: { ar: 'الصف الأول' } }, section: null },
      { id: 'l2', subject: { id: ISLAMIC_SUBJECT_ID, name: { ar: 'التربية الإسلامية' } }, grade: { id: GRADE_ID, name: { ar: 'الصف الأول' } }, section: null },
    ],
    lessonCount: 0,
    ...overrides,
  }
}

export function makeAvailableBook(overrides: Partial<AvailableBook> = {}): AvailableBook {
  return {
    id: BOOK_IDS[0],
    title: { ar: QURAN_TITLE },
    part: 1,
    edition: null,
    pageCount: 98,
    url: 'https://drive.google.com/file/d/book-1/view',
    ...overrides,
  }
}

export function makeLessonBook(overrides: Partial<LessonBook> = {}): LessonBook {
  return {
    id: 'lb1',
    bookId: BOOK_IDS[0],
    title: { ar: QURAN_TITLE },
    part: 1,
    status: 'published',
    unit: 'الوحدة الأولى',
    pageFrom: 5,
    pageTo: 9,
    visibleToLearners: true,
    instructions: null,
    url: 'https://drive.google.com/file/d/book-1/view',
    ...overrides,
  }
}

export function makeCoverageRow(overrides: Partial<CoverageRow> = {}): CoverageRow {
  return {
    grade: { id: GRADE_ID, name: { ar: 'الصف الأول' } },
    subject: { id: SCHOOL_SUBJECT_ID, name: { ar: 'القرآن الكريم' } },
    sections: 2,
    coveredSections: 2,
    publishedBooks: 1,
    draftBooks: 0,
    status: 'covered',
    catalogBooks: 0,
    ...overrides,
  }
}

export const CATALOG_SOURCE: CatalogSource = {
  key: 'meoh',
  name: { ar: 'وزارة التربية والتعليم — عدن', en: 'Ministry of Education — Aden' },
  pageUrl: 'https://meoh.gov.ye/services/subjects/',
  curriculum: 'منهج عدن',
  rightsNote: 'لا ترخيص معلن — يُربط بالملف في مصدره',
  checkedOn: '2026-12-03',
}

export function makeCatalogEntry(overrides: Partial<CatalogEntry> = {}): CatalogEntry {
  return {
    key: 'meoh:g1:quran-islamic:1',
    sourceKey: 'meoh',
    title: { ar: `${QURAN_TITLE} — الصف الأول — الجزء الأول`, en: 'Quran and Islamic Education — Grade 1 — Part 1' },
    part: 1,
    fileName: 'quran-islamic-g1-p1.pdf',
    fileUrl: 'https://drive.google.com/file/d/book-1/view',
    pageCount: 98,
    grade: { number: 1, name: { ar: 'الصف الأول', en: 'Grade 1' }, match: { id: GRADE_ID, name: { ar: 'الصف الأول' } } },
    subjects: [
      { key: 'quran', label: 'القرآن الكريم', match: { id: SCHOOL_SUBJECT_ID, name: { ar: 'القرآن الكريم' } } },
      { key: 'islamic', label: 'التربية الإسلامية', match: { id: ISLAMIC_SUBJECT_ID, name: { ar: 'التربية الإسلامية' } } },
    ],
    imported: null,
    ...overrides,
  }
}
