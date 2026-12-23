// TEST-381 (unit part) — MOD-22: the pure rules of the library: the review states, the links, a lesson's books and
// the name matching that pre-selects where a catalog entry goes. No database.
import { describe, expect, it } from 'vitest';
import { catalogBook } from './library.catalog.js';
import {
  allowedBookActions,
  duplicateLinks,
  isCatalogGrade,
  lessonBookProblems,
  linkServes,
  matchGrade,
  matchSubjects,
  nextBookStatus,
  normalizeName,
  pagesBeyond,
  planLinks,
  publishProblems,
  sameLessonBooks,
} from './library.policy.js';
import type { LessonBookRef } from './library.policy.js';

describe('the review states of a book (TEST-381)', () => {
  it('moves a draft to published or archived, a published book back to draft or to archived, and restores an archived one as a draft', () => {
    expect(nextBookStatus('draft', 'publish')).toBe('published');
    expect(nextBookStatus('draft', 'archive')).toBe('archived');
    expect(nextBookStatus('published', 'unpublish')).toBe('draft');
    expect(nextBookStatus('published', 'archive')).toBe('archived');
    expect(nextBookStatus('archived', 'restore')).toBe('draft');
    expect(nextBookStatus('archived', 'publish')).toBeNull();
    expect(nextBookStatus('published', 'publish')).toBeNull();
    expect(nextBookStatus('draft', 'restore')).toBeNull();
    expect(allowedBookActions('draft')).toEqual(['publish', 'archive']);
    expect(allowedBookActions('published')).toEqual(['unpublish', 'archive']);
    expect(allowedBookActions('archived')).toEqual(['restore']);
  });

  it('publishes a book with its file or at least its source page', () => {
    expect(publishProblems({ fileUrl: null, sourceUrl: null })).toEqual(['fileUrl']);
    expect(publishProblems({ fileUrl: 'https://a.example/b.pdf', sourceUrl: null })).toEqual([]);
    expect(publishProblems({ fileUrl: null, sourceUrl: 'https://a.example/books' })).toEqual([]);
  });
});

describe('the links of a book (TEST-381)', () => {
  const s1 = 'subject-1';
  const g1 = 'grade-1';
  const a = { subjectId: s1, gradeId: g1, sectionId: null };
  const b = { subjectId: 'subject-2', gradeId: g1, sectionId: null };
  const c = { subjectId: s1, gradeId: g1, sectionId: 'section-a' };

  it('finds a target named twice — every section and one section are two targets', () => {
    expect(duplicateLinks([a, b, c])).toEqual([]);
    expect(duplicateLinks([a, b, { ...a }, c, { ...b }])).toEqual([a, b]);
  });

  it('plans the smallest change from the stored links', () => {
    const stored = [
      { id: 'l1', ...a },
      { id: 'l2', ...b },
    ];
    expect(planLinks(stored, [a, b])).toEqual({ add: [], remove: [] });
    const plan = planLinks(stored, [b, c]);
    expect(plan.add).toEqual([c]);
    expect(plan.remove.map((link) => link.id)).toEqual(['l1']);
    expect(planLinks(stored, []).remove).toHaveLength(2);
  });

  it('serves a section of the same subject and grade through a link to every section or to that section only', () => {
    const target = { subjectId: s1, gradeId: g1, sectionId: 'section-a' };
    expect(linkServes(a, target)).toBe(true);
    expect(linkServes(c, target)).toBe(true);
    expect(linkServes({ ...c, sectionId: 'section-b' }, target)).toBe(false);
    expect(linkServes(b, target)).toBe(false);
    // Another grade never serves it (D-R187).
    expect(linkServes({ ...a, gradeId: 'grade-2' }, target)).toBe(false);
  });
});

