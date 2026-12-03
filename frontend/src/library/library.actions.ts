// MOD-22 — the review states of a library book: a manual mirror of nextBookStatus()/allowedBookActions() in
// backend/src/library/library.policy.ts — keep them in sync. The server stays the boundary (409 invalid_transition).
import type { BookAction, BookStatus } from '../api/library'

const TRANSITIONS: Readonly<Record<BookStatus, Partial<Record<BookAction, BookStatus>>>> = {
  draft: { publish: 'published', archive: 'archived' },
  published: { unpublish: 'draft', archive: 'archived' },
  archived: { restore: 'draft' },
}

const ORDER: readonly BookAction[] = ['publish', 'unpublish', 'archive', 'restore']

/** The actions that apply in a state, in a stable order. */
export function allowedBookActions(status: BookStatus): BookAction[] {
  return ORDER.filter((action) => TRANSITIONS[status][action] !== undefined)
}
