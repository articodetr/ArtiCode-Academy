// TEST-390 (unit) — TSK-092: the pure rules of a lesson file.
import { describe, expect, it } from 'vitest';
import {
  bytesMatchType,
  LESSON_MEDIA_FILE_PATTERN,
  LESSON_MEDIA_MAX_BYTES,
  lessonMediaTypeOf,
  OWN_MEDIA_PATH_PATTERN,
  parseByteRange,
  referencedMediaFiles,
  uploadedFileName,
} from './media.rules.js';

const HEX = '0123456789abcdef0123456789abcdef';

describe('lesson media rules', () => {
  it('reads the Content-Type, ignoring parameters and case, and refuses video and anything else', () => {
    expect(lessonMediaTypeOf('Audio/MPEG; charset=binary')).toBe('audio/mpeg');
    expect(lessonMediaTypeOf('application/pdf')).toBe('application/pdf');
    expect(lessonMediaTypeOf('video/mp4')).toBeNull();
    expect(lessonMediaTypeOf('image/svg+xml')).toBeNull();
    expect(lessonMediaTypeOf(undefined)).toBeNull();
    expect(LESSON_MEDIA_MAX_BYTES).toBe(20 * 1024 * 1024);
  });

  it('checks the first bytes of each non-image type', () => {
    expect(bytesMatchType(Buffer.from('%PDF-1.7'), 'application/pdf')).toBe(true);
    expect(bytesMatchType(Buffer.from('<html>'), 'application/pdf')).toBe(false);
    expect(bytesMatchType(Buffer.from('ID3\x03'), 'audio/mpeg')).toBe(true);
    expect(bytesMatchType(Buffer.from([0xff, 0xfb, 0x90]), 'audio/mpeg')).toBe(true);
    expect(bytesMatchType(Buffer.from('\0\0\0\x20ftypM4A '), 'audio/mp4')).toBe(true);
    expect(bytesMatchType(Buffer.from('OggS\0'), 'audio/ogg')).toBe(true);
    expect(bytesMatchType(Buffer.from('RIFF\0\0\0\0WAVEfmt '), 'audio/wav')).toBe(true);
    expect(bytesMatchType(Buffer.from('RIFF\0\0\0\0WEBPVP8 '), 'audio/wav')).toBe(false);
    expect(bytesMatchType(Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0]), 'audio/webm')).toBe(true);
    expect(bytesMatchType(Buffer.alloc(0), 'audio/ogg')).toBe(false);
  });

  it('names and paths: only 32 hex characters and a known extension', () => {
    expect(LESSON_MEDIA_FILE_PATTERN.test(`${HEX}.mp3`)).toBe(true);
    expect(LESSON_MEDIA_FILE_PATTERN.test(`${HEX}.exe`)).toBe(false);
    expect(LESSON_MEDIA_FILE_PATTERN.test(`../${HEX}.mp3`)).toBe(false);
    expect(OWN_MEDIA_PATH_PATTERN.test(`/api/media/${HEX}.pdf`)).toBe(true);
    expect(OWN_MEDIA_PATH_PATTERN.test(`https://evil.example/api/media/${HEX}.pdf`)).toBe(false);
    expect([...referencedMediaFiles(JSON.stringify({ url: `/api/media/${HEX}.pdf`, other: `/api/media/${HEX}.exe` }))]).toEqual([`${HEX}.pdf`]);
  });

  it('keeps the last segment of the uploader’s file name, without control characters, at most 200 characters', () => {
    expect(uploadedFileName(encodeURIComponent('سورة الإخلاص.mp3'))).toBe('سورة الإخلاص.mp3');
    expect(uploadedFileName(encodeURIComponent('C:\\Users\\x\\notes.pdf'))).toBe('notes.pdf');
    expect(uploadedFileName(encodeURIComponent('a\nb.pdf'))).toBe('ab.pdf');
    expect(uploadedFileName('%E0%A4%A')).toBeNull();
    expect(uploadedFileName(encodeURIComponent('   '))).toBeNull();
    expect([...(uploadedFileName(encodeURIComponent('ب'.repeat(250))) ?? '')]).toHaveLength(200);
  });

  it('parses one byte range', () => {
    expect(parseByteRange(undefined, 100)).toBeNull();
    expect(parseByteRange('bytes=0-9', 100)).toEqual({ start: 0, end: 9 });
    expect(parseByteRange('bytes=90-', 100)).toEqual({ start: 90, end: 99 });
    expect(parseByteRange('bytes=-10', 100)).toEqual({ start: 90, end: 99 });
    expect(parseByteRange('bytes=50-500', 100)).toEqual({ start: 50, end: 99 });
    expect(parseByteRange('bytes=100-', 100)).toBe('unsatisfiable');
    expect(parseByteRange('bytes=-0', 100)).toBe('unsatisfiable');
    expect(parseByteRange('bytes=0-1,5-6', 100)).toBeNull();
    expect(parseByteRange('bytes=9-1', 100)).toBeNull();
  });
});
