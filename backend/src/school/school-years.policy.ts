// TSK-097 — the rules of a school year (roadmap §4w, D-R219..D-R225) as pure functions, unit-tested in
// school-years.policy.spec.ts. Nothing here reads the database.
import type { LocalizedText } from '../authorization/localized-text.js';

/** The year's name as the office types it («2026/2027»): trimmed, 1..40 characters (the CHECK of school_year_closings). */
export const YEAR_NAME_MAX = 40;

export function normalizeYearName(value: string): string {
  return value.trim().replace(/\s*\/\s*/g, '/').replace(/\s+/g, ' ');
}

/** One subject of the section as the year record sees it. */
export interface YearSubject {
  sectionSubjectId: string;
  classId: string;
  /** Taught now (it, the section and the grade active): only these decide a promotion. */
  taught: boolean;
  subject: { code: string; name: LocalizedText };
}

/** The final grade a teacher fixed in a subject's class for one student (MOD-09, `final_grades`). */
export interface YearFinal {
  percent: number;
  label: LocalizedText;
  letter: string | null;
  isPass: boolean;
}

/** One line of the frozen record (the `subjects` JSON of school_year_records). */
export interface YearRecordSubject {
  sectionSubjectId: string;
  subject: { code: string; name: LocalizedText };
  percent: number | null;
  label: LocalizedText | null;
  letter: string | null;
  isPass: boolean | null;
}

export interface YearOutcome {
  subjects: YearRecordSubject[];
  /** The mean of the subjects' final percents, two decimals; null without any final grade. */
  average: number | null;
  /** Every taught subject has a passing final grade (D-R220) — and there is at least one taught subject. */
  passed: boolean;
  /** The taught subjects without a passing final grade (failed or not fixed yet). */
  failing: YearRecordSubject[];
}

const round2 = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

/**
 * A student's year from the section's subjects and their final grades: every taught subject is listed, and a subject
 * that is not taught any more only when it holds a final grade for this student (it was taught part of the year).
 */
export function yearOutcome(subjects: readonly YearSubject[], finalOf: (classId: string) => YearFinal | undefined): YearOutcome {
  const lines: YearRecordSubject[] = [];
  const failing: YearRecordSubject[] = [];
  let taughtCount = 0;
  for (const subject of subjects) {
    const final = finalOf(subject.classId);
    if (!subject.taught && !final) continue;
    const line: YearRecordSubject = {
      sectionSubjectId: subject.sectionSubjectId,
      subject: subject.subject,
      percent: final ? final.percent : null,
      label: final ? final.label : null,
      letter: final ? final.letter : null,
      isPass: final ? final.isPass : null,
    };
    lines.push(line);
    if (subject.taught) {
      taughtCount += 1;
      if (line.isPass !== true) failing.push(line);
    }
  }
  const percents = lines.map((line) => line.percent).filter((value): value is number => value !== null);
  const average = percents.length > 0 ? round2(percents.reduce((sum, value) => sum + value, 0) / percents.length) : null;
  return { subjects: lines, average, passed: taughtCount > 0 && failing.length === 0, failing };
}

/** What the closing writes for a student: promoted (a next grade exists), completed (the last grade) or repeated. */
export type YearResult = 'promoted' | 'repeated' | 'completed';

export function yearResultOf(selected: boolean, hasNextGrade: boolean): YearResult {
  if (!selected) return 'repeated';
  return hasNextGrade ? 'promoted' : 'completed';
}

/** The section of the next grade a promotion goes to (D-R220): the active one whose Arabic name is this section's. */
export function sameNamedSection<T extends { name: LocalizedText; isActive: boolean }>(sectionName: LocalizedText, candidates: readonly T[]): T | null {
  const key = sectionName.ar.trim();
  return candidates.find((candidate) => candidate.isActive && candidate.name.ar.trim() === key) ?? null;
}
