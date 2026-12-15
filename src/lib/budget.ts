// 画布与导出预算的单一配置源：UI、预览、导出都从这里取值，避免各处手写数字导致规则分叉。

export const MIN_CANVAS = 16
export const MAX_CANVAS = 8192

/**
 * 单张画布的总像素上限（≈8192×4096，单张原始 RGBA 位图 ≤128 MiB）。
 *
 * 阈值来自 scripts/bench-export-memory.mjs 的实测基线（issue #3）：
 * 单张 8192×8192 的峰值增量约 465 MB，必须按总像素而不是单边长度限制。
 * 超出预算的画布不会进入预览/导出渲染；用户可在设置中开启「忽略像素预算限制」。
 */
export const MAX_TOTAL_PIXELS = 32 * 1024 * 1024

/** 画布每个像素在 RGBA 位图中的字节数 */
export const RGBA_BYTES_PER_PIXEL = 4

/**
 * 导出前估算的告警阈值：预计峰值超过它时提示用户，但允许继续。
 * 取值参考压测中 4096×20 档（峰值增量约 268 MB）明显高于常规导出。
 */
export const EXPORT_WARN_BYTES = 256 * 1024 * 1024

/**
 * 估算归档大小超过该值时改用主进程流式打包 ZIP，避免渲染进程长期持有全部图片。
 * 实测 4096×20 归档约 259 MB 时 ZIP 阶段主进程 RSS 约 654 MB（约 2.5 倍），
 * 因此阈值取 ~200 MB。
 */
export const ZIP_STREAM_THRESHOLD_BYTES = 200 * 1024 * 1024

/** 压测中 PNG 编码后大小约为原始 RGBA 的 20%，估算时按 25% 留出余量 */
export const ESTIMATED_ENCODE_RATIO = 0.25

/** 单张渲染的 Canvas / 中间位图开销约等于 2 份 RGBA 位图（实测 8192² 约 1.8×） */
export const RENDER_OVERHEAD_FACTOR = 2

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

/** 考虑用户「忽略像素预算限制」开关后的统一判定 */
export function isCanvasBlockedByBudget(
  width: number,
  height: number,
  ignoreBudget = false,
  budget: number = MAX_TOTAL_PIXELS
): boolean {
  return !ignoreBudget && exceedsPixelBudget(width, height, budget)
}

/** 单张图片编码后的估算字节数 */
export function estimateEncodedBytes(width: number, height: number): number {
  return Math.round(canvasRgbaBytes(width, height) * ESTIMATED_ENCODE_RATIO)
}

/** 批量导出的归档体积估算：图片本身已压缩，接近编码后大小之和 */
export function estimateZipBytes(width: number, height: number, count: number): number {
  const n = Math.max(0, Math.floor(Number(count) || 0))
  return estimateEncodedBytes(width, height) * n
}

/**
 * 批量导出的峰值内存估算。
 * 压测基线（见 issue #3）：批量时峰值主要来自累积的编码图 + 单张渲染的工作位图；
 * 512×20 估算 7 MB（实测 +7 MB），1024×20 估算 28 MB（实测 +27 MB），
 * 8192×1 估算 576 MB（实测 +465 MB，偏保守）。
 */
export function estimateExportPeakBytes(width: number, height: number, count: number): number {
  const rgba = canvasRgbaBytes(width, height)
  return Math.round(estimateEncodedBytes(width, height) * Math.max(0, Math.floor(Number(count) || 0))
    + rgba * RENDER_OVERHEAD_FACTOR)
}

/** 导出前是否需要提示用户规模较大 */
export function shouldWarnExportBudget(
  width: number,
  height: number,
  count: number,
  ignoreBudget = false,
  warnBytes: number = EXPORT_WARN_BYTES
): boolean {
  return !ignoreBudget && estimateExportPeakBytes(width, height, count) > warnBytes
}

/** ZIP 是否应走流式打包（与是否忽略像素预算无关，纯内存优化） */
export function shouldStreamZip(
  width: number,
  height: number,
  count: number,
  thresholdBytes: number = ZIP_STREAM_THRESHOLD_BYTES
): boolean {
  return estimateZipBytes(width, height, count) > thresholdBytes
}

export function formatMb(bytes: number): number {
  return Math.round(bytes / 1024 / 1024)
}
