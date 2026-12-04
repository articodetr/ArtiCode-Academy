// The curriculum library (MOD-22, roadmap §4t): API-350..359 under /api/library for the office (`classes.manage`),
// API-360/361 under /api/courses/:id/curriculum for the authors of a lesson (`courses.manage`, or the teacher of the
// school subject). Types mirror backend/src/library/library.dto.ts. A book is ONE row however many subjects, grades
// and sections use it; it LINKS to the file its official source publishes (the library never re-hosts it — D-R181);
// it starts as a draft and teachers and learners see it only once published (D-R183).
import { apiRequest } from './client'
import { curriculumPath } from './curriculum'
import type { LocalizedLabel } from './users'

export const LIBRARY_PATH = '/api/library'

/** Mirrors of the server limits (library.policy.ts). */
export const BOOK_LINKS_MAX = 100
export const LESSON_BOOKS_MAX = 10
export const BOOK_PAGES_MAX = 5000
export const BOOK_PARTS_MAX = 20
export const BOOK_TEXT_MAX = 2000
export const BOOK_URL_MAX = 2048

export const BOOK_STATUSES = ['draft', 'published', 'archived'] as const
export type BookStatus = (typeof BOOK_STATUSES)[number]
export const BOOK_ACTIONS = ['publish', 'unpublish', 'archive', 'restore'] as const
export type BookAction = (typeof BOOK_ACTIONS)[number]

export interface LibraryNamed {
  id: string
  name: LocalizedLabel
}

export interface LibraryBookLink {
  id: string
  subject: LibraryNamed
  grade: LibraryNamed
  /** null = every section of the grade. */
  section: LibraryNamed | null
}

export interface LibraryBook {
  id: string
  title: LocalizedLabel
  part: number | null
  edition: string | null
  curriculum: string | null
  sourceName: string | null
  sourceUrl: string | null
  fileUrl: string | null
  pageCount: number | null
  rightsNote: string | null
  notes: string | null
  status: BookStatus
  /** The approved-source entry it was imported from; null = added by hand. */
  importKey: string | null
  publishedAt: string | null
  createdAt: string
  updatedAt: string
  links: LibraryBookLink[]
  lessonCount: number
}

export interface BookLinkInput {
  subjectId: string
  gradeId: string
  /** null or absent = every section of the grade. */
  sectionId?: string | null
}

/** The typed fields of a book; on PATCH an absent field is left alone and `null` clears it. */
export interface BookFieldsInput {
  part?: number | null
  edition?: string | null
  curriculum?: string | null
  sourceName?: string | null
  sourceUrl?: string | null
  fileUrl?: string | null
  pageCount?: number | null
  rightsNote?: string | null
  notes?: string | null
}

export interface CreateBookInput extends BookFieldsInput {
  title: LocalizedLabel
  links?: BookLinkInput[]
}

export interface UpdateBookInput extends BookFieldsInput {
  title?: LocalizedLabel
}

export interface ListBooksQuery {
  status?: BookStatus
  subjectId?: string
  gradeId?: string
  q?: string
}

export type CoverageStatus = 'covered' | 'partial' | 'missing'

export interface CoverageRow {
  grade: LibraryNamed
  subject: LibraryNamed
  sections: number
  coveredSections: number
  publishedBooks: number
  draftBooks: number
  status: CoverageStatus
  catalogBooks: number
}

export interface CatalogText {
  ar: string
  en: string
}

export interface CatalogSource {
  key: string
  name: CatalogText
  pageUrl: string
  curriculum: string
  rightsNote: string
  checkedOn: string
}

export type CatalogSubjectKey = 'quran' | 'islamic' | 'national'

export interface CatalogEntry {
  key: string
  sourceKey: string
  title: CatalogText
  part: number | null
  fileName: string
  fileUrl: string
  pageCount: number | null
  grade: { number: number; name: CatalogText; match: LibraryNamed | null }
  subjects: { key: CatalogSubjectKey; label: string; match: LibraryNamed | null }[]
  imported: { bookId: string; status: BookStatus } | null
}

export interface LibraryCatalog {
  sources: CatalogSource[]
  items: CatalogEntry[]
}

export interface ImportInput {
  key: string
  links: { subjectId: string; gradeId: string }[]
}

/** A published book a lesson of the course may use (API-360). */
export interface AvailableBook {
  id: string
  title: LocalizedLabel
  part: number | null
  edition: string | null
  pageCount: number | null
  url: string | null
}

export interface CourseBooks {
  courseId: string
  /** The school subject the course is the curriculum of; null = a catalog course (no books in v1). */
  school: { subjectId: string; gradeId: string; sectionId: string } | null
  books: AvailableBook[]
}

