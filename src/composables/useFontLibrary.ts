import { computed, onUnmounted, ref, watch } from 'vue'
import { getFontEmbedCSS } from 'html-to-image'
import { useSettings } from '@/composables/useSettings'
import { useI18n } from '@/i18n'
import { FALLBACK_FONT, quoteFamily } from '@/lib/css'
import { FONT_BYTE_LIMIT, type FontReadFailure } from '../../electron/shared/ipc'

const FONT_LOAD_TIMEOUT = 20000

interface FontLibraryParams {
  onChange?: () => void
}

export function useFontLibrary(params: FontLibraryParams = {}) {
  const { preferAppLangForFontNames } = useSettings()
  const { t, locale: appLocale } = useI18n()

  const loadedFontName = ref(FALLBACK_FONT)
  const isCustomFont = ref(false)
  const bold = ref(false)
  const italic = ref(false)

  let activeFontStyle: HTMLStyleElement | null = null
  let activeFontUrl = ''
  let loadedFontPath = ''
  let fontRequestSeq = 0
  // html-to-image 默认每次导出都会重新内联全部 @font-face；自定义字体体积大，算一次缓存复用
  let fontEmbedCss: string | null = null

  const fonts = ref<SystemFontInfo[]>([])
  const fontFilter = ref('')
  const selectedFontPath = ref('')
  const fontLoading = ref(false)
  const fontStatus = ref('')

  const fontItems = computed(() => {
    const kw = fontFilter.value.trim().toLowerCase()
    const nameCounts = new Map<string, number>()
    for (const font of fonts.value) nameCounts.set(font.name, (nameCounts.get(font.name) ?? 0) + 1)
    return fonts.value
      .filter(font => {
        if (!kw) return true
        const display = (font.name || '').toLowerCase()
        const family = (font.familyName || '').toLowerCase()
        const style = (font.styleName || '').toLowerCase()
        return display.includes(kw) || family.includes(kw) || style.includes(kw)
      })
      .map(font => {
        // 同族多个文件（Regular/Bold/Light...）时用字重名区分，避免下拉列表里全是同名项
        const duplicate = (nameCounts.get(font.name) ?? 0) > 1
        return {
          ...font,
          label: duplicate && font.styleName ? `${font.name} (${font.styleName})` : font.name
        }
      })
  })

  async function loadFonts() {
    fontLoading.value = true
    try {
      const preferredLocale = preferAppLangForFontNames.value ? appLocale.value : undefined
      fonts.value = (await window.electronAPI?.listSystemFonts(preferredLocale)) ?? []
      fontStatus.value = ''
    } catch (err) {
      console.error(err)
      fontStatus.value = t('status.fontListFailed')
    } finally {
      fontLoading.value = false
    }
  }

  watch([preferAppLangForFontNames, appLocale], () => {
    loadFonts()
  })

  function formatByteLimit(bytes: number) {
    return `${Math.round(bytes / (1024 * 1024))} MB`
  }

  function fontReadMessage(failure: FontReadFailure) {
    switch (failure.code) {
      case 'too-large':
        return t('status.fontTooLarge', { limit: formatByteLimit(failure.limitBytes ?? FONT_BYTE_LIMIT) })
      case 'permission':
        return t('status.fontNoPermission')
      case 'not-found':
        return t('status.fontNotFound')
      case 'changed':
        return t('status.fontChanged')
      default:
        return t('status.fontReadFailed')
    }
  }

  function getFontExt(path: string) {
    const slash = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'))
    const dot = path.lastIndexOf('.')
    return dot > slash ? path.slice(dot).toLowerCase() : ''
  }

  function removeActiveFontStyle() {
    if (activeFontStyle) {
      activeFontStyle.remove()
      activeFontStyle = null
    }
    if (activeFontUrl) {
      URL.revokeObjectURL(activeFontUrl)
      activeFontUrl = ''
    }
    fontEmbedCss = null
  }

  function createFontUrl(data: Uint8Array, mime: string) {
    // 直接交给 Blob 快照，避免再 slice 出一份大副本
    return URL.createObjectURL(new Blob([data as unknown as BlobPart], { type: mime }))
  }

  // 用宽度/字形度量判断 family 是否真的生效（document.fonts.check 对不存在的字体也会返回 true）
  function fontFamilyRenders(family: string) {
    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d')
    if (!ctx) return false
    const probe = 'FontGen 0123456789 中文测试 한글 가나다'
    const measure = (spec: string) => {
      ctx.font = `100px ${spec}`
      const m = ctx.measureText(probe)
      return `${m.width.toFixed(3)}|${m.actualBoundingBoxAscent}|${m.actualBoundingBoxDescent}`
    }
    return measure(quoteFamily(family)) !== measure('"__fontgen_missing_family__"')
  }

  async function waitForFontFace(family: string) {
    let timer: ReturnType<typeof setTimeout> | undefined
    try {
      await Promise.race([
        document.fonts.load(`32px ${quoteFamily(family)}`),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error('font load timeout')), FONT_LOAD_TIMEOUT)
        })
      ])
    } finally {
      if (timer) clearTimeout(timer)
    }

    const spec = `32px ${quoteFamily(family)}`
    for (let i = 0; i < 100; i++) {
      const matched = Array.from(document.fonts).filter(
        face => face.family.replace(/["']/g, '') === family
      )
      if (matched.some(face => face.status === 'error')) throw new Error('font face failed to load')
      if (matched.some(face => face.status === 'loaded') && document.fonts.check(spec)) return
      // 兼容不会把 CSS @font-face 暴露到 document.fonts 的实现
      if (matched.length === 0 && fontFamilyRenders(family)) return
      await new Promise(resolve => setTimeout(resolve, 50))
    }
    throw new Error('font not applied')
  }

  async function onFontSelect() {
    const path = selectedFontPath.value
    const previousPath = loadedFontPath
    const seq = ++fontRequestSeq

    // 恢复系统默认字体
    if (!path) {
      removeActiveFontStyle()
      loadedFontName.value = FALLBACK_FONT
      isCustomFont.value = false
      loadedFontPath = ''
      fontStatus.value = ''
      params.onChange?.()
      return
    }

    const f = fonts.value.find(x => x.path === path)
    if (!f) {
      selectedFontPath.value = previousPath
      return
    }
    if (path === loadedFontPath) {
      params.onChange?.()
      return
    }

    fontStatus.value = t('status.fontLoading')
    try {
      const ext = getFontExt(path)
      if (ext === '.ttc' || ext === '.otc') {
        const families = [...new Set([f.familyName, f.name].filter(Boolean))]
        const family = families.find(candidate => fontFamilyRenders(candidate))
        if (seq !== fontRequestSeq) return
        if (!family) throw new Error('font collection is not registered in system')
        removeActiveFontStyle()
        loadedFontName.value = family
        isCustomFont.value = false
        loadedFontPath = path
      } else {
        const result = await window.electronAPI?.readSystemFont(path)
        if (seq !== fontRequestSeq) return
        if (!result) throw new Error('font read failed')
        if (!result.ok) {
          fontStatus.value = fontReadMessage(result)
          if (selectedFontPath.value === path) selectedFontPath.value = previousPath
          params.onChange?.()
          return
        }
        const data = result.data
        if (data.byteLength === 0) throw new Error('font read failed')

        const family = `fontgen_${Date.now()}_${seq}`
        const mime = ext === '.otf' ? 'font/otf' : 'font/ttf'
        const formatHint = ext === '.otf' ? 'opentype' : 'truetype'
        // 用 blob URL 代替 base64，避免几十 MB 字符串带来的内存与解析开销
        const fontUrl = createFontUrl(data, mime)
        const styleEl = document.createElement('style')
        styleEl.textContent = `@font-face { font-family: ${quoteFamily(family)}; src: url(${fontUrl}) format("${formatHint}"); }`
        document.head.appendChild(styleEl)
        try {
          await waitForFontFace(family)
        } catch (err) {
          styleEl.remove()
          URL.revokeObjectURL(fontUrl)
          throw err
        }
        if (seq !== fontRequestSeq) {
          styleEl.remove()
          URL.revokeObjectURL(fontUrl)
          return
        }
        removeActiveFontStyle()
        activeFontStyle = styleEl
        activeFontUrl = fontUrl
        loadedFontName.value = family
        isCustomFont.value = true
        loadedFontPath = path
        bold.value = false
        italic.value = false
      }
      fontStatus.value = t('status.fontLoaded', { name: f.name })
      params.onChange?.()
    } catch (err) {
      if (seq !== fontRequestSeq) return
      console.error(err)
      fontStatus.value = t('status.fontLoadFailed')
      if (selectedFontPath.value === path) selectedFontPath.value = previousPath
      params.onChange?.()
    }
  }

  function toggleFontStyle(style: 'bold' | 'italic') {
    if (isCustomFont.value) return
    if (style === 'bold') bold.value = !bold.value
    else italic.value = !italic.value
    params.onChange?.()
  }

  // 自定义字体需要内联进 SVG（html-to-image 每次重新计算非常昂贵）；系统字体由 OS 提供，直接跳过
  async function resolveFontEmbedCss(root: HTMLElement) {
    if (!isCustomFont.value) return undefined
    if (fontEmbedCss === null) {
      try {
        fontEmbedCss = await getFontEmbedCSS(root)
      } catch (err) {
        console.error(err)
        return undefined
      }
    }
    return fontEmbedCss
  }

  onUnmounted(() => {
    fontRequestSeq++
    removeActiveFontStyle()
  })

  return {
    fonts,
    fontFilter,
    selectedFontPath,
    fontLoading,
    fontStatus,
    fontItems,
    loadedFontName,
    isCustomFont,
    bold,
    italic,
    loadFonts,
    onFontSelect,
    toggleFontStyle,
    resolveFontEmbedCss
  }
}

export type FontLibraryApi = ReturnType<typeof useFontLibrary>
