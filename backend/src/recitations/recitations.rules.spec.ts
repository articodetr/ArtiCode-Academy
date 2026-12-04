import { describe, expect, it } from 'vitest';
import { durationOf, planReview, recitationBlocker, recitationBytesMatch, recitationsToPrune, recitationTypeOf } from './recitations.rules.js';

// TSK-094 (TEST-393): the pure rules of the learner's recorded recitation.
describe('recitation rules (TSK-094)', () => {
  it('reads the recorder’s type and ignores its parameters', () => {
    expect(recitationTypeOf('audio/webm;codecs=opus')).toBe('audio/webm');
    expect(recitationTypeOf('AUDIO/MP4')).toBe('audio/mp4');
    expect(recitationTypeOf('audio/ogg; codecs=opus')).toBe('audio/ogg');
    expect(recitationTypeOf('video/webm')).toBeNull();
    expect(recitationTypeOf('application/json')).toBeNull();
    expect(recitationTypeOf(undefined)).toBeNull();
  });

  it('checks the bytes against the declared type', () => {
    expect(recitationBytesMatch(Uint8Array.from([0x1a, 0x45, 0xdf, 0xa3, 0]), 'audio/webm')).toBe(true);
    expect(recitationBytesMatch(Buffer.from('OggS....'), 'audio/ogg')).toBe(true);
    expect(recitationBytesMatch(Buffer.from('OggS....'), 'audio/webm')).toBe(false);
    expect(recitationBytesMatch(Buffer.from('%PDF-1.7'), 'audio/mpeg')).toBe(false);
  });

  it('accepts a length of 1..300 seconds, rounding a decimal up', () => {
    expect(durationOf('1')).toBe(1);
    expect(durationOf('12.2')).toBe(13);
    expect(durationOf('300')).toBe(300);
    expect(durationOf('299.5')).toBe(300);
    expect(durationOf('300.1')).toBeNull();
    expect(durationOf('0')).toBeNull();
    expect(durationOf('-3')).toBeNull();
    expect(durationOf('1e2')).toBeNull();
    expect(durationOf(undefined)).toBeNull();
  });

  it('names the blocker in the order the server checks', () => {
    expect(recitationBlocker({ acceptsRecitation: false, enrollmentActive: false, latestStatus: 'submitted' })).toBe('not_accepted');
    expect(recitationBlocker({ acceptsRecitation: true, enrollmentActive: false, latestStatus: 'submitted' })).toBe('not_active');
    expect(recitationBlocker({ acceptsRecitation: true, enrollmentActive: true, latestStatus: 'submitted' })).toBe('pending');
    expect(recitationBlocker({ acceptsRecitation: true, enrollmentActive: true, latestStatus: 'returned' })).toBeNull();
    expect(recitationBlocker({ acceptsRecitation: true, enrollmentActive: true, latestStatus: 'reviewed' })).toBeNull();
    expect(recitationBlocker({ acceptsRecitation: true, enrollmentActive: true, latestStatus: null })).toBeNull();
  });

  it('keeps the newest three', () => {
    expect(recitationsToPrune(['d', 'c', 'b', 'a'])).toEqual(['a']);
    expect(recitationsToPrune(['c', 'b', 'a'])).toEqual([]);
  });

  it('plans a rating with an optional comment, and a return with a required comment', () => {
    expect(planReview({ action: 'review', rating: 'very_good', comment: '  أحسنت  ' })).toEqual({ ok: true, status: 'reviewed', rating: 'very_good', comment: 'أحسنت' });
    expect(planReview({ action: 'review', rating: 'excellent', comment: '   ' })).toEqual({ ok: true, status: 'reviewed', rating: 'excellent', comment: null });
    expect(planReview({ action: 'review' })).toEqual({ ok: false, problem: 'rating_required' });
    expect(planReview({ action: 'return', comment: 'انتبه للمدود' })).toEqual({ ok: true, status: 'returned', rating: null, comment: 'انتبه للمدود' });
    expect(planReview({ action: 'return', comment: ' ' })).toEqual({ ok: false, problem: 'comment_required' });
    expect(planReview({ action: 'return', rating: 'good', comment: 'x' })).toEqual({ ok: false, problem: 'rating_not_allowed' });
  });
});
