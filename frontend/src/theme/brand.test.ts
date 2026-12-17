// TSK-102: the identity is written in two files, brand.css for the stylesheets and brand.ts for Ant Design. These tests
// keep the two the same, keep the words on every ground readable, and keep the colours of the earlier looks (turquoise,
// navy, blue, purple) from coming back in a stylesheet. Vitest blanks imported stylesheets, so they are read as text.
import { beforeAll, describe, expect, it } from 'vitest'
import { theme } from 'antd'
import { BRAND, BRAND_THEME, TAGS } from './brand'

interface Stylesheet {
  name: string
  text: string
}

let names = new Map<string, string>()
let stylesheets: Stylesheet[] = []

/** A Node built-in without the Node types the app's tsconfig leaves out (tests run on Node). */
async function builtin<T>(name: string): Promise<T> {
  const specifier: string = `node:${name}`
  return (await import(/* @vite-ignore */ specifier)) as T
}

beforeAll(async () => {
  const { readFileSync, readdirSync } = await builtin<{
    readFileSync: (path: string, encoding: 'utf8') => string
    readdirSync: (path: string, options: { recursive: true }) => string[]
  }>('fs')
  const { fileURLToPath } = await builtin<{ fileURLToPath: (url: string) => string }>('url')
  const src = fileURLToPath(import.meta.url).replace(/theme[\\/]brand\.test\.ts$/, '')
  stylesheets = readdirSync(src, { recursive: true })
    .filter((file) => file.endsWith('.css'))
    .map((file) => ({ name: file.replace(/\\/g, '/'), text: readFileSync(src + file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '') }))
  const brand = stylesheets.find((sheet) => sheet.name === 'theme/brand.css')!.text
  names = new Map([...brand.matchAll(/(--brand-[\w-]+):\s*([^;]+);/g)].map((match) => [match[1]!, match[2]!.trim()]))
})

const channels = (hex: string) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16))

/** WCAG 2.2 contrast of two `#rrggbb` colours. */
function contrast(first: string, second: string): number {
  const [high, low] = [first, second]
    .map((hex) => {
      const [red, green, blue] = channels(hex).map((value) => (value / 255 <= 0.04045 ? value / 255 / 12.92 : ((value / 255 + 0.055) / 1.055) ** 2.4))
      return 0.2126 * red! + 0.7152 * green! + 0.0722 * blue!
    })
    .sort((a, b) => b - a)
  return (high! + 0.05) / (low! + 0.05)
}

/** Turquoise, blue or purple: a hue of 160°–320° that is more than a tint of grey. */
function isCold([red, green, blue]: number[]): boolean {
  const high = Math.max(red!, green!, blue!)
  const spread = high - Math.min(red!, green!, blue!)
  if (spread < 12) return false
  const sector = high === red ? ((green! - blue!) / spread + 6) % 6 : high === green ? (blue! - red!) / spread + 2 : (red! - green!) / spread + 4
  return sector * 60 >= 160 && sector * 60 <= 320
}

describe('the identity', () => {
  it('has the same colours for Ant Design as for the stylesheets', () => {
    for (const [name, color] of Object.entries(BRAND)) {
      expect(names.get(`--brand-${name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}`), name).toBe(color)
    }
  })

  it('names every colour the stylesheets ask it for', () => {
    const asked = stylesheets.flatMap(({ name, text }) => [...text.matchAll(/var\((--brand-[\w-]+)/g)].map((match) => ({ name, color: match[1]! })))
    expect(asked.length).toBeGreaterThan(100)
    expect(asked.filter(({ color }) => !names.has(color))).toEqual([])
  })

  it('keeps words readable: 4.5:1 on every ground they stand on', () => {
    const color = (name: string) => names.get(`--brand-${name}`)!
    const pairs: [string, string][] = [
      ['white', 'red'],
      ['white', 'red-strong'],
      ['white', 'black'],
      ['white', 'charcoal'],
      ['red', 'white'],
      ['red', 'paper'],
      ['red', 'red-soft'],
      ['red-strong', 'red-soft'],
      ['red-on-dark', 'black'],
      ['red-on-dark', 'charcoal'],
      ['text', 'paper'],
      ['muted', 'white'],
      ['muted', 'paper'],
      ...[0, 1, 2, 3, 4].map((tone): [string, string] => [`cover-${tone}-fg`, `cover-${tone}-bg`]),
    ]
    const weak = pairs.map(([words, ground]) => ({ words, ground, ratio: contrast(color(words), color(ground)) })).filter(({ ratio }) => ratio < 4.5)
    expect(weak).toEqual([])
  })

  it('gives the tags that only name a kind a light ground and dark words', () => {
    const token = theme.getDesignToken(BRAND_THEME)
    for (const [name, tag] of Object.entries(TAGS)) {
      // Ant Design reads `blue1` and writes one CSS variable for `blue1` and `blue-1`.
      expect(token[`${name}1` as 'blue1'], name).toBe(tag.ground)
      expect(token[`${name}-1` as 'blue-1'], name).toBe(tag.ground)
      expect(token[`${name}7` as 'blue7'], name).toBe(tag.words)
      expect(contrast(tag.words, tag.ground), name).toBeGreaterThanOrEqual(4.5)
    }
  })

  it('leaves no turquoise, blue or purple in a stylesheet but Zoom’s own button', () => {
    const cold = stylesheets.flatMap(({ name, text }) => [
      ...[...text.matchAll(/#([0-9a-f]{6}|[0-9a-f]{3})\b/gi)]
        .map((match) => ({ name, color: match[0], at: match[1]!.length === 3 ? `#${[...match[1]!].map((digit) => digit + digit).join('')}` : match[0] }))
        .filter(({ at }) => isCold(channels(at)))
        .map(({ name: file, color }) => `${file} ${color}`),
      ...[...text.matchAll(/rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/g)].filter((match) => isCold(match.slice(1, 4).map(Number))).map((match) => `${name} ${match[0]})`),
    ])
    expect(cold.sort()).toEqual(['learn/hub/hub.css #0848cc', 'learn/hub/hub.css #0b5cff', 'learn/hub/hub.css rgb(11 92 255)'])
  })
})
