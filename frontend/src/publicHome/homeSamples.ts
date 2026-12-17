// The samples of the public home page (TSK-100): four school classes and three news items, asked for by the project's
// manager (2026-12-17) to show how the page looks once the academy fills it. The server offers visitors neither the
// school's classes nor any news, so they are fixed here, their words in i18n `publicHomeSamples` — and each of the two
// sections and every window they open say they are samples. Nothing else on the page is made up.
// HOME_SAMPLES_ON = false takes both sections away, with their links in the header and the signs: the state for an academy
// that opens its site to the public before real classes and news can be managed.
// Pictures: Unsplash (its licence allows free use without asking), the photo ids beside the imports; cut to size and
// served locally, with nobody in them.
import classFirst from './images/sample-class-first.webp' // 1503676260728-1c00da094a0b
import classFourth from './images/sample-class-fourth.webp' // 1580582932707-520aed937b7b
import classSeventh from './images/sample-class-seventh.webp' // 1518152006812-edab29b069ac
import classTenth from './images/sample-class-tenth.webp' // 1524995997946-a1c2e315a42f
import newsCertificates from './images/sample-news-certificates.webp' // 1423592707957-3b212afa6733
import newsParents from './images/sample-news-parents.webp' // 1643199021361-c2fd68cd5571 (its turquoise seats recoloured to the identity's red)
import newsRegistration from './images/sample-news-registration.webp' // 1501504905252-473c47e087f8

export const HOME_SAMPLES_ON = true

export type SampleSubject = 'quran' | 'islamic' | 'arabic' | 'math' | 'science' | 'english' | 'social' | 'computing' | 'physics' | 'chemistry' | 'biology'

export interface SampleClass {
  key: 'first' | 'fourth' | 'seventh' | 'tenth'
  image: string
  students: number
  subjects: readonly SampleSubject[]
}

export const SAMPLE_CLASSES: readonly SampleClass[] = [
  { key: 'first', image: classFirst, students: 20, subjects: ['quran', 'arabic', 'math', 'science'] },
  { key: 'fourth', image: classFourth, students: 24, subjects: ['quran', 'islamic', 'arabic', 'math', 'science', 'english'] },
  { key: 'seventh', image: classSeventh, students: 25, subjects: ['islamic', 'arabic', 'math', 'science', 'english', 'social', 'computing'] },
  { key: 'tenth', image: classTenth, students: 25, subjects: ['islamic', 'arabic', 'math', 'physics', 'chemistry', 'biology', 'english'] },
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
