import { describe, expect, it } from 'vitest'
import {
  MAX_FONT_SIZE,
  MAX_OFFSET,
  MIN_FONT_SIZE,
  clampDimension,
  clampFontSize,
  clampNumber,
  clampScale,
  useImageOptions
} from '@/composables/useImageOptions'

describe('clamp helpers', () => {
  it('clamps canvas dimensions into 16..8192', () => {
    expect(clampDimension('abc')).toBe(512)
    expect(clampDimension(0)).toBe(16)
    expect(clampDimension(99999)).toBe(8192)
    expect(clampDimension(512.6)).toBe(513)
  })

  it('clamps numeric ranges', () => {
    expect(clampNumber(-200, -100, 100, 0)).toBe(-100)
    expect(clampNumber('abc', -100, 100, 7)).toBe(7)
    expect(clampNumber(500, -500, 500, 0)).toBe(500)
  })

  it('clamps font scale into 0.05..2', () => {
    expect(clampScale('abc')).toBe(1)
    expect(clampScale(0)).toBe(1)
    expect(clampScale(3)).toBe(2)
    expect(clampScale(0.5)).toBe(0.5)
  })

  it('supports offsets up to MAX_OFFSET', () => {
    const { options } = useImageOptions({ x: 1000, y: -1000 })
    expect(options.x).toBe(1000)
    expect(options.y).toBe(-1000)

    const { options: clamped } = useImageOptions({ x: 99999, y: -99999 })
    expect(clamped.x).toBe(MAX_OFFSET)
    expect(clamped.y).toBe(-MAX_OFFSET)
  })

  it('clamps fixed font size and restores the size mode', () => {
    expect(clampFontSize(0)).toBe(MIN_FONT_SIZE)
    expect(clampFontSize(99999)).toBe(MAX_FONT_SIZE)
    expect(clampFontSize('abc', 100)).toBe(100)

    const { options } = useImageOptions({})
    expect(options.fontSizeMode).toBe('scale')
    expect(options.fontSize).toBe(410)

    const { options: fixed } = useImageOptions({
      height: 1000,
      fontSizeMode: 'fixed',
      fontSize: 321.4
    })
    expect(fixed.fontSizeMode).toBe('fixed')
    expect(fixed.fontSize).toBe(321)
  })
})
