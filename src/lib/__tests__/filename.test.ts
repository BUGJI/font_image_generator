import { describe, expect, it } from 'vitest'
import { buildFilename, formatTimestamp, MAX_TEXT_LEN, strLen } from '../filename'

describe('buildFilename', () => {
  it('replaces placeholders and sanitizes invalid path characters', () => {
    expect(buildFilename('Hello:/World', 0, {
      format: '{timestamp}.{text}.{ext}',
      ext: 'png',
      timestamp: '20260101-120000'
    })).toBe('20260101-120000.Hello__World.png')
  })

  it('does not replace placeholders that came from the text itself', () => {
    expect(buildFilename('{number}', 0, {
      format: '{text}.{ext}',
      ext: 'png',
      timestamp: '20260101-120000'
    })).toBe('{number}.png')
  })

  it('appends the extension when the template has no {ext}', () => {
    expect(buildFilename('hello', 3, {
      format: '{text}',
      ext: '.jpg',
      timestamp: '20260101-120000'
    })).toBe('hello.jpg')
  })

  it('truncates long text but keeps the extension', () => {
    const name = buildFilename('中'.repeat(120), 0, {
      format: '{text}.{ext}',
      ext: 'webp',
      timestamp: '20260101-120000'
    })
    expect(name.endsWith('.webp')).toBe(true)
    expect(strLen(name.slice(0, -5))).toBe(MAX_TEXT_LEN)
  })

  it('supports a custom text limit', () => {
    const name = buildFilename('中'.repeat(120), 0, {
      format: '{text}.{ext}',
      ext: 'webp',
      timestamp: '20260101-120000',
      maxTextLength: 10
    })
    expect(name.endsWith('.webp')).toBe(true)
    expect(strLen(name.slice(0, -5))).toBe(10)
  })

  it('supports a custom number padding', () => {
    expect(buildFilename('hello', 0, {
      format: '{number}.{ext}',
      ext: 'png',
      timestamp: '20260101-120000',
      numberPad: 4
    })).toBe('0001.png')
  })

  it('formats timestamps consistently', () => {
    expect(formatTimestamp(new Date(2026, 0, 2, 3, 4, 5))).toBe('20260102-030405')
  })
})
