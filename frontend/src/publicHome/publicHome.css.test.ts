// TSK-099: the rules of the home page's stylesheet that jsdom cannot show. Vitest blanks imported stylesheets, so these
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
  it('stacks the three pictures only on a screen tall and wide enough, and never against reduced motion', () => {
    const stack = mediaBlock('(min-width: 768px) and (min-height: 640px) and (prefers-reduced-motion: no-preference)')
    expect(stack).toContain('position: sticky')
    // Nowhere else: a small or a short screen scrolls them one after the other.
    expect(css.split('position: sticky')).toHaveLength(2)
    // A sticky child stops working under an ancestor that scrolls: the bands clip instead.
    expect(css).toMatch(/\.public-home__hero \{[^}]*overflow: clip/)
    expect(css).not.toMatch(/\.public-home__story \{[^}]*overflow/)
  })

  it('turns every animation off for reduced motion', () => {
    const animated = [...css.matchAll(/([^{}]+)\{[^{}]*animation: public-home-[^{}]*\}/g)].map((match) => match[1]!.trim())
    expect(animated).toHaveLength(2)
    const reduced = mediaBlock('(prefers-reduced-motion: reduce)')
    for (const selector of animated) expect(reduced).toContain(selector)
  })

  it('never spaces the joined letters of the Arabic title', () => {
    expect(css).toMatch(/\[dir='rtl'\] \.public-home \.public-home__hero-title \{[^}]*letter-spacing: 0;/)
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

describe('the header over the opening picture', () => {
  it('floats above the page and lets the pointer through beside the bar', () => {
    expect(shell).toMatch(/\.public-catalog__header\.public-catalog__header--overlay \{[^}]*position: fixed[^}]*pointer-events: none/)
    expect(shell).toMatch(/\.public-catalog__header--overlay \.public-catalog__header-inner \{[^}]*pointer-events: auto/)
  })
})
