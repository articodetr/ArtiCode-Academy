// TEST-380 (unit part) — MOD-22: the approved-source entries the office imports from (D-R184). The list is pinned:
// a change to it (a new entry, a link, a page count) must show here and be checked by hand at its source again.
import { describe, expect, it } from 'vitest';
import { CATALOG_BOOKS, CATALOG_GRADE_NAMES, CATALOG_SOURCES, CATALOG_SUBJECT_NAMES, catalogBook, catalogSourceOf } from './library.catalog.js';

describe('the approved sources (TEST-380)', () => {
  it('lists one source, the Hadramout office of the Ministry of Education, for the Aden curriculum, checked on a stated day', () => {
    expect(CATALOG_SOURCES.map((source) => source.key)).toEqual(['meoh-hadramout']);
    const [source] = CATALOG_SOURCES;
    expect(source!.pageUrl).toBe('https://meoh.gov.ye/services/subjects/');
    expect(source!.curriculum).toBe('منهج عدن');
    expect(source!.checkedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    // The page states no licence: the library links to the file and says so.
    expect(source!.rightsNote).toContain('لا تذكر الصفحة ترخيصاً');
  });

  it('pins the 40 entries — three subjects for grades 1–12, Arabic and Social Studies for the first four grades (CH-0462) — each key once', () => {
    expect(CATALOG_BOOKS).toHaveLength(40);
    expect(new Set(CATALOG_BOOKS.map((book) => book.key)).size).toBe(40);
    expect(CATALOG_BOOKS.map((book) => book.key)).toEqual([
      'meoh-g01-arabic-p1',
      'meoh-g01-arabic-p2',
      'meoh-g01-quran-islamic-p1',
      'meoh-g01-quran-islamic-p2',
      'meoh-g02-arabic-p1',
      'meoh-g02-arabic-p2',
      'meoh-g02-quran-islamic-p1',
      'meoh-g02-quran-islamic-p2',
      'meoh-g03-arabic-p1',
      'meoh-g03-arabic-p2',
      'meoh-g03-quran-islamic-p1',
      'meoh-g03-quran-islamic-p2',
      'meoh-g03-social',
      'meoh-g04-arabic-p1',
      'meoh-g04-arabic-p2',
      'meoh-g04-islamic',
      'meoh-g04-quran',
      'meoh-g04-social',
      'meoh-g05-islamic',
      'meoh-g05-national',
      'meoh-g05-quran',
      'meoh-g06-islamic',
      'meoh-g06-national',
      'meoh-g06-quran',
      'meoh-g07-islamic-p1',
      'meoh-g07-islamic-p2',
      'meoh-g07-national',
      'meoh-g07-quran',
      'meoh-g08-islamic-p1',
      'meoh-g08-islamic-p2',
      'meoh-g08-national',
      'meoh-g08-quran',
      'meoh-g09-islamic-p1',
      'meoh-g09-islamic-p2',
      'meoh-g09-national',
      'meoh-g09-quran',
      'meoh-g10-quran',
      'meoh-g11-quran-p1',
      'meoh-g11-quran-p2',
      'meoh-g12-quran',
    ]);
  });

  it('writes every entry for the five subjects only, with a grade it names and an https file link', () => {
    for (const book of CATALOG_BOOKS) {
      expect(book.key).toMatch(/^[a-z0-9][a-z0-9-]{0,79}$/);
      expect(book.subjects.length).toBeGreaterThan(0);
      for (const subject of book.subjects) expect(['quran', 'islamic', 'national', 'arabic', 'social']).toContain(subject);
      expect(CATALOG_GRADE_NAMES[book.grade]).toBeDefined();
      expect(book.fileUrl).toMatch(/^https:\/\/drive\.google\.com\/file\/d\/[A-Za-z0-9_-]+\/view$/);
      expect(book.title.ar).toContain(CATALOG_GRADE_NAMES[book.grade]!.ar);
      expect(book.part === null || (book.part >= 1 && book.part <= 2)).toBe(true);
      expect(catalogSourceOf(book).key).toBe(book.sourceKey);
    }
    // No two entries point to the same file, and none is listed under two file names.
    expect(new Set(CATALOG_BOOKS.map((book) => book.fileUrl)).size).toBe(40);
    expect(new Set(CATALOG_BOOKS.map((book) => book.fileName)).size).toBe(40);
  });

  it('shares one Quran and Islamic Education book for grades 1–3 (two subjects, one file) and has no National Education book before grade 5', () => {
    for (const grade of [1, 2, 3]) {
      const books = CATALOG_BOOKS.filter((book) => book.grade === grade && book.subjects.includes('quran'));
      expect(books).toHaveLength(2);
      for (const book of books) expect(book.subjects).toEqual(['quran', 'islamic']);
    }
    const national = CATALOG_BOOKS.filter((book) => book.subjects.includes('national')).map((book) => book.grade);
    expect(national).toEqual([5, 6, 7, 8, 9]);
  });

  it('CH-0462: has the Arabic Language book in two parts for each of grades 1–4, and Social Studies — never offered as National Education — for grades 3 and 4', () => {
    const arabic = CATALOG_BOOKS.filter((book) => book.subjects.includes('arabic'));
    expect(arabic.map((book) => [book.grade, book.part])).toEqual([
      [1, 1],
      [1, 2],
      [2, 1],
      [2, 2],
      [3, 1],
      [3, 2],
      [4, 1],
      [4, 2],
    ]);
    for (const book of arabic) {
      expect(book.subjects).toEqual(['arabic']);
      expect(book.title.ar.startsWith('اللغة العربية — ')).toBe(true);
      expect(book.fileName).toMatch(/العربي[12]\.pdf$/);
    }
    const social = CATALOG_BOOKS.filter((book) => book.subjects.includes('social'));
    expect(social.map((book) => [book.key, book.grade, book.part])).toEqual([
      ['meoh-g03-social', 3, null],
      ['meoh-g04-social', 4, null],
    ]);
    // The source names the book «الاجتماعيات»: the office decides whether it serves its «التربية الوطنية».
    for (const book of social) {
      expect(book.subjects).toEqual(['social']);
      expect(book.title.ar.startsWith('الاجتماعيات — ')).toBe(true);
    }
    // The first four grades together: Quran and Islamic Education as before, plus the ten entries of CH-0462.
    expect(CATALOG_BOOKS.filter((book) => book.grade <= 4)).toHaveLength(18);
  });

  it('knows the page counts read from the grade-1 files only', () => {
    expect(catalogBook('meoh-g01-quran-islamic-p1')!.pageCount).toBe(98);
    expect(catalogBook('meoh-g01-quran-islamic-p2')!.pageCount).toBe(113);
    expect(CATALOG_BOOKS.filter((book) => book.pageCount !== null)).toHaveLength(2);
    expect(catalogBook('nope')).toBeUndefined();
  });

  it('names each subject in Arabic and English so the academy’s own subjects can be matched', () => {
    expect(CATALOG_SUBJECT_NAMES.quran).toContain('القرآن الكريم');
    expect(CATALOG_SUBJECT_NAMES.islamic).toContain('التربية الإسلامية');
    expect(CATALOG_SUBJECT_NAMES.national).toContain('التربية الوطنية');
    expect(CATALOG_SUBJECT_NAMES.arabic).toContain('اللغة العربية');
    expect(CATALOG_SUBJECT_NAMES.social).toContain('الاجتماعيات');
    // No name is claimed by two subjects: a subject of the academy matches one key at most.
    const names = Object.values(CATALOG_SUBJECT_NAMES).flat();
    expect(new Set(names).size).toBe(names.length);
  });
});
