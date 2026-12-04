// TEST-392 (local, provisional — TSK-089): the one engine of the bank question types — what a learner sees (no key,
// opaque keys for ordering and matching, a fixed shuffle that never shows the answer), which responses fit each type,
// the Arabic-aware comparison of a typed answer, the grading, the key once it may be shown, and a stored answer read
// back. The online exams (exams/online-grading.ts) and the lesson exercises call exactly these functions.
import { describe, expect, it } from 'vitest';
import type { EngineQuestion } from './question-engine.js';
import { gradeResponse, isCorrectResponse, itemKey, normalizeAnswerText, parseResponse, presentQuestion, revealKey, shownResponse, shuffled } from './question-engine.js';

const ids = ['0194b000-0000-7000-8000-000000000001', '0194b000-0000-7000-8000-000000000002', '0194b000-0000-7000-8000-000000000003', '0194b000-0000-7000-8000-000000000004'];

const singleChoice: EngineQuestion = {
  type: 'single_choice',
  prompt: { ar: 'كم عدد آيات سورة الفاتحة؟' },
  explanation: { ar: 'سبع آيات، وهي السبع المثاني.' },
  imageUrl: 'https://example.org/fatiha.png',
  options: [
    { id: ids[0]!, text: { ar: 'خمس' }, isCorrect: false },
    { id: ids[1]!, text: { ar: 'سبع' }, isCorrect: true, imageUrl: 'https://example.org/seven.png' },
  ],
  correctBoolean: null,
};
const trueFalse: EngineQuestion = { type: 'true_false', prompt: { ar: 'سورة الإخلاص مكية.' }, explanation: null, options: [], correctBoolean: true };
const fillBlank: EngineQuestion = {
  type: 'fill_blank',
  prompt: { ar: 'أكمل: «قُلْ هُوَ اللَّهُ ...»' },
  explanation: null,
  options: [
    { id: ids[0]!, text: { ar: 'أَحَدٌ' }, isCorrect: true },
    { id: ids[1]!, text: { ar: 'احد', en: 'ahad' }, isCorrect: true },
  ],
  correctBoolean: null,
};
const ordering: EngineQuestion = {
  type: 'ordering',
  prompt: { ar: 'رتّب سور المعوذات وما قبلها كما في المصحف' },
  explanation: null,
  options: [
    { id: ids[0]!, text: { ar: 'الإخلاص' }, isCorrect: false },
    { id: ids[1]!, text: { ar: 'الفلق' }, isCorrect: false },
    { id: ids[2]!, text: { ar: 'الناس' }, isCorrect: false },
  ],
  correctBoolean: null,
};
const matching: EngineQuestion = {
  type: 'matching',
  prompt: { ar: 'صِل السورة بعدد آياتها' },
  explanation: { ar: 'الفاتحة 7، الإخلاص 4، الفلق 5، الناس 6' },
  options: [
    { id: ids[0]!, text: { ar: 'الفاتحة' }, matchText: { ar: '7' }, isCorrect: false },
    { id: ids[1]!, text: { ar: 'الإخلاص' }, matchText: { ar: '4' }, isCorrect: false },
    { id: ids[2]!, text: { ar: 'الفلق' }, matchText: { ar: '5' }, isCorrect: false },
    { id: ids[3]!, text: { ar: 'الناس' }, matchText: { ar: '6' }, isCorrect: false },
  ],
  correctBoolean: null,
};

const leftKeys = (question: EngineQuestion) => question.options.map((option) => itemKey(option.id, 'left'));
const pairsOf = (question: EngineQuestion) => Object.fromEntries(question.options.map((option) => [itemKey(option.id, 'left'), itemKey(option.id, 'right')]));

