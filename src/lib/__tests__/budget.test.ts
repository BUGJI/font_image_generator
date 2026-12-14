import { describe, expect, it } from 'vitest'
import {
  MAX_CANVAS,
  MAX_TOTAL_PIXELS,
  MIN_CANVAS,
  RGBA_BYTES_PER_PIXEL,
  canvasPixels,
  canvasRgbaBytes,
  exceedsPixelBudget
} from '../budget'

describe('budget', () => {
  it('画布尺寸与像素数按整数计算', () => {
    expect(canvasPixels(512, 512)).toBe(262144)
    expect(canvasPixels(512.4, 511.6)).toBe(512 * 512)
    expect(canvasPixels(-10, 512)).toBe(0)
    expect(canvasPixels(Number.NaN, 512)).toBe(0)
  })

  it('RGBA 位图按每像素 4 字节估算', () => {
    expect(canvasRgbaBytes(1024, 1024)).toBe(1024 * 1024 * RGBA_BYTES_PER_PIXEL)
    // 上限尺寸的单张位图就是 256 MiB，正是需要总像素预算的原因
    expect(canvasRgbaBytes(MAX_CANVAS, MAX_CANVAS)).toBe(256 * 1024 * 1024)
  })

  it('默认预算下 8192x8192 超限，4096x4096 不超限', () => {
    expect(exceedsPixelBudget(MAX_CANVAS, MAX_CANVAS)).toBe(true)
    expect(exceedsPixelBudget(4096, 4096)).toBe(false)
    // 同面积的窄长画布也按总像素判定
    expect(exceedsPixelBudget(MAX_CANVAS, 4096)).toBe(false)
    expect(exceedsPixelBudget(MAX_CANVAS, 4097)).toBe(true)
  })

  it('可以显式传入预算，便于压测比较不同阈值', () => {
    expect(exceedsPixelBudget(1024, 1024, 1024 * 1024)).toBe(false)
    expect(exceedsPixelBudget(1024, 1024, 1024 * 1024 - 1)).toBe(true)
    expect(exceedsPixelBudget(MIN_CANVAS, MIN_CANVAS, 0)).toBe(true)
  })

  it('默认总像素预算高于单边最小画布、低于最大画布', () => {
    expect(MAX_TOTAL_PIXELS).toBeGreaterThan(MIN_CANVAS * MIN_CANVAS)
    expect(MAX_TOTAL_PIXELS).toBeLessThan(MAX_CANVAS * MAX_CANVAS)
  })
})
