// The built-in pictures of the public home page: each is the default of one place of Settings → Homepage Images.
// Served locally: no third-party image requests.
// Since TSK-110 all four are the pictures the project's manager supplied on 2026-12-23, one for each slide of the
// opening, in the order he sent them: a teacher among five graduates in caps and gowns (the welcome); a learner
// showing a small robot arm to the table (the content); a teacher bending over a learner's laptop (the class); a
// round-table talk with a raised hand (the follow-up). They are one set — the same wall, the same people, and the
// product's name «ArtiCode Academy» in large letters across the wall of each. The name is part of the artwork, so an
// academy with another name replaces these pictures in the settings. How the pictures were made is not recorded here;
// the page shows them as decoration (`alt=""`) and never presents them as photographs of the academy's own teachers,
// learners or graduates.
// The opening shows each across its whole wide card (homeImageSlots.ts). The slot keys remain compatible with saved
// academy settings — they are the server's keys, older than the slides, so their words no longer describe the pictures.
import promoTraining from './images/hero-discussion.webp'
import heroStudent from './images/hero-graduates.webp'
import whyClassroom from './images/hero-guidance.webp'
import aboutLearners from './images/hero-robotics.webp'

export const HOME_IMAGES = { aboutLearners, heroStudent, promoTraining, whyClassroom }
