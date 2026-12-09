// TEST-360 (unit part) — MOD-21: the pure rules of the school structure, no database.
import { describe, expect, it } from 'vitest';
import { COURSE_CODE_PATTERN } from '../courses/courses.validation.js';
import { classScopeWhere, distinct, hasRecords, isTaught, NOT_DIPLOMA_CLASS, NOT_SCHOOL_CLASS, readableCourseWhere, SCHOOL_CLASS, schoolCode, sectionSubjectName, taughtClassWhere, teachingRowWhere, totalResults } from './school.policy.js';

const on = { isActive: true };
const off = { isActive: false };

describe('the hidden course and class of a subject of a section (TEST-360)', () => {
  it('names them subject — grade — section, in a locale only when the three parts have it', () => {
    const subject = { ar: 'القرآن الكريم', en: 'Quran', tr: 'Kuran' };
    const grade = { ar: 'الصف الأول', en: 'Grade 1' };
    const section = { ar: 'الشعبة أ', en: 'Section A', tr: 'A Şubesi' };
    expect(sectionSubjectName(subject, grade, section)).toEqual({ ar: 'القرآن الكريم — الصف الأول — الشعبة أ', en: 'Quran — Grade 1 — Section A' });
    expect(sectionSubjectName(subject, { ar: 'الصف الأول' }, section)).toEqual({ ar: 'القرآن الكريم — الصف الأول — الشعبة أ' });
  });

  it('gives them a random code the course and class columns accept', () => {
    const code = schoolCode((size) => Uint8Array.from({ length: size }, (_, index) => index * 25));
    expect(code).toMatch(/^SCH-[A-HJ-NP-Z2-9]{10}$/);
    expect(code).toMatch(COURSE_CODE_PATTERN);
    expect(schoolCode((size) => new Uint8Array(size))).toBe('SCH-AAAAAAAAAA');
    expect(schoolCode((size) => new Uint8Array(size).fill(255))).toBe('SCH-9999999999');
  });
});

describe('when a subject is taught (TEST-360)', () => {
  it('needs the subject, its section and its grade active', () => {
    expect(isTaught(on, on, on)).toBe(true);
    expect(isTaught(off, on, on)).toBe(false);
    expect(isTaught(on, off, on)).toBe(false);
    expect(isTaught(on, on, off)).toBe(false);
  });

  it('is deleted only while it holds nothing', () => {
    const none = { lessons: 0, exams: 0, assignments: 0, grades: 0, finance: 0, progress: 0 };
    expect(hasRecords(none)).toBe(false);
    for (const key of Object.keys(none)) expect(hasRecords({ ...none, [key]: 1 }), key).toBe(true);
  });
});

describe('the results of a student in a subject (TEST-360)', () => {
  it('adds the scores up, counts an absence as 0 and leaves an excused exam out', () => {
    expect(
      totalResults([
        { status: 'scored', score: 17.5, maxScore: 20 },
        { status: 'absent', score: null, maxScore: 10 },
        { status: 'excused', score: null, maxScore: 50 },
      ]),
    ).toEqual({ exams: 2, score: 17.5, maxScore: 30, percent: 58.33 });
  });

  it('answers no percentage without a counted exam, and adds decimals exactly', () => {
    expect(totalResults([])).toEqual({ exams: 0, score: 0, maxScore: 0, percent: null });
    expect(totalResults([{ status: 'excused', score: null, maxScore: 10 }])).toEqual({ exams: 0, score: 0, maxScore: 0, percent: null });
    expect(
      totalResults([
        { status: 'scored', score: 0.1, maxScore: 1 },
        { status: 'scored', score: 0.2, maxScore: 1 },
      ]),
    ).toEqual({ exams: 2, score: 0.3, maxScore: 2, percent: 15 });
  });
});

describe('keeping the school apart from the courses (TEST-360)', () => {
  it('lists every class by default, the courses’ or the school’s alone when asked', () => {
    expect(classScopeWhere(undefined)).toEqual({});
    expect(classScopeWhere('include')).toEqual({});
    // TSK-098: `exclude` leaves out a diploma batch's classes too.
    expect(classScopeWhere('exclude')).toEqual({ AND: [NOT_SCHOOL_CLASS, NOT_DIPLOMA_CLASS] });
    expect(classScopeWhere('only')).toEqual(SCHOOL_CLASS);
  });

  it('opens a hidden course to the teachers of its class alone', () => {
    // TSK-097: a class of a closed school year is the school's too (it left its section subject).
    const open = { OR: [{ sectionSubjects: { none: {} }, schoolYears: { none: {} } }, { sectionSubjects: { some: { isActive: true, section: { isActive: true, grade: { isActive: true } } } } }] };
    expect(taughtClassWhere('u1')).toEqual({ AND: [{ teachers: { some: { teacherUserId: 'u1' } } }, open] });
    expect(teachingRowWhere('u1')).toEqual({ teacherUserId: 'u1', class: open });
    const teacher = { teachers: { some: { teacherUserId: 'u1', teacher: { roles: { some: { role: { key: 'teacher' } } } } } } };
    expect(readableCourseWhere('u1')).toEqual({ OR: [{ sectionSubject: { is: null } }, { classes: { some: { AND: [teacher, open] } } }] });
  });

  it('reads a batch that names an id twice as once, in order', () => {
    expect(distinct(['b', 'a', 'b'])).toEqual(['b', 'a']);
  });
});
