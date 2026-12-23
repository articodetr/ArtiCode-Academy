// TSK-099, TSK-100, TSK-108: the rules of the home page's stylesheet that jsdom cannot show. Vitest blanks imported stylesheets, so these
// tests read the stylesheet's text (the publicCatalog.css.test.ts pattern); the layout, the contrast of the words over a
// white picture and the scrolling were checked in a real browser.
import { beforeAll, describe, expect, it } from 'vitest'

let css = ''
let shell = ''

/** A Node built-in without the Node types the app's tsconfig leaves out (tests run on Node). */
async function builtin<T>(name: string): Promise<T> {
  const specifier: string = `node:${name}`
  return (await import(/* @vite-ignore */ specifier)) as T
}

beforeAll(async () => {
  const { readFileSync } = await builtin<{ readFileSync: (path: string, encoding: 'utf8') => string }>('fs')
  const { fileURLToPath } = await builtin<{ fileURLToPath: (url: string) => string }>('url')
  const folder = fileURLToPath(import.meta.url).replace(/publicHome\.css\.test\.ts$/, '')
  const read = (path: string) => readFileSync(folder + path, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
  css = read('publicHome.css')
  shell = read('../publicCatalog/publicCatalog.css')
})

/** The body of the `@media` block that starts with `query`. */
function mediaBlock(query: string): string {
  const start = css.indexOf(`@media ${query} {`)
  expect(start, query).toBeGreaterThanOrEqual(0)
  const end = css.indexOf('\n}', start)
  return css.slice(start, end)
}

describe('publicHome.css', () => {
  it('lays the words of the slides in one cell and hides those that do not show, so the opening keeps one height', () => {
    expect(css).toMatch(/\.public-home__slide \{[^}]*grid-area: 1 \/ 1;[^}]*visibility: hidden;/)
    expect(css).toMatch(/\.public-home__slide--shown \{[^}]*visibility: visible;/)
    // A picture that is not wanted yet has no box, whatever the sheet says of its frame: it is not fetched.
    expect(css).toMatch(/\.public-home__hero-figure\[hidden\] \{[^}]*display: none;/)
    expect(css).toMatch(/\.public-home__hero \{[^}]*overflow: clip/)
  })

  it('lands an anchor under the part of the header that stays in view, at every width', () => {
    expect(css).toMatch(/\.public-home \[id\] \{[^}]*scroll-margin-top: var\(--pub-header\);/)
    expect(shell).toMatch(/--pub-header: calc\(var\(--pub-strip\) \+ var\(--pub-bar\) \+ 1px\);/)
    const small = shell.slice(shell.indexOf('@media (max-width: 991px), (max-height: 640px)'))
    expect(small).toMatch(/--pub-header: calc\(var\(--pub-bar\) \+ 1px\);/)
    expect(small).toMatch(/\.public-catalog__header \{[^}]*top: calc\(-1 \* var\(--pub-strip\)\);/)
  })

  it('turns every animation off for reduced motion', () => {
    const animated = [...css.matchAll(/([^{}]+)\{[^{}]*animation: public-home-[^{}]*\}/g)].map((match) => match[1]!.trim())
    expect(animated).toHaveLength(2)
    const reduced = mediaBlock('(prefers-reduced-motion: reduce)')
    for (const selector of animated) expect(reduced).toContain(selector)
    // The slides change at once: no fading picture, no moving words.
    for (const selector of ['.public-home__hero-figure', '.public-home__slide']) expect(reduced).toMatch(new RegExp(`\\${selector}[,\\s][^}]*transition: none;`))
  })

  it('puts each numeral behind its card and points every card at the next one, whichever way the page reads', () => {
    // TSK-104. The colours are the identity's: red and black take turns.
    const tones = [...css.matchAll(/--reason-tone: var\((--brand-[\w-]+)\);/g)].map((match) => match[1])
    expect(tones).toEqual(['--brand-red', '--brand-black', '--brand-red-strong', '--brand-charcoal'])
    expect(css).toMatch(/\.public-home__reason \{[^}]*padding-inline-start: var\(--reason-clear\);/)
    expect(css).toMatch(/\.public-home__reason-number \{[^}]*position: absolute;[^}]*inset-inline-start: 0;/)
    expect(css).toMatch(/\.public-home__reason-card \{[^}]*z-index: 1;[^}]*background: var\(--brand-white\);/)
    // The pointer stands after the card, towards the next one: to the right in English, to the left in Arabic.
    expect(css).toMatch(/\.public-home__reason:not\(:last-child\) \.public-home__reason-card::after \{[^}]*inset-inline-start: 100%;[^}]*clip-path: var\(--reason-pointer\);/)
    expect(css).toMatch(/\n\.public-home__reasons \{[^}]*--reason-pointer: polygon\(0 0, 100% 50%, 0 100%\);/)
    expect(css).toMatch(/\n\[dir='rtl'\] \.public-home__reasons \{[^}]*--reason-pointer: polygon\(100% 0, 0 50%, 100% 100%\);/)
    // Two beside each other: the second of a row points at nothing. One under another: every pointer points down.
    expect(mediaBlock('(max-width: 1199px)')).toMatch(/\.public-home__reason:nth-child\(even\) \.public-home__reason-card::after \{\s*content: none;/)
    const phone = css.slice(css.indexOf('@media (max-width: 575px) {'), css.indexOf('@media (prefers-reduced-motion: reduce) {'))
    expect(phone).toMatch(/\.public-home__reasons,\s*\[dir='rtl'\] \.public-home__reasons \{[^}]*--reason-pointer: polygon\(0 0, 100% 0, 50% 100%\);[^}]*grid-template-columns: minmax\(0, 1fr\);/)
    expect(phone).toMatch(/\.public-home__reason:not\(:last-child\) \.public-home__reason-card::after \{[^}]*top: 100%;[^}]*content: '';/)
  })

  it('keeps the numbered cards out of sight until their section is scrolled to, and only fades them in for reduced motion', () => {
    expect(css).toMatch(/\n\.public-home__reason \{[^}]*opacity: 0;[^}]*transform: translateY\(26px\);/)
    expect(css).toMatch(/\.public-home__reasons--shown \.public-home__reason \{\s*opacity: 1;\s*transform: none;/)
    expect(css).toMatch(/\.public-home__reasons--shown \.public-home__reason-number \{\s*opacity: 1;\s*transform: translate\(0, -50%\);/)
    // Each card waits for the one before it.
    expect([...css.matchAll(/--reason-wait: (\d+)ms;/g)].map((match) => Number(match[1]))).toEqual([0, 150, 300, 450])
    const reduced = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce) {'))
    expect(reduced).toMatch(/\.public-home__reason,\s*\.public-home__reason-number \{\s*transition-property: opacity;/)
    expect(reduced).toMatch(/\.public-home__reason \{\s*transform: none;/)
    expect(reduced).toMatch(/\.public-home__reason-number \{\s*transform: translate\(0, -50%\);/)
    expect(reduced).toMatch(/\.public-home__reason-card:hover \{\s*transform: none;/)
  })

  // TEST-418 (TSK-108): the opening is one wide picture card with the words over its lower part.
  it('fills one rounded card with the picture and lays the words on a shade over its lower part', () => {
    const rule = (selector: string) => css.match(new RegExp(`\\n${selector} \\{([^}]*)\\}`))?.[1] ?? ''
    // The card: 16 : 9, never taller than what is left under the header, and everything is cut to its rounded edge.
    expect(rule('\\.public-home__hero-card')).toMatch(/aspect-ratio: 16 \/ 9;/)
    expect(rule('\\.public-home__hero-card')).toMatch(/max-height: calc\(100svh - var\(--pub-header\) - \d+px\);/)
    expect(rule('\\.public-home__hero-card')).toMatch(/overflow: hidden;[^}]*border-radius: var\(--home-radius\);/)
    // A picture fills it without being stretched, whatever its shape, and keeps its upper part when it is cut.
    expect(rule('\\.public-home__hero-pictures')).toMatch(/position: absolute;[^}]*inset: 0;/)
    expect(rule('\\.public-home__hero-figure img')).toMatch(/object-fit: cover;[^}]*object-position: 50% \d+%;/)
    // The picture that leaves stays whole under the one that comes in: no flash between two slides.
    expect(rule('\\.public-home__hero-figure--shown')).toMatch(/z-index: 1;[^}]*opacity: 1;/)
    // The words are white on a shade drawn from the identity's black.
    expect(rule('\\.public-home__hero-words')).toMatch(/background: linear-gradient\(\s*to top,\s*color-mix\(in srgb, var\(--brand-black\) \d+%, transparent\) 0%/)
    expect(rule('\\.public-home__hero-words')).toMatch(/color: var\(--hero-ink\);/)
    expect(rule('\\.public-home__hero')).toMatch(/--hero-ink: var\(--brand-white\);/)
  })

  it('stands the title at the reading start and the text with the actions at the reading end, and puts the words under the picture below 992 px', () => {
    const wide = css.slice(css.indexOf('@supports (grid-template-rows: subgrid) {'), css.indexOf('.public-home__hero-foot {'))
    expect(wide).toMatch(/@media \(min-width: 992px\) \{/)
    // The columns and the rows are shared by every slide and by the actions: the text ends right over the buttons.
    expect(wide).toMatch(/\.public-home__hero-words \{[^}]*grid-template-columns: minmax\(0, 1\.15fr\) minmax\(0, 1fr\);[^}]*grid-template-rows: 1fr auto;/)
    expect(wide).toMatch(/\.public-home__slide \{[^}]*grid-template-columns: subgrid;[^}]*grid-template-rows: subgrid;/)
    expect(wide).toMatch(/\.public-home__hero-head \{[^}]*grid-area: 1 \/ 1 \/ 3 \/ 2;[^}]*align-self: end;/)
    expect(wide).toMatch(/\.public-home__hero-subtitle \{[^}]*grid-area: 1 \/ 2;/)
    expect(wide).toMatch(/\.public-home__hero-actions \{[^}]*grid-area: 2 \/ 2;/)
    // No physical side anywhere in the opening: the Arabic page is the mirror of the English one by itself.
    const opening = css.slice(css.indexOf('.public-home__hero {'), css.indexOf('.public-home__sr-only {'))
    expect(opening).not.toMatch(/(^|[\s;{])((margin|padding|border)-)?(left|right):/)
    // From a tablet down: the picture whole at 16 : 9, the words after it in the page's own ink.
    const tablet = mediaBlock('(max-width: 991px)')
    expect(tablet).toMatch(/\.public-home__hero \{[^}]*--hero-ink: var\(--pub-ink\);/)
    expect(tablet).toMatch(/\.public-home__hero-card \{[^}]*aspect-ratio: auto;[^}]*max-height: none;[^}]*overflow: visible;/)
    expect(tablet).toMatch(/\.public-home__hero-pictures \{[^}]*position: relative;[^}]*aspect-ratio: 16 \/ 9;[^}]*overflow: hidden;/)
    expect(tablet).toMatch(/\.public-home__hero-words \{[^}]*background: none;/)
  })

  it('writes the colours of the opening as tokens of the identity, never as a colour of its own', () => {
    const opening = css.slice(css.indexOf('.public-home__hero {'), css.indexOf('.public-home__sr-only {'))
    expect(opening.length).toBeGreaterThan(2000)
    expect(opening).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/i)
  })

  it('never spaces the joined letters of the Arabic title', () => {
    expect(css).toMatch(/\[dir='rtl'\] \.public-home \.public-home__hero-title \{[^}]*letter-spacing: 0;/)
  })

  it('lays the picture of a class under its shade, and the shade under the words', () => {
    expect(css).toMatch(/\.public-home__class \{[^}]*isolation: isolate;/)
    expect(css).toMatch(/\.public-home__class > img \{[^}]*z-index: -2;/)
    expect(css).toMatch(/\.public-home__class::before \{[^}]*z-index: -1;[^}]*linear-gradient/)
  })

  it('keeps a focus ring on the cards whose whole area is the button', () => {
    for (const card of ['class', 'news-item']) expect(css).toMatch(new RegExp(`\\.public-home__${card} button:focus-visible::after \\{[^}]*outline: 3px solid`))
  })

  it('keeps the state panel of /explore outside the home page’s own one-line form', () => {
    expect(css).toMatch(/\n\.public-home__notice \{[^}]*flex-direction: column/)
    expect(css).toMatch(/\n\.public-home \.public-home__notice \{[^}]*display: grid/)
  })

  it('draws the ornament as a mask, so its colour is the page’s token', () => {
    for (const sheet of [css, shell]) {
      const layers = sheet.match(/lattice\.svg/g) ?? []
      expect(layers.length).toBeGreaterThan(0)
      expect(sheet).not.toMatch(/background[^;]*lattice\.svg/)
    }
  })

  it('stands the four pins on one line, each in its own tone of the identity, whatever the number in a row', () => {
    // TSK-106. From the palest to the identity’s red: grey, darker grey, black, red.
    const tones = [...css.matchAll(/--pin-tone: var\((--brand-[\w-]+)\);/g)].map((match) => match[1])
    expect(tones).toEqual(['--brand-edge', '--brand-muted', '--brand-black', '--brand-red'])
    expect(css).toMatch(/\.public-home__pin-body \{\s*fill: var\(--pin-tone\);/)
    expect(css).toMatch(/\.public-home__pin-node \{[^}]*stroke: var\(--pin-tone\);/)
    // The ring of a pin is 278 down a drawing 200 wide, and the line passes through its centre.
    expect(css).toMatch(/\n\.public-home__steps \{[^}]*--pin-foot: calc\(var\(--pin\) \* 1\.39\);[^}]*grid-template-columns: repeat\(4, minmax\(0, 1fr\)\);/)
    expect(css).toMatch(/\.public-home__pin \{[^}]*width: var\(--pin\);[^}]*aspect-ratio: 200 \/ 292;/)
    expect(css).toMatch(/\.public-home__step::before \{[^}]*top: calc\(var\(--pin-foot\) - 1px\);[^}]*height: 2px;/)
    // Every step draws its own stretch of the line, half a gap past either side: the stretches of a row join.
    expect(css).toMatch(/\.public-home__step::before \{[^}]*inset-inline: calc\(var\(--steps-gap\) \/ -2\);/)
    expect(css).toMatch(/\n\.public-home__steps \{[^}]*padding: 0 calc\(var\(--steps-gap\) \/ 2\);/)
    // The white face lies over the head of the pin, and the words on it are read in the page’s ink.
    expect(css).toMatch(/\.public-home__pin-face \{[^}]*position: absolute;[^}]*top: calc\(var\(--pin\) \* 0\.12\);[^}]*inset-inline: 12%;[^}]*border-radius: 50%;[^}]*background: var\(--brand-white\);/)
    // Two on a line from a small tablet down; on a phone a pin is as wide as two of them can be.
    expect(mediaBlock('(max-width: 767px)')).toMatch(/\.public-home__steps \{[^}]*grid-template-columns: repeat\(2, minmax\(0, 1fr\)\);/)
    const phone = css.slice(css.indexOf('@media (max-width: 575px) {'), css.indexOf('@media (prefers-reduced-motion: reduce) {'))
    expect(phone).toMatch(/\.public-home__steps \{[^}]*--pin: clamp\(108px, 36vw, 136px\);/)
    // «STEP 01» is spaced in English; the Arabic letters stay joined.
    expect(css).toMatch(/\[dir='rtl'\] \.public-home__step-label \{\s*letter-spacing: 0;/)
  })

  it('keeps the pins low until their section is scrolled to, and only fades them in for reduced motion', () => {
    expect(css).toMatch(/\n\.public-home__step \{[^}]*opacity: 0;[^}]*transition: opacity/)
    expect(css).toMatch(/\.public-home__steps--shown \.public-home__step \{\s*opacity: 1;/)
    // A pin grows from its ring on the line (278 of the 292 the drawing is tall).
    expect(css).toMatch(/\n\.public-home__pin \{[^}]*transform: scale\(0\.7\);[^}]*transform-origin: 50% 95\.2%;/)
    expect(css).toMatch(/\.public-home__steps--shown \.public-home__pin \{\s*transform: none;/)
    // Each pin waits for the one before it.
    expect([...css.matchAll(/--pin-wait: (\d+)ms;/g)].map((match) => Number(match[1]))).toEqual([0, 150, 300, 450])
    const reduced = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce) {'))
    expect(reduced).toMatch(/\.public-home__pin \{\s*transform: none;\s*transition: none;/)
  })
})
