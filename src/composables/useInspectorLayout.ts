import { onUnmounted, ref } from 'vue'
import { readStorage, writeStorage } from '@/lib/storage'

export const MIN_INSPECTOR_WIDTH = 300
export const MAX_INSPECTOR_WIDTH = 520
export const DEFAULT_INSPECTOR_WIDTH = 340
const INSPECTOR_WIDTH_KEY = 'fontgen.inspectorWidth.v1'

function clampInspectorWidth(value: number) {
  return Math.min(MAX_INSPECTOR_WIDTH, Math.max(MIN_INSPECTOR_WIDTH, Math.round(value)))
}

function loadInspectorWidth() {
  const raw = readStorage(INSPECTOR_WIDTH_KEY)
  if (raw !== null) {
    const saved = Number(raw)
    if (Number.isFinite(saved)) return clampInspectorWidth(saved)
  }
  return DEFAULT_INSPECTOR_WIDTH
}

/** 右侧检查器宽度：持久化、拖拽和键盘调整集中在这里 */
export function useInspectorLayout() {
  const inspectorWidth = ref(loadInspectorWidth())
  let resizingInspector = false
  let resizeStartX = 0
  let resizeStartWidth = 0

  function saveInspectorWidth() {
    writeStorage(INSPECTOR_WIDTH_KEY, String(inspectorWidth.value))
  }

  function startInspectorResize(e: PointerEvent) {
    if (e.button !== 0 || !e.isPrimary) return
    resizingInspector = true
    resizeStartX = e.clientX
    resizeStartWidth = inspectorWidth.value
    try {
      ;(e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId)
    } catch {
      /* 合成事件或指针已释放时忽略 */
    }
    document.body.style.cursor = 'col-resize'
    document.body.style.userSelect = 'none'
  }

  function onInspectorResize(e: PointerEvent) {
    if (!resizingInspector) return
    const next = resizeStartWidth - (e.clientX - resizeStartX)
    inspectorWidth.value = clampInspectorWidth(next)
  }

  function endInspectorResize(e: PointerEvent) {
    if (!resizingInspector) return
    resizingInspector = false
    const target = e.currentTarget as HTMLElement | null
    if (target?.hasPointerCapture?.(e.pointerId)) {
      target.releasePointerCapture(e.pointerId)
    }
    document.body.style.cursor = ''
    document.body.style.userSelect = ''
    saveInspectorWidth()
  }

  function resetInspectorWidth() {
    inspectorWidth.value = DEFAULT_INSPECTOR_WIDTH
    saveInspectorWidth()
  }

  function onInspectorResizeKey(e: KeyboardEvent) {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
    e.preventDefault()
    const step = e.shiftKey ? 40 : 10
    inspectorWidth.value = clampInspectorWidth(
      inspectorWidth.value + (e.key === 'ArrowLeft' ? step : -step)
    )
    saveInspectorWidth()
  }

  onUnmounted(() => {
    document.body.style.cursor = ''
    document.body.style.userSelect = ''
  })

  return {
    inspectorWidth,
    startInspectorResize,
    onInspectorResize,
    endInspectorResize,
    resetInspectorWidth,
    onInspectorResizeKey
  }
}
