// 图像选项的默认值、范围与规范化：纯函数版本，供 composable 与 Render Specification 共用。
// 保持 useImageOptions 的旧导出路径不变，避免 UI 与服务层各自维护一套边界。

import { MAX_CANVAS, MIN_CANVAS } from './budget'
import { clampNumber } from './validate'

export { clampNumber }
export { MAX_CANVAS, MIN_CANVAS }

export const DEFAULT_CANVAS = 512
export const DEFAULT_SCALE = 0.2
export const DEFAULT_TEXT_COLOR = '#222222ff'
export const DEFAULT_BG_COLOR = '#00000000'
export const MAX_OFFSET = 4096
export const MIN_FONT_SIZE = 1
export const MAX_FONT_SIZE = MAX_CANVAS

export type FontSizeMode = 'scale' | 'fixed'

const HEX_COLOR = /^#[0-9a-f]{6}([0-9a-f]{2})?$/i

export interface ImageOptions {
  width: number
  height: number
  textColor: string
  bgColor: string
  scale: number
  fontSizeMode: FontSizeMode
  fontSize: number
  letterSpacing: number
  lineHeight: number
  x: number
  y: number
  format: string
}

export function clampDimension(value: unknown, fallback = DEFAULT_CANVAS) {
  const n = Math.round(Number(value))
  if (!Number.isFinite(n)) return fallback
  return Math.min(MAX_CANVAS, Math.max(MIN_CANVAS, n))
}

export function clampScale(value: unknown, fallback = 1) {
  const n = Number(value)
  if (!Number.isFinite(n) || n <= 0) return fallback
  return Math.min(2, Math.max(0.05, n))
}

export function clampFontSize(value: unknown, fallback = Math.round(DEFAULT_CANVAS * 0.8)) {
  if (value === null || value === undefined || value === '') return fallback
  const n = Math.round(Number(value))
  if (!Number.isFinite(n)) return fallback
  return Math.min(MAX_FONT_SIZE, Math.max(MIN_FONT_SIZE, n))
}

/** 把存档 / 外部输入规范成完整的 ImageOptions；非法字段回退到默认值 */
export function normalizeImageOptions(saved: unknown): ImageOptions {
  const options: ImageOptions = {
    width: DEFAULT_CANVAS,
    height: DEFAULT_CANVAS,
    textColor: DEFAULT_TEXT_COLOR,
    bgColor: DEFAULT_BG_COLOR,
    scale: DEFAULT_SCALE,
    fontSizeMode: 'scale',
    fontSize: Math.round(DEFAULT_CANVAS * 0.8 * DEFAULT_SCALE),
    letterSpacing: 0,
    lineHeight: 1.2,
    x: 0,
    y: 0,
    format: 'image/png'
  }

  if (!saved || typeof saved !== 'object') return options
  const raw = saved as Record<string, unknown>
  options.width = clampDimension(raw.width)
  options.height = clampDimension(raw.height)
  options.scale = clampScale(raw.scale, DEFAULT_SCALE)
  options.fontSizeMode = raw.fontSizeMode === 'fixed' ? 'fixed' : 'scale'
  options.fontSize = clampFontSize(
    raw.fontSize,
    Math.round(options.height * 0.8 * options.scale)
  )
  options.letterSpacing = Math.round(clampNumber(raw.letterSpacing, -100, 100, 0))
  options.lineHeight = clampNumber(raw.lineHeight, 0.2, 2.2, 1.2)
  options.x = Math.round(clampNumber(raw.x, -MAX_OFFSET, MAX_OFFSET, 0))
  options.y = Math.round(clampNumber(raw.y, -MAX_OFFSET, MAX_OFFSET, 0))
  if (typeof raw.textColor === 'string' && HEX_COLOR.test(raw.textColor)) {
    options.textColor = raw.textColor
  }
  if (typeof raw.bgColor === 'string' && HEX_COLOR.test(raw.bgColor)) {
    options.bgColor = raw.bgColor
  }
  if (raw.format === 'image/png' || raw.format === 'image/jpeg' || raw.format === 'image/webp') {
    options.format = raw.format
  }

  return options
}
