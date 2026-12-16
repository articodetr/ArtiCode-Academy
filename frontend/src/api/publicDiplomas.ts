// The public diplomas (CH-0458, D-R240): API-405 and API-406, for visitors who are not signed in, beside the public
// courses (API-236/237) and under the same rule — open only while the academy opens its catalog to visitors, else
// `404 catalog_not_public` (`isCatalogNotPublic()` of ./publicCatalog). Types mirror
// backend/src/diplomas/public-diplomas.dto.ts. No token is sent: joining a batch needs a session (API-400/401).
import { apiRequest } from './client'
import type { CoursePricing } from './courses'
import type { PublicCatalogPrice } from './publicCatalog'
import type { LocalizedLabel } from './users'

export interface PublicDiplomaCourse {
  id: string
  code: string
  name: LocalizedLabel
  coverImageUrl: string | null
  /** From 1. */
  position: number
  /** Published lessons. */
  lessonCount: number
  description: LocalizedLabel | null
  durationHours: number | null
  /** False = no public page any more (the course was unpublished): listed without a link. */
  published: boolean
}

/** A batch taking enrollments now: its name, start day and whether a seat is left — never an id, a code or a count. */
export interface PublicDiplomaBatch {
  name: string
  /** YYYY-MM-DD */
  startsOn: string
  status: 'open' | 'running'
  hasFreeSeat: boolean
}

/** One card of API-405. */
export interface PublicDiploma {
  id: string
  code: string
  name: LocalizedLabel
  description: LocalizedLabel | null
  coverImageUrl: string | null
  sequential: boolean
  /** free = no diploma plan; paid = a plan is set (`price` null while it is not active). */
  pricing: CoursePricing
  price: PublicCatalogPrice | null
  courses: PublicDiplomaCourse[]
  /** Batches taking enrollments now. */
  openBatches: number
  /** One of them has a free seat AND the diploma can be priced (free, or its plan is active) — the courses' rule. */
  hasFreeSeat: boolean
  /** The earliest start day still to come among them (academy zone); null = none. */
  nextStartsOn: string | null
}

/** API-406. */
export interface PublicDiplomaDetail extends PublicDiploma {
  batches: PublicDiplomaBatch[]
}

export const PUBLIC_DIPLOMAS_PATH = '/api/public/catalog/diplomas'

/** API-405 — every published diploma, by code (no pagination). */
export function listPublicDiplomas(signal?: AbortSignal): Promise<{ items: PublicDiploma[] }> {
  return apiRequest<{ items: PublicDiploma[] }>(PUBLIC_DIPLOMAS_PATH, { signal, auth: false, retry: false })
}

/** API-406 */
export function getPublicDiploma(diplomaId: string, signal?: AbortSignal): Promise<PublicDiplomaDetail> {
  return apiRequest<PublicDiplomaDetail>(`${PUBLIC_DIPLOMAS_PATH}/${encodeURIComponent(diplomaId)}`, { signal, auth: false, retry: false })
}
