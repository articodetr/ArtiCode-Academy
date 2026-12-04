// The ONE engine of the bank question types (MOD-09 phase 2, extended by TSK-089 — local, roadmap §4u): how a frozen
// question is shown to a learner, which responses fit it, whether a response is correct, and what its key is once the
// release rules allow it. The online exams (exams/online-grading.ts) and the lesson exercises (exercises/*) both call
// it, so a type is graded the same way everywhere. Pure — no Nest, no Prisma; unit-tested in question-engine.spec.ts.
//
//   - single_choice: `{ optionId }`, the learner sees the options' ids (as since MOD-09 phase 2) WITHOUT `isCorrect`.
//   - true_false: `{ value }`.
//   - fill_blank (TSK-089): `{ text }`; correct when it equals one accepted answer (an option of the question) after
//     `normalizeAnswerText()` — spaces collapsed, Arabic diacritics and tatweel dropped, the forms of alef unified,
//     Latin letters lower-cased. The accepted answers are never shown before the key may be.
//   - ordering (TSK-089): the options in their correct order; the learner gets them shuffled under OPAQUE keys
//     (`itemKey()` — never the option ids, whose UUIDv7 order would give the answer away) and answers `{ order: [key…] }`;
//     correct only when the whole order is (all or nothing).
//   - matching (TSK-089): each option a pair (`text` ↔ `matchText`); the learner gets the left sides and the right
//     sides, each shuffled under its own opaque keys, and answers `{ pairs: { leftKey: rightKey } }`; correct only when
//     every pair is (all or nothing).
//   - An image (TSK-089) is an attribute of the prompt and of a `single_choice` option — it changes no grading.
//   - The shuffle is deterministic from a seed (the attempt and the question), so a reload shows the same order.
import { createHash } from 'node:crypto';
import type { LocalizedText } from '../authorization/localized-text.js';

export const ENGINE_TYPES = ['single_choice', 'true_false', 'fill_blank', 'ordering', 'matching'] as const;
export type EngineType = (typeof ENGINE_TYPES)[number];

/** A frozen option: its id, text and key; `matchText` for a matching pair, `imageUrl` for a picture option. */
export interface EngineOption {
  id: string;
  text: LocalizedText;
  isCorrect: boolean;
  matchText?: LocalizedText | null;
  imageUrl?: string | null;
}

/** A frozen question as the engine reads it (exams/exams.online.ts QuestionSnapshot is this shape). */
export interface EngineQuestion {
  type: EngineType;
  prompt: LocalizedText;
  explanation: LocalizedText | null;
  imageUrl?: string | null;
  options: EngineOption[];
  correctBoolean: boolean | null;
}

// ---------------------------------------------------------------------------
// What a learner sees
// ---------------------------------------------------------------------------

export interface PresentedOption {
  id: string;
  text: LocalizedText;
  imageUrl: string | null;
}

export interface PresentedItem {
  /** Opaque: what a response names; never an option id. */
  key: string;
  text: LocalizedText;
}

export interface PresentedQuestion {
  type: EngineType;
  prompt: LocalizedText;
  imageUrl: string | null;
  /** single_choice only: the options in display order, WITHOUT their key. */
  options: PresentedOption[];
  /** ordering: the items shuffled; matching: the left sides shuffled; [] otherwise. */
  items: PresentedItem[];
  /** matching: the right sides shuffled; [] otherwise. */
  matches: PresentedItem[];
}

/** The opaque key of one side of an option (left = the item, right = a matching option's other side). */
export function itemKey(optionId: string, side: 'left' | 'right'): string {
  return createHash('sha256').update(`${optionId}:${side}`).digest('hex').slice(0, 16);
}

