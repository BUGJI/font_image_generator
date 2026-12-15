// Render Resolver：把 RenderSpec 解析成预览与导出共用的样式、随机结果与几何边界。
// 解析结果只依赖 spec（以及预览动画的临时相位偏移），不读取组件状态。

import { blendOnWhite, hexToRgba } from '../color'
import {
  analyzeCustomCss,
  analyzeTextExtraBounds,
  fontFamilyExpr,
  parseCssDeclarations,
  type CssAnalysis
} from '../css'
import {
  resolveEffects,
  resolvedEffectsToCss,
  type ResolvedEffects
} from '../effects'
import {
  clampDimension,
  clampFontSize,
  clampNumber,
  clampScale,
  MAX_OFFSET
} from '../imageOptions'
import {
  isLetterEffectActive,
  letterEffectExtraBounds,
  resolveLetterLines,
  resolveLetterSeed,
  type LetterLine,
  type LetterSeedScope
} from '../letterEffects'
import type { RenderSpec } from './spec'
import type { TextMeasurement } from '../textMetrics'

export interface ResolveRenderOptions {
  /** 仅预览使用的逐字动画相位偏移（度）；导出始终为 0，保证静帧可复现 */
  letterPhaseOffset?: number
}

export interface RenderLayout {
  canvasWidth: number
  canvasHeight: number
  centerX: number
  centerY: number
  letterSpacing: number
  lineHeightRatio: number
  lineHeightPx: number
  fontSize: number
  extra: { x: number; y: number }
  unsupportedFilters: string[]
}

export interface RenderLetterResolution {
  active: boolean
  animate: boolean
  lines: LetterLine[]
  seed: number
  seedKey: string
  seedScope: LetterSeedScope
}

export interface ResolvedRenderSpec {
  spec: RenderSpec
  fontSize: number
  customFontSize: number | null
  fontSizeFromCss: boolean
  fontString: string
  rootStyle: Record<string, string>
  textStyle: Record<string, string>
  resolvedEffects: ResolvedEffects
  generatedCss: string
  customCss: CssAnalysis
  customCssConflicts: string[]
  hasGeometryTransform: boolean
  layout: RenderLayout
  letter: RenderLetterResolution
}

function resolveFontSize(spec: RenderSpec, customFontSize: number | null) {
  if (customFontSize !== null) return customFontSize
  if (spec.font.sizeMode === 'fixed') {
    return clampFontSize(spec.font.fontSize, Math.round(spec.canvas.height * 0.8))
  }
  return spec.canvas.height * 0.8 * clampScale(spec.font.scale)
}

function buildFontString(
  spec: RenderSpec,
  fontSize: number,
  parsed: ReturnType<typeof parseCssDeclarations>
) {
  const parts: string[] = []
  if (parsed.fontStyle) parts.push(parsed.fontStyle)
  else if (spec.font.italic) parts.push('italic')
  if (parsed.fontWeight) parts.push(String(parsed.fontWeight))
  else if (spec.font.bold) parts.push('bold')
  parts.push(`${fontSize}px ${parsed.fontFamily?.trim() || fontFamilyExpr(spec.font.family)}`)
  return parts.join(' ')
}

function computeCustomCssConflicts(
  declarations: Record<string, string>,
  spec: RenderSpec,
  resolved: ResolvedEffects
) {
  const keys = new Set(Object.keys(declarations).map(key => key.toLowerCase()))
  const conflicts: string[] = []
  if (keys.has('font-family')) conflicts.push('font-family')
  if (keys.has('font-size')) conflicts.push('font-size')
  if (keys.has('font-weight')) conflicts.push('font-weight')
  if (keys.has('font-style')) conflicts.push('font-style')
  if (keys.has('letter-spacing')) conflicts.push('letter-spacing')
  if (keys.has('line-height')) conflicts.push('line-height')
  if (keys.has('color')) conflicts.push('color')
  if ((spec.text.underline || spec.text.strikethrough) && keys.has('text-decoration')) {
    conflicts.push('text-decoration')
  }
  if (resolved.textShadow && keys.has('text-shadow')) conflicts.push('text-shadow')
  if (resolved.filter && keys.has('filter')) conflicts.push('filter')
  if (resolved.textStroke && (keys.has('-webkit-text-stroke') || keys.has('text-stroke'))) {
    conflicts.push('-webkit-text-stroke')
  }
  if (resolved.backgroundImage) {
    if (keys.has('background-image')) conflicts.push('background-image')
    if (keys.has('background-size')) conflicts.push('background-size')
    if (keys.has('background-clip') || keys.has('-webkit-background-clip')) {
      conflicts.push('background-clip')
    }
  }
  if (resolved.mixBlendMode && keys.has('mix-blend-mode')) conflicts.push('mix-blend-mode')
  if (resolved.transform && keys.has('transform')) conflicts.push('transform')
  return conflicts
}

