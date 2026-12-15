import { computed, ref, watch, type Ref } from 'vue'
import {
  analyzeCustomCss,
  blendOnWhite,
  computeTextExtraBounds,
  fontFamilyExpr,
  hexToRgba,
  parseCustomCss
} from '@/lib/css'
import {
  MAX_EFFECTS,
  createEffect,
  cloneEffect,
  resolveEffects,
  resolvedEffectsToCss,
  sanitizeEffects,
  type EffectKind,
  type TextEffect
} from '@/lib/effects'
import {
  letterEffectExtraBounds,
  sanitizeLetterEffect,
  type LetterEffect
} from '@/lib/letterEffects'
import { clampFontSize, clampScale, type ImageOptions } from '@/composables/useImageOptions'

interface TextStyleParams {
  options: ImageOptions
  getCanvasWidth: () => number
  getCanvasHeight: () => number
  loadedFontName: Ref<string>
  bold: Ref<boolean>
  italic: Ref<boolean>
  saved?: {
    customCss?: unknown
    effects?: unknown
    letterEffect?: unknown
    underline?: unknown
    strikethrough?: unknown
  } | null
  onChange?: () => void
}

export function useTextStyle(params: TextStyleParams) {
  const { options, getCanvasWidth, getCanvasHeight, loadedFontName, bold, italic, saved } = params

  const customFontStyle = ref(
    saved && typeof saved.customCss === 'string' ? saved.customCss : ''
  )
  const effects = ref<TextEffect[]>(sanitizeEffects(saved?.effects))
  const letterEffect = ref<LetterEffect>(sanitizeLetterEffect(saved?.letterEffect))
  const underline = ref(saved?.underline === true)
  const strikethrough = ref(saved?.strikethrough === true)

  // 效果参数是嵌套对象，统一在这里触发越界检查，UI 只负责改值
  watch(effects, () => params.onChange?.(), { deep: true })
  watch(letterEffect, () => params.onChange?.(), { deep: true })

  const parsedCustomCss = computed(() => parseCustomCss(customFontStyle.value))
  const customCssAnalysis = computed(() => analyzeCustomCss(customFontStyle.value))
  const customDecls = computed(() => customCssAnalysis.value.declarations)
  const customCssErrors = computed(() => customCssAnalysis.value.errors)
  const customCssWarnings = computed(() => customCssAnalysis.value.warnings)
  const resolvedEffects = computed(() => resolveEffects(effects.value))

  const customFontSize = computed(() => {
    const size = parsedCustomCss.value.fontSize
    return size && size > 0 ? size : null
  })

  const fontSizeFromCss = computed(() => customFontSize.value !== null)

  const fontSize = computed(() => {
    if (customFontSize.value !== null) return customFontSize.value
    if (options.fontSizeMode === 'fixed') {
      return clampFontSize(options.fontSize, Math.round(getCanvasHeight() * 0.8))
    }
    return getCanvasHeight() * 0.8 * clampScale(options.scale)
  })

  function buildFontString(size: number) {
    const parsed = parsedCustomCss.value
    const parts: string[] = []
    if (parsed.fontStyle) parts.push(parsed.fontStyle)
    else if (italic.value) parts.push('italic')
    if (parsed.fontWeight) parts.push(String(parsed.fontWeight))
    else if (bold.value) parts.push('bold')
    parts.push(`${size}px ${parsed.fontFamily?.trim() || fontFamilyExpr(loadedFontName.value)}`)
    return parts.join(' ')
  }

  const previewRootStyle = computed(() => ({
    width: `${getCanvasWidth()}px`,
    height: `${getCanvasHeight()}px`,
    // JPEG 不支持透明度：预览按白底合成，和导出的结果保持一致
    'background-color': options.format === 'image/jpeg'
      ? blendOnWhite(options.bgColor)
      : hexToRgba(options.bgColor)
  }))

  // 效果器与自定义 CSS 的合并结果，同时供越界计算和“生成的 CSS”复用
  const previewTextStyle = computed(() => {
    const ls = Number(options.letterSpacing) || 0
    const size = fontSize.value
    const offset = `translate(${Number(options.x) || 0}px, ${Number(options.y) || 0}px)`
    const resolved = resolvedEffects.value
    const custom = { ...customDecls.value }
    const customTransform = custom.transform?.trim()
    delete custom.transform

    const style: Record<string, string> = {
      'font-family': fontFamilyExpr(loadedFontName.value),
      'font-size': `${size}px`,
      'line-height': String(options.lineHeight),
      'letter-spacing': `${ls}px`,
      'margin-right': `${-ls}px`,
      color: hexToRgba(options.textColor),
      'text-align': 'center',
      'white-space': 'pre-line'
    }
    if (bold.value) style['font-weight'] = 'bold'
    if (italic.value) style['font-style'] = 'italic'
    const deco: string[] = []
    if (underline.value) deco.push('underline')
    if (strikethrough.value) deco.push('line-through')
    if (deco.length > 0) style['text-decoration'] = deco.join(' ')

    if (resolved.textStroke) style['-webkit-text-stroke'] = resolved.textStroke
    if (resolved.textShadow) style['text-shadow'] = resolved.textShadow
    if (resolved.filter) style.filter = resolved.filter
    if (resolved.backgroundImage) {
      style['background-image'] = resolved.backgroundImage
      if (resolved.backgroundSize) style['background-size'] = resolved.backgroundSize
      style['-webkit-background-clip'] = 'text'
      style['background-clip'] = 'text'
      // 填充被强制透明后，下划线/删除线默认继承 currentColor 会一起消失，改用填充起始色
      if (deco.length > 0) {
        const start = /#[0-9a-f]{6,8}/i.exec(resolved.backgroundImage)?.[0]
        if (start) style['text-decoration-color'] = start
      }
    }
    if (resolved.mixBlendMode) style['mix-blend-mode'] = resolved.mixBlendMode
    if (resolved.color) style.color = resolved.color

    // 自定义 transform 覆盖效果器生成的 transform；transform: none 表示显式关闭
    // X/Y 偏移始终保留，避免调位置时被自定义 CSS 吃掉
    let transformPart = resolved.transform
    if (customTransform) transformPart = customTransform === 'none' ? '' : customTransform
    style.transform = transformPart ? `${offset} ${transformPart}` : offset

    // 自定义 CSS 最后覆盖，保持“兜底”语义
    Object.assign(style, custom)
    return style
  })

  const hasCustomTransform = computed(() => {
    const transform = customDecls.value.transform?.trim()
    return resolvedEffects.value.hasGeometryTransform
      || Boolean(transform && transform !== 'none')
  })

  // 只解析自定义 CSS 里能识别的属性，用于提示“哪个控件被自定义 CSS 覆盖”
  const customCssConflicts = computed(() => {
    const keys = new Set(Object.keys(customDecls.value).map(key => key.toLowerCase()))
    const resolved = resolvedEffects.value
    const conflicts: string[] = []
    if (keys.has('font-family')) conflicts.push('font-family')
    if (keys.has('font-size')) conflicts.push('font-size')
    if (keys.has('font-weight')) conflicts.push('font-weight')
    if (keys.has('font-style')) conflicts.push('font-style')
    if (keys.has('letter-spacing')) conflicts.push('letter-spacing')
    if (keys.has('line-height')) conflicts.push('line-height')
    if (keys.has('color')) conflicts.push('color')
    if ((underline.value || strikethrough.value) && keys.has('text-decoration')) {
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
  })

  // 单值通道（如文字描边）重复添加时，只有最后一个生效
  const effectConflicts = computed(() => resolvedEffects.value.conflicts)

  // 只读的“生成 CSS”，方便老用户把效果器结果拷进自定义 CSS
  const generatedCss = computed(() => resolvedEffectsToCss(resolvedEffects.value))

  function getTextExtraBounds() {
    const base = computeTextExtraBounds(previewTextStyle.value)
    const letter = letterEffectExtraBounds(letterEffect.value, fontSize.value)
    return { x: base.x + letter.x, y: base.y + letter.y }
  }

  function toggleDecoration(kind: 'underline' | 'strikethrough') {
    if (kind === 'underline') underline.value = !underline.value
    else strikethrough.value = !strikethrough.value
    params.onChange?.()
  }

  function addEffect(kind: EffectKind) {
    if (effects.value.length >= MAX_EFFECTS) return null
    const effect = createEffect(kind)
    // 列表自上而下叠加，新效果放在最上层，添加后立即可见
    effects.value.unshift(effect)
    return effect
  }

  function removeEffect(id: string) {
    effects.value = effects.value.filter(effect => effect.id !== id)
  }

  function moveEffect(from: number, to: number) {
    const list = effects.value
    if (from === to || from < 0 || to < 0 || from >= list.length || to >= list.length) return
    const [item] = list.splice(from, 1)
    list.splice(to, 0, item)
  }

  function toggleEffect(id: string) {
    const effect = effects.value.find(item => item.id === id)
    if (effect) effect.enabled = !effect.enabled
  }

  function duplicateEffect(id: string) {
    if (effects.value.length >= MAX_EFFECTS) return null
    const index = effects.value.findIndex(item => item.id === id)
    if (index === -1) return null
    const clone = cloneEffect(effects.value[index])
    effects.value.splice(index + 1, 0, clone)
    return clone
  }

  return {
    customFontStyle,
    effects,
    letterEffect,
    underline,
    strikethrough,
    fontSize,
    customFontSize,
    fontSizeFromCss,
    hasCustomTransform,
    buildFontString,
    previewRootStyle,
    previewTextStyle,
    getTextExtraBounds,
    toggleDecoration,
    addEffect,
    removeEffect,
    moveEffect,
    toggleEffect,
    duplicateEffect,
    generatedCss,
    customCssConflicts,
    customCssErrors,
    customCssWarnings,
    effectConflicts
  }
}

export type TextStyleApi = ReturnType<typeof useTextStyle>
