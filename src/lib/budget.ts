// 画布与导出预算的单一配置源：UI、预览、导出都从这里取值，避免各处手写数字导致规则分叉。

export const MIN_CANVAS = 16
export const MAX_CANVAS = 8192

/**
 * 单张画布的总像素上限。
 *
 * 暂定值：先用 scripts/bench-export-memory.mjs 测出不同尺寸 / 批量下的峰值内存，
 * 再决定最终阈值并接入导出前的拦截（issue #3 要求「先测量基线，再定阈值」）。
 * 目前只用于估算与测试，不阻止渲染。
 */
export const MAX_TOTAL_PIXELS = 32 * 1024 * 1024

/** 画布每个像素在 RGBA 位图中的字节数 */
export const RGBA_BYTES_PER_PIXEL = 4

/** 画布像素数，非法输入按 0 处理 */
export function canvasPixels(width: number, height: number): number {
  const w = Math.max(0, Math.round(Number(width)))
  const h = Math.max(0, Math.round(Number(height)))
  return Number.isFinite(w) && Number.isFinite(h) ? w * h : 0
}

/** 未压缩 RGBA 位图的字节数（不含编码、中间 canvas、ZIP 缓冲） */
export function canvasRgbaBytes(width: number, height: number): number {
  return canvasPixels(width, height) * RGBA_BYTES_PER_PIXEL
}

/** 画布是否超出总像素预算；budget 可显式传入，便于压测时比较不同阈值 */
export function exceedsPixelBudget(
  width: number,
  height: number,
  budget: number = MAX_TOTAL_PIXELS
): boolean {
  return canvasPixels(width, height) > budget
}
