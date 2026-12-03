// MOD-22 (D-R184) — the approved sources the office imports books from, and the books each one publishes.
//
// This is a list of REFERENCES to files their official publisher keeps online, verified by hand: every entry below
// was read from the source page and its link opened (HTTP 200, the same file name) on 2026-12-03 (CH-0430). The
// library never copies a file (D-R181): an imported book points to the file at its source. An entry is only a
// suggestion — the office picks the subjects and the grade it belongs to in its own school (the subjects and grades are
// the academy's own rows, never names fixed in the code: the names below only PRE-SELECT the match), reviews the draft
// and publishes it. To add a source or a book: add it here with the date it was checked, and the test that pins the
// list (library.catalog.spec.ts) tells what changed.
//
// Source 1 — «المقررات الدراسية» of the office of the Ministry of Education in the Hadramout governorate (a ministry
// office of the government seated in Aden). The page states no edition, no year and no licence: the edition is left
// empty for the office to fill in from the book itself, and the rights note says the library only links.
// The page lists, for the three subjects: one shared «القرآن والإسلامية» book in two parts for grades 1–3, separate
// Quran and Islamic Education books from grade 4, «الوطنية» from grade 5 only (none for grades 1–4), and the Quran
// for the secondary grades. https://yembooks.com/books was read too: it lists no Aden-edition book of these subjects
// for grades 1–9, so it adds no entry.

/** A subject an entry is written for — a matching hint only (its names are compared with the academy's subjects). */
export type CatalogSubjectKey = 'quran' | 'islamic' | 'national';

export interface CatalogSource {
  key: string;
  name: { ar: string; en: string };
  pageUrl: string;
  curriculum: string;
  rightsNote: string;
  /** The day every entry of the source was last checked (YYYY-MM-DD). */
  checkedOn: string;
}

export interface CatalogBook {
  /** Stable and unique: stored in `library_books.import_key`, so an entry is imported once. */
  key: string;
  sourceKey: string;
  /** The grade the book is written for (1–9 basic, 10–12 secondary); a book is linked to that grade only. */
  grade: number;
  subjects: readonly CatalogSubjectKey[];
  title: { ar: string; en: string };
  part: number | null;
  /** The file name as the source lists it. */
  fileName: string;
  fileUrl: string;
  /** Counted from the file itself; null = not counted. */
  pageCount: number | null;
}

export const CATALOG_SOURCES: readonly CatalogSource[] = [
  {
    key: 'meoh-hadramout',
    name: { ar: 'مكتب وزارة التربية والتعليم – محافظة حضرموت', en: 'Ministry of Education office — Hadramout governorate' },
    pageUrl: 'https://meoh.gov.ye/services/subjects/',
    curriculum: 'منهج عدن',
    rightsNote:
      'منشور مجاناً على Google Drive من صفحة «المقررات الدراسية» لمكتب وزارة التربية والتعليم بمحافظة حضرموت. لا تذكر الصفحة ترخيصاً لإعادة النشر، فالمكتبة تربط بالملف في مصدره ولا تنسخه. الطبعة وسنتها غير مذكورتين في المصدر.',
    checkedOn: '2026-12-03',
  },
];

/** The names of a grade the catalog writes for: compared with the academy's grades to pre-select the match. */
export const CATALOG_GRADE_NAMES: Readonly<Record<number, { ar: string; en: string }>> = {
  1: { ar: 'الصف الأول', en: 'Grade 1' },
  2: { ar: 'الصف الثاني', en: 'Grade 2' },
  3: { ar: 'الصف الثالث', en: 'Grade 3' },
  4: { ar: 'الصف الرابع', en: 'Grade 4' },
  5: { ar: 'الصف الخامس', en: 'Grade 5' },
  6: { ar: 'الصف السادس', en: 'Grade 6' },
  7: { ar: 'الصف السابع', en: 'Grade 7' },
  8: { ar: 'الصف الثامن', en: 'Grade 8' },
  9: { ar: 'الصف التاسع', en: 'Grade 9' },
  10: { ar: 'الصف الأول الثانوي', en: 'Secondary 1 (Grade 10)' },
  11: { ar: 'الصف الثاني الثانوي', en: 'Secondary 2 (Grade 11)' },
  12: { ar: 'الصف الثالث الثانوي', en: 'Secondary 3 (Grade 12)' },
};