describe('presentQuestion()', () => {
  it('shows a single-choice question with its options and images, never a key', () => {
    const shown = presentQuestion(singleChoice, 'attempt:q1');
    expect(shown).toEqual({
      type: 'single_choice',
      prompt: singleChoice.prompt,
      imageUrl: 'https://example.org/fatiha.png',
      options: [
        { id: ids[0], text: { ar: 'خمس' }, imageUrl: null },
        { id: ids[1], text: { ar: 'سبع' }, imageUrl: 'https://example.org/seven.png' },
      ],
      items: [],
      matches: [],
    });
    expect(JSON.stringify(shown)).not.toMatch(/isCorrect|explanation|correct/);
  });

  it('names ordering items by opaque keys in a fixed shuffle that is never the answer', () => {
    const shown = presentQuestion(ordering, 'attempt:q2');
    expect(shown.options).toEqual([]);
    expect(shown.items.map((item) => item.key).sort()).toEqual([...leftKeys(ordering)].sort());
    expect(shown.items.map((item) => item.key)).not.toEqual(leftKeys(ordering));
    expect(JSON.stringify(shown)).not.toContain(ids[0]!);
    // The same seed shows the same order (a reload); another seed may show another.
    expect(presentQuestion(ordering, 'attempt:q2')).toEqual(shown);
    for (const seed of ['a', 'b', 'c', 'd', 'e']) expect(presentQuestion(ordering, seed).items.map((item) => item.key)).not.toEqual(leftKeys(ordering));
  });

  it('shows the two sides of a matching question shuffled apart, never pair by pair', () => {
    for (const seed of ['s1', 's2', 's3', 's4', 's5', 's6']) {
      const shown = presentQuestion(matching, seed);
      expect(shown.items).toHaveLength(4);
      expect(shown.matches.map((match) => match.text.ar).sort()).toEqual(['4', '5', '6', '7']);
      const aligned = shown.items.every((item, index) => pairsOf(matching)[item.key] === shown.matches[index]!.key);
      expect(aligned).toBe(false);
      expect(JSON.stringify(shown)).not.toMatch(/0194b000/);
    }
  });

  it('shows a fill-in-the-blank question without its accepted answers', () => {
    const shown = presentQuestion(fillBlank, 'x');
    expect(shown.options).toEqual([]);
    expect(JSON.stringify(shown)).not.toContain('أَحَدٌ');
  });

  it('shuffles deterministically and never keeps the original order of two or more entries', () => {
    expect(shuffled([1], 'x')).toEqual([1]);
    expect(shuffled([1, 2], 'x')).toEqual([2, 1]);
    expect(shuffled([1, 2, 3, 4, 5], 'seed')).toEqual(shuffled([1, 2, 3, 4, 5], 'seed'));
  });
});

describe('parseResponse()', () => {
  it('accepts exactly the field of the question’s type', () => {
    expect(parseResponse(singleChoice, { optionId: ids[1] })).toEqual({ ok: true, response: { optionId: ids[1] } });
    expect(parseResponse(singleChoice, { optionId: ids[3] })).toEqual({ ok: false, problem: 'option_unknown' });
    expect(parseResponse(singleChoice, { value: true })).toEqual({ ok: false, problem: 'unexpected_field' });
    expect(parseResponse(trueFalse, { value: false })).toEqual({ ok: true, response: { value: false } });
    expect(parseResponse(trueFalse, { value: 'true' })).toEqual({ ok: false, problem: 'value_required' });
    expect(parseResponse(fillBlank, { text: 'أحد' })).toEqual({ ok: true, response: { text: 'أحد' } });
    expect(parseResponse(fillBlank, { text: '   ' })).toEqual({ ok: false, problem: 'text_required' });
    expect(parseResponse(fillBlank, { text: 'x'.repeat(501) })).toEqual({ ok: false, problem: 'text_too_long' });
    expect(parseResponse(fillBlank, [])).toEqual({ ok: false, problem: 'not_an_object' });
  });

  it('wants every ordering item exactly once, by its key', () => {
    const keys = leftKeys(ordering);
    expect(parseResponse(ordering, { order: [...keys].reverse() }).ok).toBe(true);
    expect(parseResponse(ordering, { order: keys.slice(0, 2) })).toEqual({ ok: false, problem: 'order_invalid' });
    expect(parseResponse(ordering, { order: [keys[0], keys[0], keys[1]] })).toEqual({ ok: false, problem: 'order_invalid' });
    expect(parseResponse(ordering, { order: ids.slice(0, 3) })).toEqual({ ok: false, problem: 'order_invalid' });
    expect(parseResponse(ordering, { order: 'x' })).toEqual({ ok: false, problem: 'order_required' });
  });

  it('wants every matching item paired once, each right side used once', () => {
    const pairs = pairsOf(matching);
    expect(parseResponse(matching, { pairs }).ok).toBe(true);
    const [first, second] = Object.keys(pairs);
    expect(parseResponse(matching, { pairs: { [first!]: pairs[first!] } })).toEqual({ ok: false, problem: 'pairs_invalid' });
    expect(parseResponse(matching, { pairs: { ...pairs, [second!]: pairs[first!] } })).toEqual({ ok: false, problem: 'pairs_invalid' });
    expect(parseResponse(matching, { pairs: { ...pairs, other: pairs[first!] } })).toEqual({ ok: false, problem: 'pairs_invalid' });
    expect(parseResponse(matching, { pairs: [] })).toEqual({ ok: false, problem: 'pairs_required' });
  });
});

