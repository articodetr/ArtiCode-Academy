// The samples of the public home page (TSK-100): asked for by the project's manager (2026-12-17) to show how the page
// looks once the academy fills it. Since TSK-112 (his request of 2026-12-23: «الفصول» → «الدبلومات») they are four
// diplomas — shown only while the academy has published none of its own (HomeDiplomas) — and three news items. The server
// offers visitors no news, and no diploma until the office publishes one, so the samples are fixed here, their words in
// i18n `publicHomeSamples` — and each of the two sections and every window they open say they are samples. Nothing else
// on the page is made up.
// HOME_SAMPLES_ON = false takes both sections away, with the news link of the header (its diplomas link then leads to
// the diplomas page): the state for an academy that opens its site to the public before real news can be managed.
// Pictures: Unsplash (its licence allows free use without asking), the photo ids beside the imports; cut to size and
// served locally, with nobody in them.
import diplomaArabic from './images/sample-diploma-arabic.webp' // 1503676260728-1c00da094a0b
import diplomaIslamic from './images/sample-diploma-islamic.webp' // 1524995997946-a1c2e315a42f
import diplomaSciences from './images/sample-diploma-sciences.webp' // 1518152006812-edab29b069ac
import diplomaTeaching from './images/sample-diploma-teaching.webp' // 1580582932707-520aed937b7b
import newsCertificates from './images/sample-news-certificates.webp' // 1423592707957-3b212afa6733
import newsParents from './images/sample-news-parents.webp' // 1643199021361-c2fd68cd5571 (its turquoise seats recoloured to the identity's red)
import newsRegistration from './images/sample-news-registration.webp' // 1501504905252-473c47e087f8

export const HOME_SAMPLES_ON = true

export type SampleCourse =
  | 'grammar'
  | 'morphology'
  | 'rhetoric'
  | 'writing'
  | 'methods'
  | 'classroom'
  | 'assessment'
  | 'edtech'
  | 'practicum'
  | 'biology'
  | 'chemistry'
  | 'physics'
  | 'lab'
  | 'quran'
  | 'tajweed'
  | 'hadith'
  | 'fiqh'
  | 'seerah'

export interface SampleDiploma {
  key: 'arabic' | 'teaching' | 'sciences' | 'islamic'
  image: string
  /** The most students of one batch. */
  students: number
  /** In the order they are studied. */
  courses: readonly SampleCourse[]
}

export const SAMPLE_DIPLOMAS: readonly SampleDiploma[] = [
  { key: 'arabic', image: diplomaArabic, students: 20, courses: ['grammar', 'morphology', 'rhetoric', 'writing'] },
  { key: 'teaching', image: diplomaTeaching, students: 25, courses: ['methods', 'classroom', 'assessment', 'edtech', 'practicum'] },
  { key: 'sciences', image: diplomaSciences, students: 20, courses: ['biology', 'chemistry', 'physics', 'lab'] },
  { key: 'islamic', image: diplomaIslamic, students: 25, courses: ['quran', 'tajweed', 'hadith', 'fiqh', 'seerah'] },
]

export interface SampleNews {
  key: 'registration' | 'parents' | 'certificates'
  image: string
  /** `YYYY-MM-DD` */
  day: string
}

/** Newest first; the first one is shown large. */
export const SAMPLE_NEWS: readonly SampleNews[] = [
  { key: 'registration', image: newsRegistration, day: '2026-12-15' },
  { key: 'parents', image: newsParents, day: '2026-12-10' },
  { key: 'certificates', image: newsCertificates, day: '2026-12-03' },
]
