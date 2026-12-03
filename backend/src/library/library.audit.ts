// MOD-22 — the audit vocabulary of the library (master doc 12.4): exactly one event per effective write; the
// metadata holds ids, counts, states and field names only — never a title, a link or a note.
export const LIBRARY_AUDIT_ACTIONS = {
  bookCreated: 'library.books.created',
  bookImported: 'library.books.imported',
  bookUpdated: 'library.books.updated',
  bookStatusChanged: 'library.books.status.changed',
  bookLinksChanged: 'library.books.links.changed',
  bookDeleted: 'library.books.deleted',
  lessonBooksChanged: 'courses.curriculum.books.changed',
} as const;

export const LIBRARY_ENTITY_TYPES = {
  book: 'library_books',
  course: 'courses',
} as const;
