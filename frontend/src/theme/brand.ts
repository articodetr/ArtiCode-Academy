// The identity's colours for Ant Design (TSK-102, D-R241): red and white first, black beside them. Its theme computes
// shades from literal colours, so the ones it needs are repeated here from theme/brand.css — brand.test.ts keeps the two
// the same. Every nested theme (the public pages, the sign-in pages, the learner's pages) inherits these from
// app/App.tsx; none names a colour of its own.
import type { ThemeConfig } from 'antd'

export const BRAND = {
  red: '#c8102e',
  redStrong: '#a30d25',
  redSoft: '#fbe7ea',
  redSofter: '#fef5f6',
  black: '#141414',
  charcoal: '#2b2b2b',
  faint: '#858585',
  edge: '#cfcccc',
  line: '#e6e3e3',
  paper: '#f7f6f6',
} as const

// A field in use has a black frame: a red one would read as a field in error.
const FIELD = { activeBorderColor: BRAND.black, hoverBorderColor: BRAND.faint, activeShadow: '0 0 0 2px rgba(20, 20, 20, 0.08)' }

// «On» is black: a red tick or switch would read as «off» or «wrong».
const CHOICE = { colorPrimary: BRAND.black, colorPrimaryHover: BRAND.charcoal, colorPrimaryActive: BRAND.black }

// The ground, frame and words of a tag that only names a kind or a state (a role, a mode, «open», «online»). Ant Design
// would shade them from the seeds below, and the shades of a near-black are too dark to write on. The frame is darker
// than the one of a plain tag, so «open» still stands out beside «planned».
export const TAGS = {
  blue: { ground: '#f3f2f2', frame: '#8f8b8b', words: BRAND.black },
  geekblue: { ground: BRAND.paper, frame: BRAND.edge, words: BRAND.charcoal },
  cyan: { ground: '#f6f1ef', frame: '#cdbfba', words: '#5a4b46' },
  purple: { ground: '#f6f1f1', frame: '#eeb4bd', words: '#7a0d21' },
} as const

// Each shade has two names (`blue-1`, `blue1`) and one CSS variable, so both must be given.
const TAG_SHADES = Object.fromEntries(
  Object.entries(TAGS).flatMap(([name, { ground, frame, words }]) =>
    [[1, ground], [3, frame], [7, words]].flatMap(([step, color]) => [[`${name}-${step}`, color], [`${name}${step}`, color]]),
  ),
)

export const BRAND_THEME: ThemeConfig = {
  token: {
    colorPrimary: BRAND.red,
    colorLink: BRAND.redStrong,
    colorLinkHover: BRAND.red,
    colorLinkActive: BRAND.redStrong,
    // «For your information» is neutral; so are the tags that only name a kind (a role, a mode, «open», «new»). Green,
    // gold, orange and red keep their meaning.
    colorInfo: BRAND.charcoal,
    colorInfoBg: TAGS.blue.ground,
    colorInfoBorder: TAGS.blue.frame,
    blue: BRAND.charcoal,
    geekblue: '#4a4a4a',
    cyan: '#6b6262',
    purple: '#7a0d21',
    magenta: BRAND.red,
    ...TAG_SHADES,
  },
  components: {
    Alert: { colorInfo: BRAND.charcoal, colorInfoBg: BRAND.paper, colorInfoBorder: BRAND.edge },
    // A row's «open», «edit», … beside a red «delete».
    Button: { colorLink: BRAND.black, colorLinkHover: BRAND.red, colorLinkActive: BRAND.redStrong },
    Checkbox: CHOICE,
    DatePicker: FIELD,
    Input: FIELD,
    InputNumber: FIELD,
    Radio: CHOICE,
    Select: { activeBorderColor: BRAND.black, hoverBorderColor: BRAND.faint, activeOutlineColor: 'rgba(20, 20, 20, 0.08)' },
    Switch: CHOICE,
  },
}