export function resolveRenderSpec(
  spec: RenderSpec,
  options: ResolveRenderOptions = {}
): ResolvedRenderSpec {
  const customCss = analyzeCustomCss(spec.customCss)
  const parsed = parseCssDeclarations(customCss.declarations)
  const customFontSize = parsed.fontSize && parsed.fontSize > 0 ? parsed.fontSize : null
  const fontSize = resolveFontSize(spec, customFontSize)
  const fontString = buildFontString(spec, fontSize, parsed)
  const resolvedEffects = resolveEffects(spec.effects)

  const letterSpacing = Number(spec.text.letterSpacing) || 0
  const offset = `translate(${Number(spec.text.x) || 0}px, ${Number(spec.text.y) || 0}px)`
  const custom = { ...customCss.declarations }
  const customTransform = custom.transform?.trim()
  delete custom.transform

  const textStyle: Record<string, string> = {
    'font-family': fontFamilyExpr(spec.font.family),
    'font-size': `${fontSize}px`,
    'line-height': String(spec.text.lineHeight),
    'letter-spacing': `${letterSpacing}px`,
    'margin-right': `${-letterSpacing}px`,
    color: hexToRgba(spec.text.color),
    'text-align': 'center',
    'white-space': 'pre-line'
  }
  if (spec.font.bold) textStyle['font-weight'] = 'bold'
  if (spec.font.italic) textStyle['font-style'] = 'italic'

  const deco: string[] = []
  if (spec.text.underline) deco.push('underline')
  if (spec.text.strikethrough) deco.push('line-through')
  if (deco.length > 0) textStyle['text-decoration'] = deco.join(' ')

  if (resolvedEffects.textStroke) textStyle['-webkit-text-stroke'] = resolvedEffects.textStroke
  if (resolvedEffects.textShadow) textStyle['text-shadow'] = resolvedEffects.textShadow
  if (resolvedEffects.filter) textStyle.filter = resolvedEffects.filter
  if (resolvedEffects.backgroundImage) {
    textStyle['background-image'] = resolvedEffects.backgroundImage
    if (resolvedEffects.backgroundSize) textStyle['background-size'] = resolvedEffects.backgroundSize
    textStyle['-webkit-background-clip'] = 'text'
    textStyle['background-clip'] = 'text'
    // 填充被强制透明后，下划线/删除线默认继承 currentColor 会一起消失，改用填充起始色
    if (deco.length > 0) {
      const start = /#[0-9a-f]{6,8}/i.exec(resolvedEffects.backgroundImage)?.[0]
      if (start) textStyle['text-decoration-color'] = start
    }
  }
  if (resolvedEffects.mixBlendMode) textStyle['mix-blend-mode'] = resolvedEffects.mixBlendMode
  if (resolvedEffects.color) textStyle.color = resolvedEffects.color

  // 自定义 transform 覆盖效果器生成的 transform；transform: none 表示显式关闭
  // X/Y 偏移始终保留，避免调位置时被自定义 CSS 吃掉
  let transformPart = resolvedEffects.transform
  if (customTransform) transformPart = customTransform === 'none' ? '' : customTransform
  textStyle.transform = transformPart ? `${offset} ${transformPart}` : offset

  // 自定义 CSS 最后覆盖，保持“兜底”语义
  Object.assign(textStyle, custom)

  const hasGeometryTransform = resolvedEffects.hasGeometryTransform
    || Boolean(customTransform && customTransform !== 'none')

  const rootStyle: Record<string, string> = {
    width: `${spec.canvas.width}px`,
    height: `${spec.canvas.height}px`,
    // JPEG 不支持透明度：预览按白底合成，和导出的结果保持一致
    'background-color': spec.canvas.format === 'image/jpeg'
      ? blendOnWhite(spec.text.background)
      : hexToRgba(spec.text.background)
  }

  const textBounds = analyzeTextExtraBounds(textStyle)
  const letterBounds = letterEffectExtraBounds(spec.letterEffect, fontSize)
  const extra = {
    x: textBounds.x + letterBounds.x,
    y: textBounds.y + letterBounds.y
  }
  const lineHeightRatio = spec.text.lineHeight > 0 ? spec.text.lineHeight : 1.2
  const layout: RenderLayout = {
    canvasWidth: spec.canvas.width,
    canvasHeight: spec.canvas.height,
    centerX: spec.canvas.width / 2 + (Number(spec.text.x) || 0),
    centerY: spec.canvas.height / 2 + (Number(spec.text.y) || 0),
    letterSpacing,
    lineHeightRatio,
    lineHeightPx: fontSize * lineHeightRatio,
    fontSize,
    extra,
    unsupportedFilters: textBounds.unsupportedFilters
  }

  return {
    spec,
    fontSize,
    customFontSize,
    fontSizeFromCss: customFontSize !== null,
    fontString,
    rootStyle,
    textStyle,
    resolvedEffects,
    generatedCss: resolvedEffectsToCss(resolvedEffects),
    customCss,
    customCssConflicts: computeCustomCssConflicts(customCss.declarations, spec, resolvedEffects),
    hasGeometryTransform,
    layout,
    letter: resolveRenderLetters(spec, options)
  }
}

