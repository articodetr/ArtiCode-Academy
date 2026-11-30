// TEST-332 — the random level code (CH-0372; a subject's code is the server's since MOD-21).
import { describe, expect, it } from 'vitest'
import { LEVEL_CODE_PATTERN } from '../courses/levels.form'
import { LEVEL_CODE_PREFIX, generateUniqueCode } from './codeGenerator'

describe('generateUniqueCode', () => {
  it('makes PREFIX-XXXX codes the server accepts, without look-alike characters', () => {
    for (let i = 0; i < 200; i++) {
      const level = generateUniqueCode(LEVEL_CODE_PREFIX, [])
      expect(level).toMatch(/^LVL-[A-Z2-9]{4}$/)
      expect(LEVEL_CODE_PATTERN.test(level)).toBe(true)
      expect(level.slice(4)).not.toMatch(/[01OIL]/)
    }
  })

  it('never returns a code already in the list, whatever its case', () => {
    // A scripted random: the first two draws give SUB-AAAA (taken, in lower case), the next SUB-BBBB.
    const draws = [0, 0, 0, 0, 0.04, 0.04, 0.04, 0.04]
    let n = 0
    const random = () => draws[n++] ?? 0.5
    expect(generateUniqueCode('SUB', ['sub-aaaa'], random)).toBe('SUB-BBBB')
  })

  it('grows the code when the short ones keep clashing, so it always ends', () => {
    const code = generateUniqueCode('SUB', ['SUB-AAAA'], () => 0)
    expect(code).toBe('SUB-AAAAA')
  })
})
