// TSK-099, TSK-100: the rules of the home page's stylesheet that jsdom cannot show. Vitest blanks imported stylesheets, so these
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
})
