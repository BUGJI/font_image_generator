import {
  computed,
  nextTick,
  onMounted,
  onUnmounted,
  ref,
  watch,
  type ComputedRef,
  type Ref
} from 'vue'
import { useI18n } from '@/i18n'
import { useSettings } from '@/composables/useSettings'
import { maxMeasurement, measureTag, measureTags } from '@/lib/textMetrics'
import {
  MAX_OFFSET,
  clampDimension,
  clampFontSize,
  clampNumber,
  clampScale,
  type ImageOptions
} from '@/composables/useImageOptions'

type ZoomMode = 'fit' | 'actual' | 'custom'

// 手动拖动 / 缩放 / 切换预览后，给用户留出观察时间，避免 1~2 秒后马上被轮播切走
const AUTO_PAUSE_MS = 8000

interface PreviewStageParams {
  tags: Ref<string[]> | ComputedRef<string[]>
  currentIndex: Ref<number>
  options: ImageOptions
  getCanvasWidth: () => number
  getCanvasHeight: () => number
  fontSize: Ref<number>
  buildFontString: (size: number) => string
  getTextExtraBounds: () => { x: number; y: number }
  hasCustomTransform?: ComputedRef<boolean>
  buildFilename: (tag: string, index: number) => string
  previewBox: Ref<HTMLElement | null>
}

