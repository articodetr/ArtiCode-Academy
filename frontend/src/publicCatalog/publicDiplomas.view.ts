// The public diplomas (CH-0458, D-R240) — pure rules of the home section, /explore/diplomas and /explore/diplomas/:id,
// unit-tested in publicDiplomas.view.test.ts. A diploma's batches stand for a course's classes: one taking students
// with a free seat (and, for a paid diploma, a usable price) makes it «available», as `availabilityOf()` decides for a
// course. Every value is the server's (API-405/406); nothing here enrolls.
import type { PublicDiploma } from '../api/publicDiplomas'
import { availabilityOf, publicEnrollStateOf } from './publicCatalog.view'
import type { CourseBadge, PublicAvailability, PublicEnrollState } from './publicCatalog.view'

/** At most this many diplomas on the home page. */
export const HOME_DIPLOMAS_MAX = 6

/** The visitors' page of the diplomas. */
export const PUBLIC_DIPLOMAS_PAGE = '/explore/diplomas'

type Translate = (key: string, options?: Record<string, unknown>) => string

type Offer = Pick<PublicDiploma, 'openBatches' | 'hasFreeSeat' | 'pricing' | 'price'>

const asCourse = (diploma: Offer) => ({ openClasses: diploma.openBatches, hasFreeSeat: diploma.hasFreeSeat, pricing: diploma.pricing, price: diploma.price })

/** available | full | closed | priceUnavailable — the course rule with the batches as classes. */
export function diplomaAvailabilityOf(diploma: Offer): PublicAvailability {
  return availabilityOf(asCourse(diploma))
}

/** enrollable | not_open | class_full | price_unavailable — whether «التحق بالدبلوم» shows. */
export function diplomaEnrollStateOf(diploma: Offer): PublicEnrollState {
  return publicEnrollStateOf(asCourse(diploma))
}

/** The i18n key of a card's availability pill; a diploma with no batch open reads «قريبًا» on a card. */
export function diplomaAvailabilityKey(availability: Exclude<PublicAvailability, 'priceUnavailable'>, onCard: boolean): string {
  if (availability === 'closed' && onCard) return 'diplomas.public.card.comingSoon'
  return `diplomas.public.card.${availability}`
}

/** The hours of the courses that state them; 0 when none does. */
export function diplomaHoursOf(diploma: Pick<PublicDiploma, 'courses'>): number {
  return diploma.courses.reduce((sum, course) => sum + (course.durationHours ?? 0), 0)
}

/** The published lessons of every course of the diploma. */
export function diplomaLessonsOf(diploma: Pick<PublicDiploma, 'courses'>): number {
  return diploma.courses.reduce((sum, course) => sum + course.lessonCount, 0)
}

/** The badges on a diploma's picture and at the top of its page: «دبلوم», «N دورات», the hours when known. */
export function diplomaBadgesOf(diploma: Pick<PublicDiploma, 'courses'>, t: Translate): CourseBadge[] {
  const hours = diplomaHoursOf(diploma)
  return [
    { key: 'type', text: t('diplomas.public.card.type') },
    { key: 'subject', text: t('diplomas.coursesCount', { count: diploma.courses.length }) },
    ...(hours > 0 ? [{ key: 'duration' as const, text: t('publicCatalog.card.hours', { count: hours }) }] : []),
  ]
}

/** A diploma's page for a visitor. */
export function publicDiplomaPath(diplomaId: string): string {
  return `${PUBLIC_DIPLOMAS_PAGE}/${encodeURIComponent(diplomaId)}`
}

/** Where a visitor goes on after signing in: the diploma in the signed-in catalog, where a batch is joined (API-401). */
export function diplomaJoinPath(diplomaId: string): string {
  return `/catalog/diplomas/${encodeURIComponent(diplomaId)}`
}

/** The sign-in page with the diploma as its `returnTo`. */
export function visitorDiplomaSignInPath(diplomaId: string): string {
  return `/login?returnTo=${encodeURIComponent(diplomaJoinPath(diplomaId))}`
}

/** The new-account page with the same `returnTo`. */
export function visitorDiplomaRegisterPath(diplomaId: string): string {
  return `/register?returnTo=${encodeURIComponent(diplomaJoinPath(diplomaId))}`
}
