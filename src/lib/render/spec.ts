// Render Specification：描述一次渲染所需的全部用户意图与参数。
// 所有来自 UI / 存档 / 导入的输入都先经过这里规范化，再交给 resolver 解析成预览与导出共用的结果。

import { FALLBACK_FONT } from '../css'
import { normalizeColor } from '../color'
import { sanitizeEffects, type TextEffect } from '../effects'
import {
  DEFAULT_BG_COLOR,
  DEFAULT_TEXT_COLOR,
  normalizeImageOptions,
  type FontSizeMode,
  type ImageOptions
} from '../imageOptions'
import { sanitizeLetterEffect, type LetterEffect } from '../letterEffects'

export const RENDER_SPEC_VERSION = 1

export const RENDER_FORMATS = ['image/png', 'image/jpeg', 'image/webp'] as const
export type RenderFormat = typeof RENDER_FORMATS[number]

export interface RenderFontSource {
  family: string
  isCustom?: boolean
  bold?: boolean
  italic?: boolean
}

export interface RenderSpecSource {
  text: string
  index: number
  /** 不传时按 `${index}:${text}` 生成，预览与导出必须使用同一规则 */
  seedKey?: string
  options: ImageOptions | Record<string, unknown>
  font: RenderFontSource
  effects?: unknown
  letterEffect?: unknown
  customCss?: unknown
  underline?: unknown
  strikethrough?: unknown
}

export interface RenderSpec {
  version: typeof RENDER_SPEC_VERSION
  item: {
    index: number
    text: string
    seedKey: string
  }
  canvas: {
    width: number
    height: number
    format: RenderFormat
  }
  text: {
    color: string
    background: string
    letterSpacing: number
    lineHeight: number
    x: number
    y: number
    underline: boolean
    strikethrough: boolean
  }
  font: {
    family: string
    isCustom: boolean
    bold: boolean
    italic: boolean
    sizeMode: FontSizeMode
    fontSize: number
    scale: number
  }
  effects: TextEffect[]
  letterEffect: LetterEffect
  customCss: string
}

export type RenderSpecOptions = Omit<RenderSpecSource, 'text' | 'index' | 'seedKey'>

/** 预览与导出共用的分割词确定性种子标识 */
export function createRenderSeedKey(index: number, text: string) {
  return `${index}:${text}`
}

function normalizeIndex(value: unknown) {
  const n = Math.round(Number(value))
  return Number.isFinite(n) && n >= 0 ? n : 0
}

function normalizeFormat(value: unknown): RenderFormat {
  return value === 'image/jpeg' || value === 'image/webp' ? value : 'image/png'
}

/** 把任意快照 / 外部输入规范成稳定的 RenderSpec */
export function createRenderSpec(source: RenderSpecSource): RenderSpec {
  const options = normalizeImageOptions(source.options)
  const text = typeof source.text === 'string' ? source.text : String(source.text ?? '')
  const index = normalizeIndex(source.index)
  const family = typeof source.font?.family === 'string' && source.font.family.trim()
    ? source.font.family.trim()
    : FALLBACK_FONT

  return {
    version: RENDER_SPEC_VERSION,
    item: {
      index,
      text,
      seedKey: typeof source.seedKey === 'string' && source.seedKey.length > 0
        ? source.seedKey
        : createRenderSeedKey(index, text)
    },
    canvas: {
      width: options.width,
      height: options.height,
      format: normalizeFormat(options.format)
    },
    text: {
      color: normalizeColor(options.textColor, DEFAULT_TEXT_COLOR),
      background: normalizeColor(options.bgColor, DEFAULT_BG_COLOR),
      letterSpacing: options.letterSpacing,
      lineHeight: options.lineHeight,
      x: options.x,
      y: options.y,
      underline: source.underline === true,
      strikethrough: source.strikethrough === true
    },
    font: {
      family,
      isCustom: source.font?.isCustom === true,
      bold: source.font?.bold === true,
      italic: source.font?.italic === true,
      sizeMode: options.fontSizeMode,
      fontSize: options.fontSize,
      scale: options.scale
    },
    effects: sanitizeEffects(source.effects),
    letterEffect: sanitizeLetterEffect(source.letterEffect),
    customCss: typeof source.customCss === 'string' ? source.customCss : ''
  }
}