describe('normalizeAnswerText()', () => {
  it('drops tashkeel, Quranic marks and tatweel, unifies alef, collapses spaces and trims punctuation', () => {
    expect(normalizeAnswerText('قُلْ هُوَ اللَّهُ أَحَدٌ')).toBe(normalizeAnswerText('قل هو الله احد'));
    expect(normalizeAnswerText('  الـفـاتـحـة  ')).toBe('الفاتحة');
    expect(normalizeAnswerText('إياك')).toBe('اياك');
    expect(normalizeAnswerText('آمين')).toBe('امين');
    expect(normalizeAnswerText('«الناس».')).toBe('الناس');
    expect(normalizeAnswerText('Al  Fatiha')).toBe('al fatiha');
  });

  it('keeps «ة/ه» and «ى/ي» apart', () => {
    expect(normalizeAnswerText('رحمة')).not.toBe(normalizeAnswerText('رحمه'));
    expect(normalizeAnswerText('هدى')).not.toBe(normalizeAnswerText('هدي'));
  });
});

describe('grading', () => {
  it('grades each type all or nothing', () => {
    expect(gradeResponse(singleChoice, { optionId: ids[1] })).toEqual({ ok: true, correct: true });
    expect(gradeResponse(singleChoice, { optionId: ids[0] })).toEqual({ ok: true, correct: false });
    expect(gradeResponse(trueFalse, { value: true }).correct).toBe(true);
    expect(gradeResponse(fillBlank, { text: 'أحدٌ' }).correct).toBe(true);
    expect(gradeResponse(fillBlank, { text: ' AHAD ' }).correct).toBe(true);
    expect(gradeResponse(fillBlank, { text: 'الصمد' }).correct).toBe(false);
    expect(gradeResponse(ordering, { order: leftKeys(ordering) }).correct).toBe(true);
    expect(gradeResponse(ordering, { order: [leftKeys(ordering)[1], leftKeys(ordering)[0], leftKeys(ordering)[2]] }).correct).toBe(false);
    expect(gradeResponse(matching, { pairs: pairsOf(matching) }).correct).toBe(true);
    const keys = Object.keys(pairsOf(matching));
    const swapped = { ...pairsOf(matching), [keys[0]!]: pairsOf(matching)[keys[1]!]!, [keys[1]!]: pairsOf(matching)[keys[0]!]! };
    expect(gradeResponse(matching, { pairs: swapped }).correct).toBe(false);
    // A malformed response is wrong, never an error.
    expect(gradeResponse(matching, { order: [] })).toEqual({ ok: false, correct: false });
  });

  it('never takes a response of another type as correct', () => {
    expect(isCorrectResponse(fillBlank, { optionId: ids[0]! })).toBe(false);
    expect(isCorrectResponse(trueFalse, { text: 'true' })).toBe(false);
  });
});

describe('revealKey() and shownResponse()', () => {
  it('names the key in the field of each type, with the explanation', () => {
    expect(revealKey(singleChoice)).toMatchObject({ correctOptionId: ids[1], correctAnswer: null, acceptedAnswers: null, correctOrder: null, correctPairs: null, explanation: singleChoice.explanation });
    expect(revealKey(trueFalse)).toMatchObject({ correctAnswer: true, correctOptionId: null });
    expect(revealKey(fillBlank).acceptedAnswers).toEqual([{ ar: 'أَحَدٌ' }, { ar: 'احد', en: 'ahad' }]);
    expect(revealKey(ordering).correctOrder).toEqual(leftKeys(ordering));
    expect(revealKey(matching).correctPairs).toEqual(pairsOf(matching));
  });

  it('reads a stored answer back field by field, ignoring anything else', () => {
    expect(shownResponse({ text: 'أحد' })).toEqual({ optionId: null, value: null, text: 'أحد', order: null, pairs: null });
    expect(shownResponse({ order: ['a', 'b'] }).order).toEqual(['a', 'b']);
    expect(shownResponse({ order: ['a', 1] }).order).toBeNull();
    expect(shownResponse({ pairs: { a: 'b' } }).pairs).toEqual({ a: 'b' });
    expect(shownResponse(null)).toEqual({ optionId: null, value: null, text: null, order: null, pairs: null });
  });
});