export function usePreviewStage(params: PreviewStageParams) {
  const { t } = useI18n()
  const { previewInterval, previewAutoplay } = useSettings()

  const { previewBox } = params
  const previewText = ref('')
  const previewSeedKey = ref('')
  const previewFilename = ref('-')
  const warningVisible = ref(false)
  const warningText = ref('')
  const overflowIndices = ref<number[]>([])
  const playing = ref(previewAutoplay.value)

  let autoPauseUntil = 0
  let advancingByTimer = false
  let previewTimer: ReturnType<typeof setInterval> | null = null
  let previewFrame = 0
  let overflowPending = false
  let overflowTimer: ReturnType<typeof setTimeout> | null = null
  let measureCanvas: HTMLCanvasElement | null = null
  let boxObserver: ResizeObserver | null = null

  const zoomMode = ref<ZoomMode>('fit')
  const customZoom = ref(1)
  const fitScale = ref(1)
  const previewScale = computed(() => {
    if (zoomMode.value === 'fit') return fitScale.value
    if (zoomMode.value === 'actual') return 1
    return customZoom.value
  })

  function setFont(ctx: CanvasRenderingContext2D, fontSize: number) {
    ctx.font = params.buildFontString(fontSize)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
  }

  function renderPreview() {
    const count = params.tags.value.length
    const index = count > 0 ? params.currentIndex.value % count : 0
    const tag = count > 0 ? params.tags.value[index] : ''
    previewText.value = tag
    // 和导出共用同一拼接规则，逐字随机在预览与成图之间保持一致
    previewSeedKey.value = count > 0 ? `${index}:${tag}` : tag
    previewFilename.value = tag ? params.buildFilename(tag, index) : '-'
  }

  function schedulePreviewFrame() {
    if (previewFrame) return
    previewFrame = requestAnimationFrame(() => {
      previewFrame = 0
      renderPreview()
      // 如果这一帧内还要求过完整刷新，把防抖的越界检查补上，避免被合并丢掉
      if (overflowPending) {
        overflowPending = false
        scheduleOverflowCheck()
      }
    })
  }

  function updatePreview() {
    overflowPending = true
    schedulePreviewFrame()
  }

  // 只刷新预览文字/文件名，不做全量度量（用于每秒轮播）
  function updatePreviewText() {
    schedulePreviewFrame()
  }

  function scheduleOverflowCheck() {
    if (overflowTimer) clearTimeout(overflowTimer)
    overflowTimer = setTimeout(runOverflowCheck, 150)
  }

  function runOverflowCheck() {
    overflowTimer = null
    const tags = params.tags.value
    if (tags.length === 0) {
      overflowIndices.value = []
      warningVisible.value = false
      return
    }
    // 自定义 transform（3D 旋转等）会改变实际占位，按纯文本度量判断会误报
    if (params.hasCustomTransform?.value) {
      overflowIndices.value = []
      warningVisible.value = false
      return
    }
    if (!measureCanvas) measureCanvas = document.createElement('canvas')
    const ctx = measureCanvas.getContext('2d')
    if (!ctx) return

    const canvasWidth = params.getCanvasWidth()
    const canvasHeight = params.getCanvasHeight()
    const letterSpacing = Number(params.options.letterSpacing) || 0
    const fontSize = params.fontSize.value
    const lineHeight = fontSize * (Number(params.options.lineHeight) > 0 ? Number(params.options.lineHeight) : 1.2)
    const extra = params.getTextExtraBounds()
    setFont(ctx, fontSize)
    const centerX = canvasWidth / 2 + (Number(params.options.x) || 0)
    const centerY = canvasHeight / 2 + (Number(params.options.y) || 0)
    const truncated: number[] = []
    const measurements = measureTags(ctx, tags, letterSpacing)

    measurements.forEach((measurement, index) => {
      const totalTextHeight = lineHeight * measurement.lines
      const halfW = measurement.width / 2 + Math.abs(letterSpacing) / 2 + extra.x
      const halfH = totalTextHeight / 2 + extra.y
      if (
        centerX - halfW < 0 || centerX + halfW > canvasWidth ||
        centerY - halfH < 0 || centerY + halfH > canvasHeight
      ) {
        truncated.push(index)
      }
    })

    overflowIndices.value = truncated
    if (truncated.length > 0) {
      warningVisible.value = true
      warningText.value = t('status.warningTruncated', { count: truncated.length })
    } else {
      warningVisible.value = false
    }
  }

  function onWarningClick() {
    if (overflowIndices.value.length === 0) return
    let nextIndex = overflowIndices.value.find(i => i > params.currentIndex.value)
    if (nextIndex === undefined) nextIndex = overflowIndices.value[0]
    params.currentIndex.value = nextIndex
    updatePreviewText()
  }

  /** 把所有文本按当前画布、偏移和效果外扩一起缩放到刚好放得下 */
  function fitTextScale() {
    const tags = params.tags.value
    if (tags.length === 0) return
    if (!measureCanvas) measureCanvas = document.createElement('canvas')
    const ctx = measureCanvas.getContext('2d')
    if (!ctx) return

    const canvasWidth = params.getCanvasWidth()
    const canvasHeight = params.getCanvasHeight()
    const letterSpacing = Number(params.options.letterSpacing) || 0
    const fontSize = params.fontSize.value
    const lineHeightRatio = Number(params.options.lineHeight) > 0
      ? Number(params.options.lineHeight)
      : 1.2
    setFont(ctx, fontSize)

    const { width: maxWidth, lines: maxLines } = maxMeasurement(
      measureTags(ctx, tags, letterSpacing)
    )
    if (maxWidth <= 0) return

    const extra = params.getTextExtraBounds()
    const centerX = canvasWidth / 2 + (Number(params.options.x) || 0)
    const centerY = canvasHeight / 2 + (Number(params.options.y) || 0)
    // 效果外扩和字间距不随字号线性缩放，先从可用空间里扣掉，再算文本本身能放多大
    const availableHalfWidth = Math.min(centerX, canvasWidth - centerX)
      - extra.x
      - Math.abs(letterSpacing) / 2
    const availableHalfHeight = Math.min(centerY, canvasHeight - centerY) - extra.y
    if (availableHalfWidth <= 0 || availableHalfHeight <= 0) return

    const ratio = Math.min(
      availableHalfWidth / (maxWidth / 2),
      availableHalfHeight / (fontSize * lineHeightRatio * maxLines / 2)
    )
    if (!Number.isFinite(ratio) || ratio <= 0) return

    const target = clampFontSize(Math.floor(fontSize * ratio * 0.98))
    if (params.options.fontSizeMode === 'fixed') {
      params.options.fontSize = target
    } else {
      params.options.scale = clampScale(
        Math.round((target / Math.max(1, canvasHeight * 0.8)) * 1000) / 1000,
        0.05
      )
    }
    updatePreview()
  }

  function pauseAutoplayTemporarily(duration = AUTO_PAUSE_MS) {
    autoPauseUntil = Date.now() + duration
  }

  function stopPreviewCycle() {
    if (previewTimer) clearInterval(previewTimer)
    previewTimer = null
  }

  function startPreviewCycle() {
    stopPreviewCycle()
    if (!playing.value) return
    const intervalMs = Math.min(10000, Math.max(500, previewInterval.value * 1000))
    previewTimer = setInterval(() => {
      // 窗口隐藏时不要空转；只有 0/1 个文本时轮播也没有意义
      if (document.hidden) return
      if (Date.now() < autoPauseUntil) return
      const count = params.tags.value.length
      if (count < 2) return
      advancingByTimer = true
      params.currentIndex.value = (params.currentIndex.value % count + 1) % count
      updatePreviewText()
      void nextTick(() => {
        advancingByTimer = false
      })
    }, intervalMs)
  }

  function toggleCycle() {
    playing.value = !playing.value
    previewAutoplay.value = playing.value
    if (playing.value) {
      autoPauseUntil = 0
      startPreviewCycle()
    } else {
      stopPreviewCycle()
    }
  }

  // 手动切换预览；选中标签只影响导出范围，不再限制预览轮播
  function stepPreview(delta: number) {
    const count = params.tags.value.length
    if (count < 2) return
    params.currentIndex.value = ((params.currentIndex.value % count) + delta + count) % count
    pauseAutoplayTemporarily()
    updatePreviewText()
  }

  // 点击标签等外部入口切换预览时，也暂停一会儿自动轮播
  watch(params.currentIndex, () => {
    if (!advancingByTimer) pauseAutoplayTemporarily()
  })

  watch(previewInterval, () => {
    if (playing.value) startPreviewCycle()
  })

  watch(previewAutoplay, value => {
    if (value === playing.value) return
    playing.value = value
    if (value) {
      autoPauseUntil = 0
      startPreviewCycle()
    } else {
      stopPreviewCycle()
    }
  })

  function updatePreviewScale() {
    const box = previewBox.value
    if (!box) return
    // 舞台左右各 24px 内边距，缩放要扣掉，避免画布被内边距裁掉
    const availableW = box.clientWidth - 48
    const availableH = box.clientHeight - 48
    if (availableW <= 0 || availableH <= 0) return
    const s = Math.min(
      availableW / params.getCanvasWidth(),
      availableH / params.getCanvasHeight(),
      4
    )
    fitScale.value = Math.max(0.01, s)
  }

  function setZoom(value: number) {
    // 限制缩放后的画布边长，避免 8192 画布放大后生成超大 DOM
    const maxZoom = Math.min(8, 16384 / Math.max(params.getCanvasWidth(), params.getCanvasHeight()))
    customZoom.value = Math.min(maxZoom, Math.max(0.05, value))
    zoomMode.value = 'custom'
  }

  function zoomIn() {
    pauseAutoplayTemporarily()
    setZoom(previewScale.value * 1.25)
  }

  function zoomOut() {
    pauseAutoplayTemporarily()
    setZoom(previewScale.value / 1.25)
  }

  function zoomFit() {
    pauseAutoplayTemporarily()
    zoomMode.value = 'fit'
  }

  function zoomActual() {
    pauseAutoplayTemporarily()
    zoomMode.value = 'actual'
  }

  function onStageWheel(e: WheelEvent) {
    pauseAutoplayTemporarily()
    setZoom(previewScale.value * (e.deltaY < 0 ? 1.1 : 1 / 1.1))
  }

  function autoFitWidth() {
    if (params.tags.value.length === 0) return
    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const letterSpacing = Number(params.options.letterSpacing) || 0
    const fontSize = params.fontSize.value
    const extra = params.getTextExtraBounds()
    setFont(ctx, fontSize)
    const maxW = maxMeasurement(measureTags(ctx, params.tags.value, letterSpacing)).width
    if (maxW > 0) {
      params.options.width = clampDimension(Math.ceil((maxW + Math.abs(letterSpacing) + extra.x * 2) * 1.1))
      updatePreview()
    }
  }

  function currentTextMetrics() {
    const tags = params.tags.value
    if (tags.length === 0) return null
    const tag = tags[params.currentIndex.value % tags.length] ?? ''
    if (!tag) return null
    if (!measureCanvas) measureCanvas = document.createElement('canvas')
    const ctx = measureCanvas.getContext('2d')
    if (!ctx) return null

    const canvasWidth = params.getCanvasWidth()
    const canvasHeight = params.getCanvasHeight()
    const letterSpacing = Number(params.options.letterSpacing) || 0
    const fontSize = params.fontSize.value
    const lineHeight = fontSize * (Number(params.options.lineHeight) > 0
      ? Number(params.options.lineHeight)
      : 1.2)
    const extra = params.getTextExtraBounds()
    setFont(ctx, fontSize)
    const measurement = measureTag(ctx, tag, letterSpacing)
    const halfW = measurement.width / 2 + Math.abs(letterSpacing) / 2 + extra.x
    const halfH = lineHeight * measurement.lines / 2 + extra.y
    return { canvasWidth, canvasHeight, halfW, halfH }
  }

  function clampOffset(value: number) {
    return Math.round(clampNumber(value, -MAX_OFFSET, MAX_OFFSET, 0))
  }

  // 只在文本/字体/画布变化时测量九宫格偏移；拖动 X/Y 时只做数值比较
  const alignmentOffsets = computed(() => {
    const metrics = currentTextMetrics()
    if (!metrics) return null
    const { canvasWidth, canvasHeight, halfW, halfH } = metrics
    return {
      horizontal: {
        left: clampOffset(halfW - canvasWidth / 2),
        center: 0,
        right: clampOffset(canvasWidth / 2 - halfW)
      },
      vertical: {
        top: clampOffset(halfH - canvasHeight / 2),
        middle: 0,
        bottom: clampOffset(canvasHeight / 2 - halfH)
      }
    }
  })

  const ALIGN_TOLERANCE = 1

  const currentAlignment = computed<{
    horizontal: 'left' | 'center' | 'right'
    vertical: 'top' | 'middle' | 'bottom'
  } | null>(() => {
    const offsets = alignmentOffsets.value
    if (!offsets) return null
    const x = Math.round(Number(params.options.x) || 0)
    const y = Math.round(Number(params.options.y) || 0)
    const horizontal = (['center', 'left', 'right'] as const)
      .find(key => Math.abs(x - offsets.horizontal[key]) <= ALIGN_TOLERANCE)
    const vertical = (['middle', 'top', 'bottom'] as const)
      .find(key => Math.abs(y - offsets.vertical[key]) <= ALIGN_TOLERANCE)
    return horizontal && vertical ? { horizontal, vertical } : null
  })

  function alignText(
    horizontal: 'left' | 'center' | 'right',
    vertical: 'top' | 'middle' | 'bottom'
  ) {
    const offsets = alignmentOffsets.value
    if (!offsets) return
    params.options.x = offsets.horizontal[horizontal]
    params.options.y = offsets.vertical[vertical]
    updatePreview()
  }

  const previewScaleStyle = computed(() => ({
    transform: `scale(${previewScale.value})`,
    transformOrigin: 'top left'
  }))

  const frameStyle = computed(() => ({
    width: `${params.getCanvasWidth() * previewScale.value}px`,
    height: `${params.getCanvasHeight() * previewScale.value}px`
  }))

  watch(() => [params.options.width, params.options.height], () => {
    updatePreviewScale()
    if (zoomMode.value === 'custom') setZoom(customZoom.value)
  })

  onMounted(() => {
    updatePreview()
    updatePreviewScale()
    startPreviewCycle()
    nextTick(() => {
      if (!previewBox.value) return
      boxObserver = new ResizeObserver(() => updatePreviewScale())
      boxObserver.observe(previewBox.value)
      updatePreviewScale()
    })
  })

  onUnmounted(() => {
    stopPreviewCycle()
    if (previewFrame) cancelAnimationFrame(previewFrame)
    if (overflowTimer) clearTimeout(overflowTimer)
    boxObserver?.disconnect()
  })

  return {
    previewBox,
    previewText,
    previewSeedKey,
    previewFilename,
    previewScale,
    previewInterval,
    zoomMode,
    warningVisible,
    warningText,
    overflowIndices,
    playing,
    previewScaleStyle,
    frameStyle,
    updatePreview,
    onWarningClick,
    fitTextScale,
    pauseAutoplayTemporarily,
    zoomIn,
    zoomOut,
    zoomFit,
    zoomActual,
    currentAlignment,
    onStageWheel,
    toggleCycle,
    stepPreview,
    autoFitWidth,
    alignText
  }
}

export type PreviewStageApi = ReturnType<typeof usePreviewStage>