/** The names of each subject key: compared with the academy's subjects to pre-select the match. */
export const CATALOG_SUBJECT_NAMES: Readonly<Record<CatalogSubjectKey, readonly string[]>> = {
  quran: ['القرآن الكريم', 'القرآن', 'Holy Quran', 'Quran'],
  islamic: ['التربية الإسلامية', 'الإسلامية', 'Islamic Education'],
  national: ['التربية الوطنية', 'الوطنية', 'National Education'],
};

const MEOH = 'meoh-hadramout';

export const CATALOG_BOOKS: readonly CatalogBook[] = [
  {
    sourceKey: MEOH,
    key: 'meoh-g01-quran-islamic-p1',
    grade: 1,
    subjects: ['quran', 'islamic'],
    title: { ar: 'القرآن الكريم والتربية الإسلامية — الصف الأول — الجزء الأول', en: 'Holy Quran and Islamic Education — Grade 1 — Part 1' },
    part: 1,
    fileName: '01الصف الاول القرءان والاسلامية1.pdf',
    fileUrl: 'https://drive.google.com/file/d/1561K7AwfpcwyNutsEk5o65IbR6m7yD7c/view',
    pageCount: 98,
  },
  {
    sourceKey: MEOH,
    key: 'meoh-g01-quran-islamic-p2',
    grade: 1,
    subjects: ['quran', 'islamic'],
    title: { ar: 'القرآن الكريم والتربية الإسلامية — الصف الأول — الجزء الثاني', en: 'Holy Quran and Islamic Education — Grade 1 — Part 2' },
    part: 2,
    fileName: '01الصف الأول القرءان والاسلامية2.pdf',
    fileUrl: 'https://drive.google.com/file/d/1ZMxUYU1Nw8W5FK40PJy7NlUCZk3EnQs_/view',
    pageCount: 113,
  },
  {
    sourceKey: MEOH,
    key: 'meoh-g02-quran-islamic-p1',
    grade: 2,
    subjects: ['quran', 'islamic'],
    title: { ar: 'القرآن الكريم والتربية الإسلامية — الصف الثاني — الجزء الأول', en: 'Holy Quran and Islamic Education — Grade 2 — Part 1' },
    part: 1,
    fileName: '02الصف الثاني القرءان والاسلامية1.pdf',
    fileUrl: 'https://drive.google.com/file/d/1mQhtnPdPWOhQ065iFNIGelKAU44GivPx/view',
    pageCount: null,
  },
  {
    sourceKey: MEOH,
    key: 'meoh-g02-quran-islamic-p2',
    grade: 2,
    subjects: ['quran', 'islamic'],
    title: { ar: 'القرآن الكريم والتربية الإسلامية — الصف الثاني — الجزء الثاني', en: 'Holy Quran and Islamic Education — Grade 2 — Part 2' },
    part: 2,
    fileName: '02الصف الثاني القرءان والاسلامية2.pdf',
    fileUrl: 'https://drive.google.com/file/d/168x2LXXJsRWEKIOrZU7tHkguWHXXm7QQ/view',
    pageCount: null,
  },
  {
    sourceKey: MEOH,
    key: 'meoh-g03-quran-islamic-p1',
    grade: 3,
    subjects: ['quran', 'islamic'],
    title: { ar: 'القرآن الكريم والتربية الإسلامية — الصف الثالث — الجزء الأول', en: 'Holy Quran and Islamic Education — Grade 3 — Part 1' },
    part: 1,
    fileName: '03الصف الثالث القرءان والاسلامية1.pdf',
    fileUrl: 'https://drive.google.com/file/d/1O5VBN1O1brZ4LYKjTVT1H0wSvM-4TMPU/view',
    pageCount: null,
  },
  {
    sourceKey: MEOH,
    key: 'meoh-g03-quran-islamic-p2',
    grade: 3,
    subjects: ['quran', 'islamic'],
    title: { ar: 'القرآن الكريم والتربية الإسلامية — الصف الثالث — الجزء الثاني', en: 'Holy Quran and Islamic Education — Grade 3 — Part 2' },
    part: 2,
    fileName: '03الصف الثالث القرءان والاسلامية2.pdf',
    fileUrl: 'https://drive.google.com/file/d/1WC_JFol3zyLERddAtJ4Cw1xrnaf-85EC/view',
    pageCount: null,
  },
  {
    sourceKey: MEOH,
    key: 'meoh-g04-islamic',
    grade: 4,
    subjects: ['islamic'],
    title: { ar: 'التربية الإسلامية — الصف الرابع', en: 'Islamic Education — Grade 4' },
    part: null,
    fileName: '04الصف الرابع الاسلامية.pdf',
    fileUrl: 'https://drive.google.com/file/d/1oBmP2ihO7gFLKFHrHpHPd83-dDZ9Z7iJ/view',
    pageCount: null,
  },
  {
    sourceKey: MEOH,
    key: 'meoh-g04-quran',
    grade: 4,
    subjects: ['quran'],
    title: { ar: 'القرآن الكريم — الصف الرابع', en: 'Holy Quran — Grade 4' },
    part: null,
    fileName: '04الصف الرابع القرءان.pdf',
    fileUrl: 'https://drive.google.com/file/d/1K5h-5O3RSKI_R6Hf53QoF9T375Ok1GgP/view',
    pageCount: null,
  },
  {
    sourceKey: MEOH,
    key: 'meoh-g05-islamic',
    grade: 5,
    subjects: ['islamic'],
    title: { ar: 'التربية الإسلامية — الصف الخامس', en: 'Islamic Education — Grade 5' },
    part: null,
    fileName: '05الصف الخامس الاسلامية.pdf',
    fileUrl: 'https://drive.google.com/file/d/1HyxL0f6qgtwMVW5jAQJ15mW7Rb0w1Y6i/view',
    pageCount: null,
  },
  {
    sourceKey: MEOH,
    key: 'meoh-g05-national',
    grade: 5,
    subjects: ['national'],
    title: { ar: 'التربية الوطنية — الصف الخامس', en: 'National Education — Grade 5' },
    part: null,
    fileName: '05الصف الخامس الوطنية.pdf',
    fileUrl: 'https://drive.google.com/file/d/1SSZHVy1-xw4WUo82e--nxeNtuMTCjNCK/view',
    pageCount: null,
  },
  {
    sourceKey: MEOH,
    key: 'meoh-g05-quran',
    grade: 5,
    subjects: ['quran'],
    title: { ar: 'القرآن الكريم — الصف الخامس', en: 'Holy Quran — Grade 5' },
    part: null,
    fileName: '05الصف الخامس القرءان.pdf',
    fileUrl: 'https://drive.google.com/file/d/15zIpDX9Lo82VS45QxNru5SUytcv1ojlM/view',
    pageCount: null,
  },
  {
    sourceKey: MEOH,
    key: 'meoh-g06-islamic',
    grade: 6,
    subjects: ['islamic'],
    title: { ar: 'التربية الإسلامية — الصف السادس', en: 'Islamic Education — Grade 6' },
    part: null,
    fileName: '06الصف السادس الاسلامية.pdf',
    fileUrl: 'https://drive.google.com/file/d/1QL14fot_URYWWErBxZeSvMJO7-e6YXXf/view',
    pageCount: null,
  },
  {
    sourceKey: MEOH,
    key: 'meoh-g06-national',
    grade: 6,
    subjects: ['national'],
    title: { ar: 'التربية الوطنية — الصف السادس', en: 'National Education — Grade 6' },
    part: null,
    fileName: '06الصف السادس الوطنية.pdf',
    fileUrl: 'https://drive.google.com/file/d/1phY9GThfpDbvE6RfipFqYXliBmGTYS9p/view',
    pageCount: null,
  },
  {
    sourceKey: MEOH,
    key: 'meoh-g06-quran',
    grade: 6,
    subjects: ['quran'],
    title: { ar: 'القرآن الكريم — الصف السادس', en: 'Holy Quran — Grade 6' },
    part: null,
    fileName: '06الصف السادس القرءان.pdf',
    fileUrl: 'https://drive.google.com/file/d/1srnICnIPW7hbxOObRVFuywZ_SZHFJ6H4/view',
    pageCount: null,
  },
  {
    sourceKey: MEOH,
    key: 'meoh-g07-islamic-p1',
    grade: 7,
    subjects: ['islamic'],
    title: { ar: 'التربية الإسلامية — الصف السابع — الجزء الأول', en: 'Islamic Education — Grade 7 — Part 1' },
    part: 1,
    fileName: '07الصف السابع الاسلامية1.pdf',
    fileUrl: 'https://drive.google.com/file/d/1R7axEe-tWNRyPL6ZLRNTlrOJL4ClIc-W/view',
    pageCount: null,
  },
  {
    sourceKey: MEOH,
    key: 'meoh-g07-islamic-p2',
    grade: 7,
    subjects: ['islamic'],
    title: { ar: 'التربية الإسلامية — الصف السابع — الجزء الثاني', en: 'Islamic Education — Grade 7 — Part 2' },
    part: 2,
    fileName: '07الصف السابع الاسلامية2.pdf',
    fileUrl: 'https://drive.google.com/file/d/18B-CXkoA2xU__NYkhLez699nYT4cmYdN/view',
    pageCount: null,
  },
  {
    sourceKey: MEOH,
    key: 'meoh-g07-national',
    grade: 7,
    subjects: ['national'],
    title: { ar: 'التربية الوطنية — الصف السابع', en: 'National Education — Grade 7' },
    part: null,
    fileName: '07الصف السابع الوطنية.pdf',
    fileUrl: 'https://drive.google.com/file/d/14vDDtCuvtQ6ass8VR6JQbV-XqT4tJSXv/view',
    pageCount: null,
  },
  {
    sourceKey: MEOH,
    key: 'meoh-g07-quran',
    grade: 7,
    subjects: ['quran'],
    title: { ar: 'القرآن الكريم — الصف السابع', en: 'Holy Quran — Grade 7' },
    part: null,
    fileName: '07الصف السابع القرءان.pdf',
    fileUrl: 'https://drive.google.com/file/d/1HKOQr4iX5DVNOurpCUalrrdAphyuPi10/view',
    pageCount: null,
  },
  {
    sourceKey: MEOH,
    key: 'meoh-g08-islamic-p1',
    grade: 8,
    subjects: ['islamic'],
    title: { ar: 'التربية الإسلامية — الصف الثامن — الجزء الأول', en: 'Islamic Education — Grade 8 — Part 1' },
    part: 1,
    fileName: '08الصف الثامن الاسلامية1.pdf',
    fileUrl: 'https://drive.google.com/file/d/1ub8PNcKxl0ibw8kngPmqfyJB4_-fWi3A/view',
    pageCount: null,
  },
  {
    sourceKey: MEOH,
    key: 'meoh-g08-islamic-p2',
    grade: 8,
    subjects: ['islamic'],
    title: { ar: 'التربية الإسلامية — الصف الثامن — الجزء الثاني', en: 'Islamic Education — Grade 8 — Part 2' },
    part: 2,
    fileName: '08الصف الثامن الاسلامية2.pdf',
    fileUrl: 'https://drive.google.com/file/d/1R5PwXeiNmt8cniNnRnLU1Fja_7Z2yuZz/view',
    pageCount: null,
  },
  {
    sourceKey: MEOH,
    key: 'meoh-g08-national',
    grade: 8,
    subjects: ['national'],
    title: { ar: 'التربية الوطنية — الصف الثامن', en: 'National Education — Grade 8' },
    part: null,
    fileName: '08الصف الثامن الوطنية.pdf',
    fileUrl: 'https://drive.google.com/file/d/1cRpGQd0VgWHcko4lzX2dvL76bV7Gd7tU/view',
    pageCount: null,
  },
  {
    sourceKey: MEOH,
    key: 'meoh-g08-quran',
    grade: 8,
    subjects: ['quran'],
    title: { ar: 'القرآن الكريم — الصف الثامن', en: 'Holy Quran — Grade 8' },
    part: null,
    fileName: '08الصف الثامن القرءان.pdf',
    fileUrl: 'https://drive.google.com/file/d/1-hCd5hpzMTH7NYsePfDB_X0fsZGxx1o9/view',
    pageCount: null,
  },
  {
    sourceKey: MEOH,
    key: 'meoh-g09-islamic-p1',
    grade: 9,
    subjects: ['islamic'],
    title: { ar: 'التربية الإسلامية — الصف التاسع — الجزء الأول', en: 'Islamic Education — Grade 9 — Part 1' },
    part: 1,
    fileName: '09الصف التاسع الاسلامية1.pdf',
    fileUrl: 'https://drive.google.com/file/d/1UAguOMbSpKKbwWsaahVR7SRhPDF3V8BK/view',
    pageCount: null,
  },
  {
    sourceKey: MEOH,
    key: 'meoh-g09-islamic-p2',
    grade: 9,
    subjects: ['islamic'],
    title: { ar: 'التربية الإسلامية — الصف التاسع — الجزء الثاني', en: 'Islamic Education — Grade 9 — Part 2' },
    part: 2,
    fileName: '09الصف التاسع الاسلامية2.pdf',
    fileUrl: 'https://drive.google.com/file/d/1lP_mVRJp0gZo8iZx0WIDCEn8mHnz8LzV/view',
    pageCount: null,
  },
  {
    sourceKey: MEOH,
    key: 'meoh-g09-national',
    grade: 9,
    subjects: ['national'],
    title: { ar: 'التربية الوطنية — الصف التاسع', en: 'National Education — Grade 9' },
    part: null,
    fileName: '09الصف التاسع الوطنية.pdf',
    fileUrl: 'https://drive.google.com/file/d/13ggEocSVLN1Fns_EKGbxGsdoH0EtFUrM/view',
    pageCount: null,
  },
  {
    sourceKey: MEOH,
    key: 'meoh-g09-quran',
    grade: 9,
    subjects: ['quran'],
    title: { ar: 'القرآن الكريم — الصف التاسع', en: 'Holy Quran — Grade 9' },
    part: null,
    fileName: '09الصف التاسع القرءان.pdf',
    fileUrl: 'https://drive.google.com/file/d/15T-ZlxTb8uIOUO2XcvfKFGqxpPCt4hLn/view',
    pageCount: null,
  },
  {
    sourceKey: MEOH,
    key: 'meoh-g10-quran',
    grade: 10,
    subjects: ['quran'],
    title: { ar: 'القرآن الكريم — الصف الأول الثانوي', en: 'Holy Quran — Secondary 1 (Grade 10)' },
    part: null,
    fileName: '10الصف الأول الثانوي القرءان.pdf',
    fileUrl: 'https://drive.google.com/file/d/1CUisFbchwWjX-ansSspBBr_d54lITeIE/view',
    pageCount: null,
  },
  {
    sourceKey: MEOH,
    key: 'meoh-g11-quran-p1',
    grade: 11,
    subjects: ['quran'],
    title: { ar: 'القرآن الكريم — الصف الثاني الثانوي — الجزء الأول', en: 'Holy Quran — Secondary 2 (Grade 11) — Part 1' },
    part: 1,
    fileName: '11الصف الثاني الثانوي القرءان1.pdf',
    fileUrl: 'https://drive.google.com/file/d/16DPMlIbVX-jV2pH5kybkupvH5CVED8aX/view',
    pageCount: null,
  },
  {
    sourceKey: MEOH,
    key: 'meoh-g11-quran-p2',
    grade: 11,
    subjects: ['quran'],
    title: { ar: 'القرآن الكريم — الصف الثاني الثانوي — الجزء الثاني', en: 'Holy Quran — Secondary 2 (Grade 11) — Part 2' },
    part: 2,
    fileName: '11الصف الثاني الثانوي القرءان2.pdf',
    fileUrl: 'https://drive.google.com/file/d/1WIsB8082-uv1Guwuprpi3bawf872cEYd/view',
    pageCount: null,
  },
  {
    sourceKey: MEOH,
    key: 'meoh-g12-quran',
    grade: 12,
    subjects: ['quran'],
    title: { ar: 'القرآن الكريم — الصف الثالث الثانوي', en: 'Holy Quran — Secondary 3 (Grade 12)' },
    part: null,
    fileName: '12الصف الثالث الثانوي القرءان.pdf',
    fileUrl: 'https://drive.google.com/file/d/1GFZwX6Oynn7jTbKjFLQJVHr2NgNYe3gF/view',
    pageCount: null,
  },
];

/** The entry with this key, or undefined. */
export function catalogBook(key: string): CatalogBook | undefined {
  return CATALOG_BOOKS.find((book) => book.key === key);
}

/** The source of an entry (every entry names one of CATALOG_SOURCES — pinned by the spec). */
export function catalogSourceOf(book: CatalogBook): CatalogSource {
  const source = CATALOG_SOURCES.find((entry) => entry.key === book.sourceKey);
  if (!source) throw new Error(`catalog entry ${book.key} names an unknown source`);
  return source;
}