/**
 * 只重新解析逐字效果：用于预览动画每帧调整相位，避免重复解析 CSS / 效果器。
 * 种子仍完全由 spec.item.seedKey 与 spec.letterEffect 决定，导出使用同一函数且相位偏移为 0。
 */
export function resolveRenderLetters(
  spec: RenderSpec,
  options: ResolveRenderOptions = {}
): RenderLetterResolution {
  const active = isLetterEffectActive(spec.letterEffect)
  const phaseOffset = Number(options.letterPhaseOffset) || 0
  const effectiveLetterEffect = phaseOffset !== 0
    ? { ...spec.letterEffect, phase: (spec.letterEffect.phase + phaseOffset) % 360 }
    : spec.letterEffect
  return {
    active,
    animate: spec.letterEffect.animate,
    lines: active
      ? resolveLetterLines(spec.item.text, effectiveLetterEffect, spec.item.seedKey)
      : [],
    seed: resolveLetterSeed(spec.letterEffect, spec.item.text, spec.item.seedKey),
    seedKey: spec.item.seedKey,
    seedScope: spec.letterEffect.seedScope
  }
}

export interface TextHalfSize {
  halfW: number
  halfH: number
}

/** 文本在画布中的半宽 / 半高：纯文本度量 + 字间距 + 效果外扩 */
export function computeTextHalfSize(layout: RenderLayout, measurement: TextMeasurement): TextHalfSize {
  return {
    halfW: measurement.width / 2 + Math.abs(layout.letterSpacing) / 2 + layout.extra.x,
    halfH: layout.lineHeightPx * measurement.lines / 2 + layout.extra.y
  }
}

export function isTextOverflowing(layout: RenderLayout, measurement: TextMeasurement) {
  const { halfW, halfH } = computeTextHalfSize(layout, measurement)
  return (
    layout.centerX - halfW < 0 || layout.centerX + halfW > layout.canvasWidth ||
    layout.centerY - halfH < 0 || layout.centerY + halfH > layout.canvasHeight
  )
}

/** 把所有文本缩放到刚好放得下时的目标字号；无法计算时返回 null */
export function computeFitFontSize(layout: RenderLayout, max: TextMeasurement): number | null {
  if (max.width <= 0) return null
  const availableHalfWidth = Math.min(layout.centerX, layout.canvasWidth - layout.centerX)
    - layout.extra.x
    - Math.abs(layout.letterSpacing) / 2
  const availableHalfHeight = Math.min(layout.centerY, layout.canvasHeight - layout.centerY)
    - layout.extra.y
  if (availableHalfWidth <= 0 || availableHalfHeight <= 0) return null
  const ratio = Math.min(
    availableHalfWidth / (max.width / 2),
    availableHalfHeight / (layout.fontSize * layout.lineHeightRatio * max.lines / 2)
  )
  if (!Number.isFinite(ratio) || ratio <= 0) return null
  return clampFontSize(Math.floor(layout.fontSize * ratio * 0.98))
}

/** 按最大文本宽度与效果外扩计算合适的画布宽度 */
export function computeAutoFitWidth(layout: RenderLayout, maxWidth: number) {
  return clampDimension(Math.ceil(
    (maxWidth + Math.abs(layout.letterSpacing) + layout.extra.x * 2) * 1.1
  ))
}

export interface AlignmentOffsets {
  horizontal: { left: number; center: number; right: number }
  vertical: { top: number; middle: number; bottom: number }
}

export function computeAlignmentOffsets(
  layout: RenderLayout,
  measurement: TextMeasurement
): AlignmentOffsets {
  const { halfW, halfH } = computeTextHalfSize(layout, measurement)
  const clampOffset = (value: number) => Math.round(clampNumber(value, -MAX_OFFSET, MAX_OFFSET, 0))
  return {
    horizontal: {
      left: clampOffset(halfW - layout.canvasWidth / 2),
      center: 0,
      right: clampOffset(layout.canvasWidth / 2 - halfW)
    },
    vertical: {
      top: clampOffset(halfH - layout.canvasHeight / 2),
      middle: 0,
      bottom: clampOffset(layout.canvasHeight / 2 - halfH)
    }
  }
}
