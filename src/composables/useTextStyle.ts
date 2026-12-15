import { computed, ref, watch, type Ref } from 'vue'
import {
  MAX_EFFECTS,
  createEffect,
  cloneEffect,
  sanitizeEffects,
  type EffectKind,
  type TextEffect
} from '@/lib/effects'
import {
  sanitizeLetterEffect,
  type LetterEffect
} from '@/lib/letterEffects'
import type { ImageOptions } from '@/composables/useImageOptions'
import {
  createRenderSpec,
  resolveRenderSpec,
  type ResolveRenderOptions,
  type ResolvedRenderSpec
} from '@/lib/render'

interface TextStyleParams {
  options: ImageOptions
  loadedFontName: Ref<string>
  isCustomFont?: Ref<boolean>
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
  const { options, loadedFontName, bold, italic, saved } = params
  const isCustomFont = params.isCustomFont ?? ref(false)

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

  /** 用当前编辑器状态构造 RenderSpec 并交给统一 Resolver；预览与导出都走这里 */
  function resolveText(
    text: string,
    index: number,
    seedKey?: string,
    resolveOptions?: ResolveRenderOptions
  ): ResolvedRenderSpec {
    const spec = createRenderSpec({
      text,
      index,
      seedKey,
      options,
      font: {
        family: loadedFontName.value,
        isCustom: isCustomFont.value,
        bold: bold.value,
        italic: italic.value
      },
      effects: effects.value,
      letterEffect: letterEffect.value,
      customCss: customFontStyle.value,
      underline: underline.value,
      strikethrough: strikethrough.value
    })
    return resolveRenderSpec(spec, resolveOptions)
  }

  // 样式、字号与外扩边界与文本内容无关，用空文本解析一次即可供设置面板与预览共用
  const baseResolved = computed(() => resolveText('', 0))

  const fontSize = computed(() => baseResolved.value.fontSize)
  const customFontSize = computed(() => baseResolved.value.customFontSize)
  const fontSizeFromCss = computed(() => baseResolved.value.fontSizeFromCss)
  const previewRootStyle = computed(() => baseResolved.value.rootStyle)
  const previewTextStyle = computed(() => baseResolved.value.textStyle)
  const hasCustomTransform = computed(() => baseResolved.value.hasGeometryTransform)
  const customCssConflicts = computed(() => baseResolved.value.customCssConflicts)
  const effectConflicts = computed(() => baseResolved.value.resolvedEffects.conflicts)
  const generatedCss = computed(() => baseResolved.value.generatedCss)
  const customCssErrors = computed(() => baseResolved.value.customCss.errors)
  const customCssWarnings = computed(() => baseResolved.value.customCss.warnings)

  function getTextExtraBounds() {
    return baseResolved.value.layout.extra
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
    previewRootStyle,
    previewTextStyle,
    getTextExtraBounds,
    resolveText,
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
