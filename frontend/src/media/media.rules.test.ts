// TEST-391 (frontend) — TSK-092: the local mirror of the lesson-file rules.
import { describe, expect, it } from 'vitest'
import { acceptOf, checkLocalFile, isOwnMediaPath, mediaTypeOfFile, megabytes } from './media.rules'

const HEX = '0123456789abcdef0123456789abcdef'
const file = (name: string, type: string, size = 10) => ({ name, type, size })

describe('lesson media rules (frontend mirror)', () => {
  it('reads the declared type, its aliases, and the extension when the browser gives none', () => {
    expect(mediaTypeOfFile(file('a.mp3', 'audio/mpeg'))).toBe('audio/mpeg')
    expect(mediaTypeOfFile(file('a.mp3', 'audio/mp3'))).toBe('audio/mpeg')
    expect(mediaTypeOfFile(file('a.M4A', ''))).toBe('audio/mp4')
    expect(mediaTypeOfFile(file('a.pdf', 'application/octet-stream'))).toBe('application/pdf')
    expect(mediaTypeOfFile(file('a.mp4', 'video/mp4'))).toBeNull()
    expect(mediaTypeOfFile(file('a.svg', 'image/svg+xml'))).toBeNull()
  })

  it('refuses another family, an empty file and an over-size file before sending', () => {
    expect(checkLocalFile(file('a.pdf', 'application/pdf'), ['audio'])).toEqual({ problem: { kind: 'type' } })
    expect(checkLocalFile(file('a.pdf', 'application/pdf', 0), ['pdf'])).toEqual({ problem: { kind: 'empty' } })
    expect(checkLocalFile(file('a.png', 'image/png', 5 * 1024 * 1024 + 1), ['image'])).toEqual({ problem: { kind: 'size', maxBytes: 5 * 1024 * 1024 } })
    expect(checkLocalFile(file('a.ogg', 'audio/ogg', 1024), ['audio'])).toEqual({ type: 'audio/ogg' })
  })

  it('lists the types and extensions of the families in the accept attribute', () => {
    const accept = acceptOf(['pdf'])
    expect(accept).toContain('application/pdf')
    expect(accept).toContain('.pdf')
    expect(accept).not.toContain('audio')
  })

  it('knows its own media path and nothing else', () => {
    expect(isOwnMediaPath(`/api/media/${HEX}.mp3`)).toBe(true)
    expect(isOwnMediaPath(`https://evil.example/api/media/${HEX}.mp3`)).toBe(false)
    expect(isOwnMediaPath(`/api/media/${HEX}.exe`)).toBe(false)
    expect(isOwnMediaPath(null)).toBe(false)
    expect(megabytes(20 * 1024 * 1024)).toBe(20)
  })
})
