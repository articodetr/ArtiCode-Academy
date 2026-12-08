// TEST-399 — the rules of the school year (TSK-097, roadmap §4w): a student's year from the final grades, the result
// of a closing, the next grade's same-named section, the suggested name and an invoice's payment state.
import { describe, expect, it } from 'vitest';
import { Prisma } from '../generated/prisma/client.js';
import { normalizeYearName, sameNamedSection, yearOutcome, yearResultOf } from './school-years.policy.js';
import type { YearFinal, YearSubject } from './school-years.policy.js';
import { invoiceState, suggestedYearName } from './school-years.service.js';

const subject = (id: string, taught = true): YearSubject => ({ sectionSubjectId: id, classId: `c-${id}`, taught, subject: { code: id.toUpperCase(), name: { ar: id } } });
const pass = (percent: number): YearFinal => ({ percent, label: { ar: 'ناجح' }, letter: 'B', isPass: true });
const fail = (percent: number): YearFinal => ({ percent, label: { ar: 'راسب' }, letter: 'F', isPass: false });

describe('the school year (TSK-097, TEST-399)', () => {
  it('passes a student only when every taught subject has a passing final grade', () => {
    const finals = new Map([
      ['c-math', pass(80)],
      ['c-arabic', pass(91.25)],
    ]);
    const passed = yearOutcome([subject('math'), subject('arabic')], (classId) => finals.get(classId));
    expect(passed).toMatchObject({ passed: true, average: 85.63, failing: [] });
    expect(passed.subjects.map((line) => [line.sectionSubjectId, line.percent, line.isPass])).toEqual([
      ['math', 80, true],
      ['arabic', 91.25, true],
    ]);

    // A failed subject and a subject without a final grade both keep the student back, and both are named.
    const finals2 = new Map([['c-math', fail(40)]]);
    const held = yearOutcome([subject('math'), subject('arabic')], (classId) => finals2.get(classId));
    expect(held.passed).toBe(false);
    expect(held.average).toBe(40);
    expect(held.failing.map((line) => line.sectionSubjectId)).toEqual(['math', 'arabic']);
  });

  it('lists a subject that is not taught any more only when it holds a grade, and it never decides the result', () => {
    const finals = new Map([
      ['c-math', pass(70)],
      ['c-art', fail(20)],
    ]);
    const outcome = yearOutcome([subject('math'), subject('art', false), subject('music', false)], (classId) => finals.get(classId));
    expect(outcome.subjects.map((line) => line.sectionSubjectId)).toEqual(['math', 'art']);
    expect(outcome.passed).toBe(true);
    expect(outcome.average).toBe(45);
  });

  it('never passes a section without a taught subject', () => {
    expect(yearOutcome([], () => undefined)).toEqual({ subjects: [], average: null, passed: false, failing: [] });
  });

  it('promotes the chosen students, marks them completed in the last grade, and the others repeat', () => {
    expect(yearResultOf(true, true)).toBe('promoted');
    expect(yearResultOf(true, false)).toBe('completed');
    expect(yearResultOf(false, true)).toBe('repeated');
    expect(yearResultOf(false, false)).toBe('repeated');
  });

  it('finds the active section of the next grade with the same Arabic name', () => {
    const sections = [
      { id: 'a-old', name: { ar: 'أ' }, isActive: false },
      { id: 'b', name: { ar: 'ب' }, isActive: true },
      { id: 'a', name: { ar: ' أ ' }, isActive: true },
    ];
    expect(sameNamedSection({ ar: 'أ' }, sections)?.id).toBe('a');
    expect(sameNamedSection({ ar: 'ج' }, sections)).toBeNull();
  });

  it('offers the school year of today and tidies a typed name', () => {
    expect(suggestedYearName('2026-12-08')).toBe('2026/2027');
    expect(suggestedYearName('2027-06-30')).toBe('2026/2027');
    expect(suggestedYearName('2027-07-01')).toBe('2027/2028');
    expect(normalizeYearName('  2026 /  2027 ')).toBe('2026/2027');
    expect(normalizeYearName(' العام   الدراسي 2026 ')).toBe('العام الدراسي 2026');
  });

  it('reads an invoice for an activation: a cancelled one is waived, an issued one counts its balance', () => {
    const invoice = (status: 'issued' | 'cancelled', total: number, paid: number) => ({
      id: 'i',
      number: 'INV-2026-00001',
      status,
      totalAmount: new Prisma.Decimal(total),
      paidAmount: new Prisma.Decimal(paid),
      currency: 'SAR',
    });
    expect(invoiceState(invoice('issued', 500, 0))).toMatchObject({ paymentState: 'unpaid', balance: '500.00' });
    expect(invoiceState(invoice('issued', 500, 200))).toMatchObject({ paymentState: 'partial', paid: '200.00', balance: '300.00' });
    expect(invoiceState(invoice('issued', 500, 500))).toMatchObject({ paymentState: 'paid', balance: '0.00' });
    expect(invoiceState(invoice('cancelled', 500, 0))).toMatchObject({ paymentState: 'not_required' });
  });
});