describe('the books of a lesson (TEST-381)', () => {
  const ref = (over: Partial<LessonBookRef> = {}): LessonBookRef => ({ bookId: 'book-1', unit: null, pageFrom: null, pageTo: null, visibleToLearners: true, ...over });

  it('refuses a last page without a first one, or before it, and more than ten books', () => {
    expect(lessonBookProblems([ref(), ref({ pageFrom: 3, pageTo: 3 }), ref({ pageFrom: 3 })])).toEqual([]);
    expect(lessonBookProblems([ref({ pageTo: 4 }), ref({ pageFrom: 5, pageTo: 4 })])).toEqual(['[0] pageTo needs pageFrom', '[1] pageTo before pageFrom']);
    expect(lessonBookProblems(Array.from({ length: 11 }, () => ref()))).toEqual(['at most 10 books']);
  });

  it('finds the pages beyond a counted book, and accepts any page of a book without a count', () => {
    const counts = new Map<string, number | null>([
      ['book-1', 98],
      ['book-2', null],
    ]);
    expect(pagesBeyond([ref({ pageFrom: 98 }), ref({ bookId: 'book-2', pageFrom: 4000 })], counts)).toEqual([]);
    expect(pagesBeyond([ref({ pageFrom: 90, pageTo: 99 }), ref({ pageFrom: 99 })], counts)).toEqual([
      { index: 0, bookId: 'book-1', pageCount: 98 },
      { index: 1, bookId: 'book-1', pageCount: 98 },
    ]);
  });

  it('compares two lists in order', () => {
    expect(sameLessonBooks([ref()], [ref()])).toBe(true);
    expect(sameLessonBooks([ref(), ref({ bookId: 'book-2' })], [ref({ bookId: 'book-2' }), ref()])).toBe(false);
    expect(sameLessonBooks([ref()], [ref({ visibleToLearners: false })])).toBe(false);
    expect(sameLessonBooks([ref()], [])).toBe(false);
  });
});

describe('matching an entry with the academy’s grades and subjects (TEST-381)', () => {
  it('reduces a name: diacritics, the forms of alef, ya, ta marbuta and hamza, punctuation and a trailing «الأساسي»', () => {
    expect(normalizeName('الصف الأول')).toBe(normalizeName('الصف الاول'));
    expect(normalizeName('الصفّ الأوّل الأساسي')).toBe(normalizeName('الصف الأول'));
    expect(normalizeName('القرآن الكريم')).toBe(normalizeName('القران الكريم'));
    expect(normalizeName('القرءان الكريم')).toBe(normalizeName('القرآن الكريم'));
    expect(normalizeName('التربية الإسلامية')).toBe(normalizeName('التربيه الاسلاميه'));
    expect(normalizeName('Grade 1')).toBe('grade 1');
  });

  it('matches exactly one grade by its Arabic or English name, never a guess between two', () => {
    const grades = [
      { id: 'g1', names: ['الصف الاول'] },
      { id: 'g2', names: ['الصف الثاني', 'Grade 2'] },
    ];
    expect(matchGrade(grades, 1)?.id).toBe('g1');
    expect(matchGrade(grades, 2)?.id).toBe('g2');
    expect(matchGrade(grades, 3)).toBeNull();
    expect(matchGrade([...grades, { id: 'g1b', names: ['Grade 1'] }], 1)).toBeNull();
    expect(isCatalogGrade(grades[0]!, 1)).toBe(true);
    // The first secondary grade is not the first basic one.
    expect(isCatalogGrade(grades[0]!, 10)).toBe(false);
    expect(isCatalogGrade({ id: 'x', names: ['الصف الأول الثانوي'] }, 1)).toBe(false);
  });

  it('pre-selects the academy’s subjects of a shared book, and leaves a subject it cannot tell to the office', () => {
    const subjects = [
      { id: 'q', names: ['القرآن الكريم'] },
      { id: 'i', names: ['التربية الاسلامية', 'Islamic Education'] },
      { id: 'n', names: ['الرياضيات'] },
    ];
    const shared = catalogBook('meoh-g01-quran-islamic-p1')!;
    expect(matchSubjects(subjects, shared).map((entry) => [entry.key, entry.match?.id ?? null])).toEqual([
      ['quran', 'q'],
      ['islamic', 'i'],
    ]);
    const national = catalogBook('meoh-g05-national')!;
    expect(matchSubjects(subjects, national)).toEqual([{ key: 'national', match: null }]);
  });

  it('CH-0462: pre-selects «اللغة العربية» for an Arabic book, and never «التربية الوطنية» for a Social Studies book', () => {
    const subjects = [
      { id: 'a', names: ['اللغه العربيه', 'Arabic Language'] },
      { id: 'n', names: ['التربية الوطنية'] },
    ];
    expect(matchSubjects(subjects, catalogBook('meoh-g01-arabic-p1')!).map((entry) => [entry.key, entry.match?.id ?? null])).toEqual([['arabic', 'a']]);
    // The source calls the grade-3 book «الاجتماعيات»: without a subject of that name the office picks one itself.
    expect(matchSubjects(subjects, catalogBook('meoh-g03-social')!)).toEqual([{ key: 'social', match: null }]);
    expect(matchSubjects([...subjects, { id: 's', names: ['الاجتماعيات'] }], catalogBook('meoh-g04-social')!).map((entry) => entry.match?.id ?? null)).toEqual(['s']);
  });
});
