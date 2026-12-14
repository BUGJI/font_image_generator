import { reactive } from 'vue'
import { clampNumber } from '@/lib/validate'
import { MAX_CANVAS, MIN_CANVAS } from '@/lib/budget'

export { clampNumber }
export { MAX_CANVAS, MIN_CANVAS }

export const DEFAULT_CANVAS = 512
export const DEFAULT_SCALE = 0.2
export const DEFAULT_TEXT_COLOR = '#222222ff'
export const DEFAULT_BG_COLOR = '#ffffffff'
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

export function useImageOptions(
  saved: Record<string, unknown> | null | undefined,
  onChange?: () => void
) {
  const options = reactive<ImageOptions>({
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
  })

  if (saved && typeof saved === 'object') {
    options.width = clampDimension(saved.width)
    options.height = clampDimension(saved.height)
    options.scale = clampScale(saved.scale, DEFAULT_SCALE)
    options.fontSizeMode = saved.fontSizeMode === 'fixed' ? 'fixed' : 'scale'
    options.fontSize = clampFontSize(
      saved.fontSize,
      Math.round(options.height * 0.8 * options.scale)
    )
    options.letterSpacing = Math.round(clampNumber(saved.letterSpacing, -100, 100, 0))
    options.lineHeight = clampNumber(saved.lineHeight, 0.2, 2.2, 1.2)
    options.x = Math.round(clampNumber(saved.x, -MAX_OFFSET, MAX_OFFSET, 0))
    options.y = Math.round(clampNumber(saved.y, -MAX_OFFSET, MAX_OFFSET, 0))
    if (typeof saved.textColor === 'string' && HEX_COLOR.test(saved.textColor)) {
      options.textColor = saved.textColor
    }
    if (typeof saved.bgColor === 'string' && HEX_COLOR.test(saved.bgColor)) {
      options.bgColor = saved.bgColor
    }
    if (
      saved.format === 'image/png' ||
      saved.format === 'image/jpeg' ||
      saved.format === 'image/webp'
    ) {
      options.format = saved.format
    }
  }

  function getCanvasWidth() {
    return clampDimension(options.width)
  }

  function getCanvasHeight() {
    return clampDimension(options.height)
  }

  function commitDimension(key: 'width' | 'height') {
    options[key] = clampDimension(options[key])
    onChange?.()
  }

  return { options, getCanvasWidth, getCanvasHeight, commitDimension }
}

export type ImageOptionsApi = ReturnType<typeof useImageOptions>
