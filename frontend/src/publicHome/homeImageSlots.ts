// The four pictures of the public home page that the administration may replace
// (Settings → Homepage Images). The keys are the server's keys
// (`settings.homepageImages.<key>`) and the keys of HOME_IMAGES, which stays the
// built-in default of each place. `width`/`height` are the frame each picture
// is shown in on /home (publicHome.css) — since TSK-100 each is a slide of the opening, so all four
// share one frame, and since TSK-108 that frame is WIDE again: the 16 : 9 card that a picture fills
// (TSK-105 had stood them in an upright frame). The admin preview uses the same shape, and a chosen
// picture whose shape differs from it gets a warning — its edges are hidden (`object-fit: cover`),
// it is never stretched; on a low window the card is lower than 16 : 9 and a picture loses more of its
// lower edge than of its upper one (`object-position: 50% 40%`, TSK-110).
import { HOME_IMAGES } from './homeImages'

export const HOME_IMAGE_KEYS = ['heroStudent', 'aboutLearners', 'promoTraining', 'whyClassroom'] as const

export type HomeImageKey = (typeof HOME_IMAGE_KEYS)[number]

export interface HomeImageSlot {
  key: HomeImageKey
  /** The built-in picture shown when the academy has none of its own (and when its own fails to load). */
  defaultSrc: string
  /** The frame's shape (the card is 1392 × 783 CSS pixels at its largest) — also the recommended minimum size of an upload. */
  width: number
  height: number
}

/** The one frame of the opening's pictures (see the header). */
export const HERO_FRAME = { width: 1600, height: 900 } as const

export const HOME_IMAGE_SLOTS: Readonly<Record<HomeImageKey, HomeImageSlot>> = {
  heroStudent: { key: 'heroStudent', defaultSrc: HOME_IMAGES.heroStudent, ...HERO_FRAME },
  aboutLearners: { key: 'aboutLearners', defaultSrc: HOME_IMAGES.aboutLearners, ...HERO_FRAME },
  promoTraining: { key: 'promoTraining', defaultSrc: HOME_IMAGES.promoTraining, ...HERO_FRAME },
  whyClassroom: { key: 'whyClassroom', defaultSrc: HOME_IMAGES.whyClassroom, ...HERO_FRAME },
}

export function isHomeImageKey(value: unknown): value is HomeImageKey {
  return typeof value === 'string' && (HOME_IMAGE_KEYS as readonly string[]).includes(value)
}