function seededRandom(seed: string): () => number {
  let state = createHash('sha256').update(seed).digest().readUInt32LE(0) || 1;
  return () => {
    // mulberry32
    state = (state + 0x6d2b79f5) | 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

/** A deterministic shuffle; with two or more entries it never returns the original order (else the answer would show). */
export function shuffled<T>(list: readonly T[], seed: string): T[] {
  const next = [...list];
  if (next.length < 2) return next;
  const random = seededRandom(seed);
  for (let index = next.length - 1; index > 0; index -= 1) {
    const other = Math.floor(random() * (index + 1));
    [next[index], next[other]] = [next[other]!, next[index]!];
  }
  if (next.every((entry, index) => entry === list[index])) next.push(next.shift()!);
  return next;
}

/** The question as a learner may see it — no key of any type. */
export function presentQuestion(question: EngineQuestion, seed: string): PresentedQuestion {
  const base = { type: question.type, prompt: question.prompt, imageUrl: question.imageUrl ?? null, options: [] as PresentedOption[], items: [] as PresentedItem[], matches: [] as PresentedItem[] };
  if (question.type === 'single_choice') {
    return { ...base, options: question.options.map((option) => ({ id: option.id, text: option.text, imageUrl: option.imageUrl ?? null })) };
  }
  if (question.type === 'ordering') {
    return { ...base, items: shuffled(question.options, `${seed}:items`).map((option) => ({ key: itemKey(option.id, 'left'), text: option.text })) };
  }
  if (question.type === 'matching') {
    const left = shuffled(question.options, `${seed}:left`);
    const right = shuffled(question.options, `${seed}:right`);
    // Never side by side: a right column in the left column's order would give every pair away.
    if (right.length > 1 && right.every((option, index) => option.id === left[index]!.id)) right.push(right.shift()!);
    return {
      ...base,
      items: left.map((option) => ({ key: itemKey(option.id, 'left'), text: option.text })),
      matches: right.map((option) => ({ key: itemKey(option.id, 'right'), text: option.matchText ?? { ar: '' } })),
    };
  }
  return base;
}

// ---------------------------------------------------------------------------
// Responses
// ---------------------------------------------------------------------------

export type EngineResponse = { optionId: string } | { value: boolean } | { text: string } | { order: string[] } | { pairs: Record<string, string> };

export type ResponseProblem =
  | 'not_an_object'
  | 'option_required'
  | 'option_unknown'
  | 'value_required'
  | 'text_required'
  | 'text_too_long'
  | 'order_required'
  | 'order_invalid'
  | 'pairs_required'
  | 'pairs_invalid'
  | 'unexpected_field';

export type ParsedResponse = { ok: true; response: EngineResponse } | { ok: false; problem: ResponseProblem };

/** The longest typed answer of a fill-in-the-blank question. */
export const FILL_BLANK_ANSWER_MAX = 500;

function onlyKey(record: Record<string, unknown>, key: string): boolean {
  return Object.keys(record).every((name) => name === key);
}

/** Checks a response against the frozen question it answers (the shape and the keys it names). */
export function parseResponse(question: EngineQuestion, raw: unknown): ParsedResponse {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, problem: 'not_an_object' };
  const record = raw as Record<string, unknown>;
  switch (question.type) {
    case 'single_choice': {
      if (!onlyKey(record, 'optionId')) return { ok: false, problem: 'unexpected_field' };
      if (typeof record['optionId'] !== 'string') return { ok: false, problem: 'option_required' };
      if (!question.options.some((option) => option.id === record['optionId'])) return { ok: false, problem: 'option_unknown' };
      return { ok: true, response: { optionId: record['optionId'] } };
    }
    case 'true_false': {
      if (!onlyKey(record, 'value')) return { ok: false, problem: 'unexpected_field' };
      if (typeof record['value'] !== 'boolean') return { ok: false, problem: 'value_required' };
      return { ok: true, response: { value: record['value'] } };
    }
    case 'fill_blank': {
      if (!onlyKey(record, 'text')) return { ok: false, problem: 'unexpected_field' };
      if (typeof record['text'] !== 'string' || record['text'].trim() === '') return { ok: false, problem: 'text_required' };
      if (record['text'].length > FILL_BLANK_ANSWER_MAX) return { ok: false, problem: 'text_too_long' };
      return { ok: true, response: { text: record['text'] } };
    }
    case 'ordering': {
      if (!onlyKey(record, 'order')) return { ok: false, problem: 'unexpected_field' };
      const order = record['order'];
      if (!Array.isArray(order)) return { ok: false, problem: 'order_required' };
      const keys = new Set(question.options.map((option) => itemKey(option.id, 'left')));
      const named = new Set(order);
      const valid = order.length === keys.size && named.size === order.length && order.every((key) => typeof key === 'string' && keys.has(key));
      if (!valid) return { ok: false, problem: 'order_invalid' };
      return { ok: true, response: { order: order as string[] } };
    }
    case 'matching': {
      if (!onlyKey(record, 'pairs')) return { ok: false, problem: 'unexpected_field' };
      const pairs = record['pairs'];
      if (!pairs || typeof pairs !== 'object' || Array.isArray(pairs)) return { ok: false, problem: 'pairs_required' };
      const left = new Set(question.options.map((option) => itemKey(option.id, 'left')));
      const right = new Set(question.options.map((option) => itemKey(option.id, 'right')));
      const entries = Object.entries(pairs as Record<string, unknown>);
      const usedRight = new Set<string>();
      for (const [leftKey, rightKey] of entries) {
        if (!left.has(leftKey) || typeof rightKey !== 'string' || !right.has(rightKey) || usedRight.has(rightKey)) return { ok: false, problem: 'pairs_invalid' };
        usedRight.add(rightKey);
      }
      // Every left side matched: a partial matching is not an answer yet.
      if (entries.length !== left.size) return { ok: false, problem: 'pairs_invalid' };
      return { ok: true, response: { pairs: Object.fromEntries(entries) as Record<string, string> } };
    }
  }
}

const ARABIC_MARKS = /[ؐ-ًؚ-ٰٟۖ-ۭـ]/g;
const ALEF_FORMS = /[آأإٱ]/g;

/**
 * A typed answer as compared: NFKC, Arabic diacritics (tashkeel), Quranic marks and tatweel dropped, «أ إ آ ٱ» read as
 * «ا», Latin letters lower-cased, punctuation at the ends and repeated spaces dropped. «ة/ه» and «ى/ي» stay distinct —
 * they can change the meaning, so an author lists both forms as accepted answers when both are right.
 */
export function normalizeAnswerText(text: string): string {
  return text
    .normalize('NFKC')
    .replace(ARABIC_MARKS, '')
    .replace(ALEF_FORMS, 'ا')
    .toLocaleLowerCase('en')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^[\s.,،؛;:!?؟"'«»()-]+|[\s.,،؛;:!?؟"'«»()-]+$/g, '');
}

/** True when the response is the question's key. */
export function isCorrectResponse(question: EngineQuestion, response: EngineResponse): boolean {
  switch (question.type) {
    case 'single_choice': {
      if (!('optionId' in response)) return false;
      return question.options.find((option) => option.id === response.optionId)?.isCorrect === true;
    }
    case 'true_false':
      return 'value' in response && question.correctBoolean !== null && response.value === question.correctBoolean;
    case 'fill_blank': {
      if (!('text' in response)) return false;
      const typed = normalizeAnswerText(response.text);
      return typed !== '' && question.options.some((option) => normalizeAnswerText(option.text.ar) === typed || (option.text.en !== undefined && normalizeAnswerText(option.text.en) === typed));
    }
    case 'ordering': {
      if (!('order' in response)) return false;
      const expected = question.options.map((option) => itemKey(option.id, 'left'));
      return response.order.length === expected.length && response.order.every((key, index) => key === expected[index]);
    }
    case 'matching': {
      if (!('pairs' in response)) return false;
      return question.options.length > 0 && question.options.every((option) => response.pairs[itemKey(option.id, 'left')] === itemKey(option.id, 'right'));
    }
  }
}

/** Grades a raw stored response: a response that does not fit its question is wrong. */
export function gradeResponse(question: EngineQuestion, raw: unknown): { ok: boolean; correct: boolean } {
  const parsed = parseResponse(question, raw);
  return { ok: parsed.ok, correct: parsed.ok && isCorrectResponse(question, parsed.response) };
}

// ---------------------------------------------------------------------------
// The key, once it may be shown
// ---------------------------------------------------------------------------

export interface RevealedKey {
  /** single_choice */
  correctOptionId: string | null;
  /** true_false */
  correctAnswer: boolean | null;
  /** fill_blank: the accepted answers as the author wrote them. */
  acceptedAnswers: LocalizedText[] | null;
  /** ordering: the item keys in their correct order. */
  correctOrder: string[] | null;
  /** matching: left key → right key. */
  correctPairs: Record<string, string> | null;
  explanation: LocalizedText | null;
}

export function revealKey(question: EngineQuestion): RevealedKey {
  return {
    correctOptionId: question.type === 'single_choice' ? (question.options.find((option) => option.isCorrect)?.id ?? null) : null,
    correctAnswer: question.type === 'true_false' ? question.correctBoolean : null,
    acceptedAnswers: question.type === 'fill_blank' ? question.options.map((option) => option.text) : null,
    correctOrder: question.type === 'ordering' ? question.options.map((option) => itemKey(option.id, 'left')) : null,
    correctPairs: question.type === 'matching' ? Object.fromEntries(question.options.map((option) => [itemKey(option.id, 'left'), itemKey(option.id, 'right')])) : null,
    explanation: question.explanation,
  };
}

/** A stored response as a learner's own answer is shown back (the same fields every type may carry). */
export interface ShownResponse {
  optionId: string | null;
  value: boolean | null;
  text: string | null;
  order: string[] | null;
  pairs: Record<string, string> | null;
}

export function shownResponse(raw: unknown): ShownResponse {
  const record = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const pairs = record['pairs'];
  return {
    optionId: typeof record['optionId'] === 'string' ? record['optionId'] : null,
    value: typeof record['value'] === 'boolean' ? record['value'] : null,
    text: typeof record['text'] === 'string' ? record['text'] : null,
    order: Array.isArray(record['order']) && record['order'].every((key) => typeof key === 'string') ? (record['order'] as string[]) : null,
    pairs:
      pairs && typeof pairs === 'object' && !Array.isArray(pairs) && Object.values(pairs).every((value) => typeof value === 'string') ? (pairs as Record<string, string>) : null,
  };
}
