import { describe, expect, it } from 'vitest'
import {
  EXPORT_WARN_BYTES,
  MAX_CANVAS,
  MAX_TOTAL_PIXELS,
  MIN_CANVAS,
  RGBA_BYTES_PER_PIXEL,
  ZIP_STREAM_THRESHOLD_BYTES,
  canvasPixels,
  canvasRgbaBytes,
  estimateEncodedBytes,
  estimateExportPeakBytes,
  estimateZipBytes,
  exceedsPixelBudget,
  isCanvasBlockedByBudget,
  shouldStreamZip,
  shouldWarnExportBudget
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

  it('开启忽略预算开关后不再拦截画布', () => {
    expect(isCanvasBlockedByBudget(MAX_CANVAS, MAX_CANVAS, false)).toBe(true)
    expect(isCanvasBlockedByBudget(MAX_CANVAS, MAX_CANVAS, true)).toBe(false)
    expect(isCanvasBlockedByBudget(4096, 4096, false)).toBe(false)
  })

  it('导出规模估算与压测基线量级一致', () => {
    // 1024×20：实测 +27 MB，估算 28 MB
    const mb = (n: number) => n / 1024 / 1024
    expect(mb(estimateExportPeakBytes(1024, 1024, 20))).toBeCloseTo(28, 0)
    // 512×20：实测 +7 MB
    expect(mb(estimateExportPeakBytes(512, 512, 20))).toBeCloseTo(7, 0)
    // 4096×20：编码图 259 MB，估算归档 320 MB
    expect(mb(estimateZipBytes(4096, 4096, 20))).toBeCloseTo(320, 0)
    expect(estimateEncodedBytes(512, 512) * 4).toBe(estimateEncodedBytes(1024, 1024))
  })

  it('仅在未忽略预算时对大规模导出给出提示', () => {
    expect(shouldWarnExportBudget(4096, 4096, 20, false)).toBe(true)
    expect(shouldWarnExportBudget(4096, 4096, 20, true)).toBe(false)
    expect(shouldWarnExportBudget(512, 512, 5, false)).toBe(false)
    // 阈值附近
    const count = Math.ceil(EXPORT_WARN_BYTES / estimateEncodedBytes(1024, 1024)) + 1
    expect(shouldWarnExportBudget(1024, 1024, count, false)).toBe(true)
    expect(shouldWarnExportBudget(1024, 1024, count - 50, false)).toBe(false)
  })

  it('ZIP 估计超过阈值时才走流式', () => {
    expect(shouldStreamZip(4096, 4096, 20)).toBe(true)
    expect(shouldStreamZip(1024, 1024, 20)).toBe(false)
    expect(shouldStreamZip(4096, 4096, 20, Number.MAX_SAFE_INTEGER)).toBe(false)
    // 4096×20 归档估算约 320 MB，高于 200 MB 阈值
    expect(estimateZipBytes(4096, 4096, 20)).toBeGreaterThan(ZIP_STREAM_THRESHOLD_BYTES)
  })
})
