import { describe, expect, it } from 'vitest'
import { maxMeasurement, measureTag, measureTags } from '../textMetrics'

function fakeContext(charWidth = 10): CanvasRenderingContext2D {
  return {
    measureText: (value: string) => ({ width: value.length * charWidth })
  } as unknown as CanvasRenderingContext2D
}

describe('text metrics', () => {
  it('measures the widest line and counts lines', () => {
    const measurement = measureTag(fakeContext(), 'ab\nabcd', 0)
    expect(measurement).toEqual({ width: 40, lines: 2 })
  })

  it('adds letter spacing between characters but not after the last one', () => {
    expect(measureTag(fakeContext(), 'abc', 5).width).toBe(40)
  })

  it('finds the widest and tallest measurement across tags', () => {
    const measurements = measureTags(fakeContext(), ['a', 'abc\nde', 'ab'], 0)
    expect(measurements.map(item => item.width)).toEqual([10, 30, 20])
    expect(maxMeasurement(measurements)).toEqual({ width: 30, lines: 2 })
  })
})
