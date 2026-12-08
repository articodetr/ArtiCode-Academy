// TSK-094 — the learner's recorded recitation: the pure rules. No framework,
// no database — the service, the controller, configureApp() (the route-scoped
// raw body parser) and the unit tests read these.
//
// Decisions of 2026-12-05 (D-R200..D-R204, roadmap §4t.6 item 5):
// - the teacher rates (ممتاز / جيد جداً / جيد / يحتاج إعادة) and comments; the
//   rating is feedback and never enters a grade;
// - one recitation waits for review at a time; a new one is sent only after
//   the teacher reviewed or returned the previous one; the newest three are
//   kept;
// - a recording lasts at most five minutes;
// - a guardian reads their child's recitations and plays them, never sends.
import type { RecitationRating, RecitationStatus } from '../generated/prisma/client.js';
import { bytesMatchType } from '../media/media.rules.js';

/** What a browser's MediaRecorder writes (WebM, Ogg, MP4) or a file the learner chose (MP3, WAV). */
export const RECITATION_CONTENT_TYPES = ['audio/webm', 'audio/ogg', 'audio/mp4', 'audio/mpeg', 'audio/wav'] as const;
export type RecitationContentType = (typeof RECITATION_CONTENT_TYPES)[number];

/** A recording lasts at most five minutes (D-R202). */
export const RECITATION_MAX_SECONDS = 300;

/** Five minutes of speech: about 2 MB in WebM/Opus or MP3, about 25 MB in raw WAV — WAV is refused above this. */
export const RECITATION_MAX_BYTES = 10 * 1024 * 1024;

/** The newest recitations kept per learner and lesson (D-R201); older ones are deleted with their audio. */
export const RECITATIONS_KEPT = 3;

export const RECITATION_RATINGS = ['excellent', 'very_good', 'good', 'needs_redo'] as const satisfies readonly RecitationRating[];
export const RECITATION_STATUSES = ['submitted', 'reviewed', 'returned'] as const satisfies readonly RecitationStatus[];

export const RECITATION_COMMENT_MAX = 1000;

/** The recitation type of a Content-Type header (parameters such as `;codecs=opus` ignored, case-insensitive), or null. */
export function recitationTypeOf(header: string | string[] | undefined): RecitationContentType | null {
  if (typeof header !== 'string') return null;
  const value = header.split(';', 1)[0]!.trim().toLowerCase();
  return (RECITATION_CONTENT_TYPES as readonly string[]).includes(value) ? (value as RecitationContentType) : null;
}

/** Whether the bytes start like the declared audio type (the lesson-file signatures). */
export function recitationBytesMatch(bytes: Uint8Array, type: RecitationContentType): boolean {
  return bytesMatchType(bytes, type);
}

/**
 * The recorder's length from the `X-Duration-Seconds` header: a whole or
 * decimal number of seconds, rounded up, 1..300 — else null (400).
 */
export function durationOf(header: string | string[] | undefined): number | null {
  if (typeof header !== 'string' || !/^\d{1,4}(\.\d{1,3})?$/.test(header.trim())) return null;
  const seconds = Math.ceil(Number(header.trim()));
  return seconds >= 1 && seconds <= RECITATION_MAX_SECONDS ? seconds : null;
}

/** Why the learner cannot send a recitation now, in the order the server checks — or null. */
export type RecitationBlocker = 'not_accepted' | 'not_active' | 'pending';

export function recitationBlocker(input: { acceptsRecitation: boolean; enrollmentActive: boolean; latestStatus: RecitationStatus | null }): RecitationBlocker | null {
  if (!input.acceptsRecitation) return 'not_accepted';
  if (!input.enrollmentActive) return 'not_active';
  if (input.latestStatus === 'submitted') return 'pending';
  return null;
}

/** The ids to delete after a new recitation: everything past the newest `RECITATIONS_KEPT` (newest first in `idsNewestFirst`). */
export function recitationsToPrune(idsNewestFirst: readonly string[]): string[] {
  return idsNewestFirst.slice(RECITATIONS_KEPT);
}

/** A review: `review` with a rating and an optional comment, or `return` with a required comment. */
export type ReviewAction = 'review' | 'return';

export type ReviewProblem = 'rating_required' | 'rating_not_allowed' | 'comment_required';

/** The stored review, or the problem (400 recitation_review_invalid { problem }). */
export function planReview(input: { action: ReviewAction; rating?: RecitationRating | null; comment?: string | null }):
  | { ok: true; status: 'reviewed' | 'returned'; rating: RecitationRating | null; comment: string | null }
  | { ok: false; problem: ReviewProblem } {
  const comment = typeof input.comment === 'string' && input.comment.trim().length > 0 ? input.comment.trim() : null;
  if (input.action === 'review') {
    if (!input.rating) return { ok: false, problem: 'rating_required' };
    return { ok: true, status: 'reviewed', rating: input.rating, comment };
  }
  if (input.rating) return { ok: false, problem: 'rating_not_allowed' };
  if (comment === null) return { ok: false, problem: 'comment_required' };
  return { ok: true, status: 'returned', rating: null, comment };
}
