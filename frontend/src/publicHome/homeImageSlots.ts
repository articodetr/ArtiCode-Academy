// The four pictures of the public home page that the administration may replace
// (Settings → Homepage Images). The keys are the server's keys
// (`settings.homepageImages.<key>`) and the keys of HOME_IMAGES, which stays the
// built-in default of each place. `width`/`height` are the frame each picture
// is shown in on /home (publicHome.css) on a desktop — since TSK-100 each is a slide of the opening, so all four
// share one frame: the admin preview uses the same
// frame, and a chosen picture whose shape differs from it gets a warning — its edges
// are hidden (`object-fit: cover`), it is never stretched.
import { HOME_IMAGES } from './homeImages'

export const HOME_IMAGE_KEYS = ['heroStudent', 'aboutLearners', 'promoTraining', 'whyClassroom'] as const

export type HomeImageKey = (typeof HOME_IMAGE_KEYS)[number]

export interface HomeImageSlot {
  key: HomeImageKey
  /** The built-in picture shown when the academy has none of its own (and when its own fails to load). */
  defaultSrc: string
  /** The frame on /home, in CSS pixels at its largest — also the recommended minimum size of an upload. */
  width: number
  height: number
}

export const HOME_IMAGE_SLOTS: Readonly<Record<HomeImageKey, HomeImageSlot>> = {
  heroStudent: { key: 'heroStudent', defaultSrc: HOME_IMAGES.heroStudent, width: 1600, height: 900 },
  aboutLearners: { key: 'aboutLearners', defaultSrc: HOME_IMAGES.aboutLearners, width: 1600, height: 900 },
  promoTraining: { key: 'promoTraining', defaultSrc: HOME_IMAGES.promoTraining, width: 1600, height: 900 },
  whyClassroom: { key: 'whyClassroom', defaultSrc: HOME_IMAGES.whyClassroom, width: 1600, height: 900 },
}

export function isHomeImageKey(value: unknown): value is HomeImageKey {
  return typeof value === 'string' && (HOME_IMAGE_KEYS as readonly string[]).includes(value)
}
