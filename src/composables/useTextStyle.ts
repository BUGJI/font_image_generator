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
  type RenderFormat,
  type ResolveRenderOptions,
  type ResolvedRenderSpec,
  type WorkspaceTextRenderState
} from '@/lib/render'

export interface ResolveTextOptions extends ResolveRenderOptions {
  /** 目标输出格式覆盖（例如复制到剪贴板时强制 PNG）；不传则使用当前工作区格式 */
  format?: RenderFormat
}

interface TextStyleParams {
  options: ImageOptions
  loadedFontName: Ref<string>
  isCustomFont?: Ref<boolean>
  bold: Ref<boolean>
  italic: Ref<boolean>
  /** 已完成规范化的文本样式初始状态；不传时使用空状态 */
  initial?: WorkspaceTextRenderState | null
  onChange?: () => void
}

export function useTextStyle(params: TextStyleParams) {
  const { options, loadedFontName, bold, italic, initial } = params
  const isCustomFont = params.isCustomFont ?? ref(false)

  const customFontStyle = ref(initial?.customCss ?? '')
  const effects = ref<TextEffect[]>(
    initial
      ? initial.effects.map(effect => ({ ...effect, params: { ...effect.params } }))
      : sanitizeEffects(undefined)
  )
  const letterEffect = ref<LetterEffect>(
    initial
      ? { ...initial.letterEffect, palette: [...initial.letterEffect.palette] }
      : sanitizeLetterEffect(undefined)
  )
  const underline = ref(initial?.underline === true)
  const strikethrough = ref(initial?.strikethrough === true)

  // 效果参数是嵌套对象，统一在这里触发越界检查，UI 只负责改值
  watch(effects, () => params.onChange?.(), { deep: true })
  watch(letterEffect, () => params.onChange?.(), { deep: true })

  /** 用当前编辑器状态构造 RenderSpec 并交给统一 Resolver；预览与导出都走这里 */
  function resolveText(
    text: string,
    index: number,
    seedKey?: string,
    resolveOptions?: ResolveTextOptions
  ): ResolvedRenderSpec {
    const { format, ...rendererOptions } = resolveOptions ?? {}
    const spec = createRenderSpec({
      text,
      index,
      seedKey,
      options: format ? { ...options, format } : options,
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
    return resolveRenderSpec(spec, rendererOptions)
  }

  // 样式、字号与外扩边界与文本内容无关，用空文本解析一次即可供设置面板与预览共用
  const baseResolved = computed(() => resolveText('', 0))

  const fontSize = computed(() => baseResolved.value.fontSize)
  const customFontSize = computed(() => baseResolved.value.customFontSize)
  const fontSizeFromCss = computed(() => baseResolved.value.fontSizeFromCss)
  const customCssConflicts = computed(() => baseResolved.value.customCssConflicts)
  const effectConflicts = computed(() => baseResolved.value.resolvedEffects.conflicts)
  const generatedCss = computed(() => baseResolved.value.generatedCss)
  const customCssErrors = computed(() => baseResolved.value.customCss.errors)
  const customCssWarnings = computed(() => baseResolved.value.customCss.warnings)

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