/** One book of a lesson as its authors see it (API-226, API-361). */
export interface LessonBook {
  id: string
  bookId: string
  title: LocalizedLabel
  part: number | null
  status: BookStatus
  unit: string | null
  pageFrom: number | null
  pageTo: number | null
  visibleToLearners: boolean
  /** TSK-090 (local): the teacher's reading instructions for this part; null = none. */
  instructions: string | null
  url: string | null
}

export interface LessonBookInput {
  bookId: string
  unit?: string | null
  pageFrom?: number | null
  pageTo?: number | null
  visibleToLearners?: boolean
  /** TSK-090 (local): blank or null = none; at most LESSON_BOOK_INSTRUCTIONS_MAX characters. */
  instructions?: string | null
}

/** TSK-090 (local): mirrors LESSON_BOOK_INSTRUCTIONS_MAX of backend/src/library/library.policy.ts — keep in sync. */
export const LESSON_BOOK_INSTRUCTIONS_MAX = 1000

/** One book of a lesson as a learner sees it (API-231): a published book shown to learners. */
export interface LearningItemBook {
  title: LocalizedLabel
  part: number | null
  edition: string | null
  unit: string | null
  pageFrom: number | null
  pageTo: number | null
  /** TSK-090 (local): the teacher's reading instructions; null = none. */
  instructions: string | null
  url: string | null
}

export const libraryBookPath = (id: string) => `${LIBRARY_PATH}/books/${encodeURIComponent(id)}`

export function libraryBooksPath(query: ListBooksQuery = {}): string {
  const params = new URLSearchParams()
  if (query.status) params.set('status', query.status)
  if (query.subjectId) params.set('subjectId', query.subjectId)
  if (query.gradeId) params.set('gradeId', query.gradeId)
  const q = query.q?.trim()
  if (q) params.set('q', q)
  const search = params.toString()
  return `${LIBRARY_PATH}/books${search ? `?${search}` : ''}`
}

/** API-350 */
export function listBooks(query: ListBooksQuery = {}, signal?: AbortSignal): Promise<{ items: LibraryBook[] }> {
  return apiRequest<{ items: LibraryBook[] }>(libraryBooksPath(query), { signal })
}

/** API-351 */
export function createBook(input: CreateBookInput): Promise<LibraryBook> {
  return apiRequest<LibraryBook>(`${LIBRARY_PATH}/books`, { method: 'POST', body: input })
}

/** API-352 */
export function getBook(id: string, signal?: AbortSignal): Promise<LibraryBook> {
  return apiRequest<LibraryBook>(libraryBookPath(id), { signal })
}

/** API-353 */
export function updateBook(id: string, input: UpdateBookInput): Promise<LibraryBook> {
  return apiRequest<LibraryBook>(libraryBookPath(id), { method: 'PATCH', body: input })
}

/** API-354 — refused with `409 book_in_use { lessonCount }` while a lesson uses the book; resolves on 204. */
export function deleteBook(id: string): Promise<void> {
  return apiRequest<void>(libraryBookPath(id), { method: 'DELETE' })
}

/** API-355 */
export function changeBookStatus(id: string, action: BookAction): Promise<LibraryBook> {
  return apiRequest<LibraryBook>(`${libraryBookPath(id)}/status`, { method: 'POST', body: { action } })
}

/** API-356 — the complete list of the book's links. */
export function replaceBookLinks(id: string, links: BookLinkInput[]): Promise<LibraryBook> {
  return apiRequest<LibraryBook>(`${libraryBookPath(id)}/links`, { method: 'PUT', body: { links } })
}

/** API-357 */
export function getCoverage(signal?: AbortSignal): Promise<{ items: CoverageRow[] }> {
  return apiRequest<{ items: CoverageRow[] }>(`${LIBRARY_PATH}/coverage`, { signal })
}

/** API-358 */
export function getCatalog(signal?: AbortSignal): Promise<LibraryCatalog> {
  return apiRequest<LibraryCatalog>(`${LIBRARY_PATH}/catalog`, { signal })
}

/** API-359 */
export function importCatalogBook(input: ImportInput): Promise<LibraryBook> {
  return apiRequest<LibraryBook>(`${LIBRARY_PATH}/catalog/import`, { method: 'POST', body: input })
}

/** API-360 */
export function getCourseBooks(courseId: string, signal?: AbortSignal): Promise<CourseBooks> {
  return apiRequest<CourseBooks>(`${curriculumPath(courseId)}/books`, { signal })
}

/** API-361 — the complete, ordered list of the lesson's books. */
export function replaceLessonBooks(courseId: string, itemId: string, books: LessonBookInput[]): Promise<{ itemId: string; books: LessonBook[] }> {
  return apiRequest<{ itemId: string; books: LessonBook[] }>(`${curriculumPath(courseId)}/items/${encodeURIComponent(itemId)}/books`, { method: 'PUT', body: { books } })
}
