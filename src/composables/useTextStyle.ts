import { computed, ref, type Ref } from 'vue'
import { blendOnWhite, fontFamilyExpr, hexToRgba, parseCustomCss, parseRawCssDeclarations } from '@/lib/css'
import { clampScale, type ImageOptions } from '@/composables/useImageOptions'
import { useI18n } from '@/i18n'

interface TextStyleParams {
  options: ImageOptions
  getCanvasWidth: () => number
  getCanvasHeight: () => number
  loadedFontName: Ref<string>
  bold: Ref<boolean>
  italic: Ref<boolean>
  saved?: {
    customCss?: unknown
    underline?: unknown
    strikethrough?: unknown
  } | null
  onChange?: () => void
}

interface CssPreset {
  labelKey: string
  css: string
  commentKey?: string
}

const CSS_PRESETS: Record<string, CssPreset> = {
  'font-stroke': {
    labelKey: 'preset.stroke',
    css: '-webkit-text-stroke: 30px #fff;',
    commentKey: 'preset.stroke.comment'
  },
  anaglyph: {
    labelKey: 'preset.anaglyph',
    css: 'filter: drop-shadow(3px 0 #ff0000) drop-shadow(-3px 0 #00ffff);'
  },
  '3d': {
    labelKey: 'preset.3d',
    css: 'transform: perspective(300px) rotateX(50deg) rotateY(15deg) skewX(-15deg);'
  },
  blur: {
    labelKey: 'preset.blur',
    css: 'filter: blur(4px);'
  },
  glow: {
    labelKey: 'preset.glow',
    css: 'text-shadow: 0 0 20px #0af;'
  }
}

const presetList = Object.entries(CSS_PRESETS).map(([key, preset]) => ({
  key,
  labelKey: preset.labelKey
}))

export function useTextStyle(params: TextStyleParams) {
  const { options, getCanvasWidth, getCanvasHeight, loadedFontName, bold, italic, saved } = params
  const { t } = useI18n()

  const customFontStyle = ref(
    saved && typeof saved.customCss === 'string' ? saved.customCss : ''
  )
  const underline = ref(saved?.underline === true)
  const strikethrough = ref(saved?.strikethrough === true)

  const parsedCustomCss = computed(() => parseCustomCss(customFontStyle.value))

  // transform（如 3D 预设）会改变实际占位，单靠文本度量判断越界会产生误报
  const hasCustomTransform = computed(() => {
    const transform = parseRawCssDeclarations(customFontStyle.value).transform?.trim()
    return Boolean(transform && transform !== 'none')
  })

  const fontSize = computed(() => {
    const parsed = parsedCustomCss.value
    if (parsed.fontSize && parsed.fontSize > 0) return parsed.fontSize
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

  const previewTextStyle = computed(() => {
    const ls = Number(options.letterSpacing) || 0
    const size = fontSize.value
    const offset = `translate(${Number(options.x) || 0}px, ${Number(options.y) || 0}px)`
    const customDecls = { ...parseRawCssDeclarations(customFontStyle.value) }
    const customTransform = customDecls.transform?.trim()
    delete customDecls.transform
    const style: Record<string, string> = {
      'font-family': fontFamilyExpr(loadedFontName.value),
      'font-size': `${size}px`,
      'line-height': String(options.lineHeight),
      'letter-spacing': `${ls}px`,
      'margin-right': `${-ls}px`,
      color: hexToRgba(options.textColor),
      'text-align': 'center',
      'white-space': 'pre-line',
      // 自定义 transform（如 3D 预设）不能覆盖 X/Y 偏移，两者组合使用
      transform: customTransform && customTransform !== 'none' ? `${offset} ${customTransform}` : offset
    }
    if (bold.value) style['font-weight'] = 'bold'
    if (italic.value) style['font-style'] = 'italic'
    const deco: string[] = []
    if (underline.value) deco.push('underline')
    if (strikethrough.value) deco.push('line-through')
    if (deco.length > 0) style['text-decoration'] = deco.join(' ')

    Object.assign(style, customDecls)
    return style
  })

  function getTextExtraBounds() {
    const parsed = parsedCustomCss.value
    let x = 0
    let y = 0
    if (parsed.stroke) {
      x += parsed.stroke.width
      y += parsed.stroke.width
    }
    if (parsed.textShadow) {
      x += Math.abs(parsed.textShadow.offsetX) + parsed.textShadow.blur
      y += Math.abs(parsed.textShadow.offsetY) + parsed.textShadow.blur
    }
    return { x, y }
  }

  function toggleDecoration(kind: 'underline' | 'strikethrough') {
    if (kind === 'underline') underline.value = !underline.value
    else strikethrough.value = !strikethrough.value
    params.onChange?.()
  }

  function applyCssPreset(key: string) {
    const preset = CSS_PRESETS[key]
    if (!preset) return
    const current = customFontStyle.value.trim()
    const comment = preset.commentKey ? ` /* ${t(preset.commentKey)} */` : ''
    const snippet = `${preset.css}${comment}`
    // 上一段声明可能没有以分号结尾，先补齐再追加，避免两段样式粘在一起
    customFontStyle.value = current ? `${current.replace(/;?\s*$/, ';')}\n${snippet}` : snippet
    params.onChange?.()
  }

  return {
    customFontStyle,
    underline,
    strikethrough,
    fontSize,
    hasCustomTransform,
    buildFontString,
    previewRootStyle,
    previewTextStyle,
    getTextExtraBounds,
    toggleDecoration,
    presetList,
    applyCssPreset
  }
}

export type TextStyleApi = ReturnType<typeof useTextStyle>
