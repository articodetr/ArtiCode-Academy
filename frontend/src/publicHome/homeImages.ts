// The built-in pictures of the public home page: each is the default of one place of Settings → Homepage Images.
// Served locally: no third-party image requests.
// The opening's first picture (TSK-108) is the one the project's manager supplied on 2026-12-23: a teacher standing at
// a table of learners, with the product's name «ArtiCode Academy» in large letters on the wall behind him. The name is
// part of the artwork, so an academy with another name replaces this picture in the settings. How the picture was made
// is not recorded here; the page shows it as decoration (`alt=""`) and never presents it as a photograph of the
// academy's own teachers or learners.
// The other three are Islamic education imagery, generated with the built-in image_gen tool (2026-11-28): an Islamic
// studies desk with books and a notebook (the content); an empty Quran classroom with study desks (the class); a Quran
// on a wooden rehal, cut out and set before the page's own star lattice (the follow-up). Cropped wide again in TSK-099
// from the originals. These three scenes: photorealistic, no people, readable text, logos or watermarks; never
// presented as photographs of the academy's actual facilities or courses.
// The opening shows each across its whole wide card (homeImageSlots.ts). The slot keys remain compatible with saved
// academy settings.
import aboutLearners from './images/about-learners.webp'
import heroStudent from './images/hero-academy.webp'
import promoTraining from './images/promo-training.webp'
import whyClassroom from './images/why-classroom.webp'

export const HOME_IMAGES = { aboutLearners, heroStudent, promoTraining, whyClassroom }
