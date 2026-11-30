<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import TextPanel from '@/components/splitter/TextPanel.vue'
import InspectorPanel from '@/components/splitter/InspectorPanel.vue'
import PanelTabs from '@/components/splitter/PanelTabs.vue'
import PreviewStage from '@/components/splitter/PreviewStage.vue'
import LetterText from '@/components/splitter/LetterText.vue'
import {
  INSPECTOR_TABS,
  INSPECTOR_TAB_STORAGE_KEY,
  type InspectorTab
} from '@/components/splitter/inspectorTabs'
import { useI18n } from '@/i18n'
import { showToast } from '@/composables/useToast'
import { loadWorkspace, useWorkspacePersistence } from '@/composables/useWorkspace'
import { useFilename } from '@/composables/useFilename'
import { useSettings } from '@/composables/useSettings'
import { useImageOptions } from '@/composables/useImageOptions'
import { useTextStyle } from '@/composables/useTextStyle'
import { useFontLibrary } from '@/composables/useFontLibrary'
import { useSplitterTags } from '@/composables/useSplitterTags'
import { usePreviewStage } from '@/composables/usePreviewStage'
import { useExporter } from '@/composables/useExporter'
import { provideSplitterContext } from '@/composables/splitterContext'
import { useMediaQuery } from '@/composables/useMediaQuery'

const { t } = useI18n()

const saved = loadWorkspace()
let refreshPreview = () => {}

const image = useImageOptions(saved?.options, () => refreshPreview())
const fonts = useFontLibrary({ onChange: () => refreshPreview() })
const style = useTextStyle({
  options: image.options,
  getCanvasWidth: image.getCanvasWidth,
  getCanvasHeight: image.getCanvasHeight,
  loadedFontName: fonts.loadedFontName,
  bold: fonts.bold,
  italic: fonts.italic,
  saved,
  onChange: () => refreshPreview()
})
const tags = useSplitterTags({
  initialTags: saved?.tags,
  notify: showToast,
  onChange: () => refreshPreview()
})

const { buildFilename } = useFilename(() => image.options.format)
const previewBox = ref<HTMLElement | null>(null)
const preview = usePreviewStage({
  tags: tags.tagTexts,
  currentIndex: tags.currentCharIndex,
  options: image.options,
  getCanvasWidth: image.getCanvasWidth,
  getCanvasHeight: image.getCanvasHeight,
  fontSize: style.fontSize,
  buildFontString: style.buildFontString,
  getTextExtraBounds: style.getTextExtraBounds,
  hasCustomTransform: style.hasCustomTransform,
  buildFilename,
  previewBox
})
refreshPreview = preview.updatePreview

// 文件名设置变化后立即刷新预览里的文件名
const { filenameFormat, filenameTextMax, filenameNumberPad } = useSettings()
watch([filenameFormat, filenameTextMax, filenameNumberPad], () => preview.updatePreview())

const exportRoot = ref<HTMLElement | null>(null)
const exporter = useExporter({
  tags: tags.tagTexts,
  saveIndices: tags.saveIndices,
  getActiveIndex: () => tags.currentCharIndex.value,
  getCanvasWidth: image.getCanvasWidth,
  getCanvasHeight: image.getCanvasHeight,
  format: () => image.options.format,
  buildFilename,
  isCustomFont: fonts.isCustomFont,
  resolveFontEmbedCss: fonts.resolveFontEmbedCss,
  notify: showToast,
  exportRoot
})

const exportCount = computed(() => tags.saveIndices().length)

provideSplitterContext({
  image,
  fonts,
  style,
  tags,
  preview,
  exporter,
  exportCount
})

const persistence = useWorkspacePersistence(() => ({
  tags: tags.tagTexts.value,
  options: { ...image.options },
  customCss: style.customFontStyle.value,
  effects: style.effects.value,
  letterEffect: style.letterEffect.value,
  underline: style.underline.value,
  strikethrough: style.strikethrough.value
}))

watch(
  [
    tags.items,
    image.options,
    style.customFontStyle,
    style.effects,
    style.letterEffect,
    style.underline,
    style.strikethrough
  ],
  persistence.schedule,
  { deep: true }
)

// 首次加载时把 v1 数据写入 v2，避免一直停留在旧 key
persistence.schedule()

const { saving, exportText, exportSeedKey } = exporter
const { previewRootStyle, previewTextStyle, letterEffect } = style

const isCompact = useMediaQuery('(max-width: 1279px)')
const sideLeft = ref<HTMLElement | null>(null)

const MIN_INSPECTOR_WIDTH = 300
const MAX_INSPECTOR_WIDTH = 520
const DEFAULT_INSPECTOR_WIDTH = 340
const INSPECTOR_WIDTH_KEY = 'fontgen.inspectorWidth.v1'

function clampInspectorWidth(value: number) {
  return Math.min(MAX_INSPECTOR_WIDTH, Math.max(MIN_INSPECTOR_WIDTH, Math.round(value)))
}

function loadInspectorWidth() {
  try {
    const raw = localStorage.getItem(INSPECTOR_WIDTH_KEY)
    if (raw !== null) {
      const saved = Number(raw)
      if (Number.isFinite(saved)) return clampInspectorWidth(saved)
    }
  } catch {
    /* 忽略存储不可用 */
  }
  return DEFAULT_INSPECTOR_WIDTH
}

const inspectorWidth = ref(loadInspectorWidth())
let resizingInspector = false
let resizeStartX = 0
let resizeStartWidth = 0

function saveInspectorWidth() {
  try {
    localStorage.setItem(INSPECTOR_WIDTH_KEY, String(inspectorWidth.value))
  } catch {
    /* 忽略存储配额或隐私模式错误 */
  }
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

function loadInspectorTab(): InspectorTab {
  try {
    const saved = localStorage.getItem(INSPECTOR_TAB_STORAGE_KEY)
    if (saved === 'font' || saved === 'appearance' || saved === 'canvas') return saved
  } catch {
    /* 忽略存储不可用 */
  }
  return 'font'
}

const SIDE_TAB_STORAGE_KEY = 'fontgen.sideTab.v1'

function loadSideTab(): string {
  try {
    const saved = localStorage.getItem(SIDE_TAB_STORAGE_KEY)
    if (saved === 'text' || saved === 'font' || saved === 'appearance' || saved === 'canvas') {
      return saved
    }
  } catch {
    /* 忽略存储不可用 */
  }
  return 'text'
}

const sideTab = ref<string>(loadSideTab())
const inspectorTab = ref<InspectorTab>(
  sideTab.value === 'font' || sideTab.value === 'appearance' || sideTab.value === 'canvas'
    ? sideTab.value
    : loadInspectorTab()
)

watch(inspectorTab, value => {
  // 宽屏切换检查器标签时，同步窄屏的「文本/字体/外观/画布」状态
  sideTab.value = value
  try {
    localStorage.setItem(INSPECTOR_TAB_STORAGE_KEY, value)
  } catch {
    /* 忽略存储配额或隐私模式错误 */
  }
})

watch(sideTab, value => {
  try {
    localStorage.setItem(SIDE_TAB_STORAGE_KEY, value)
  } catch {
    /* 忽略存储配额或隐私模式错误 */
  }
})

const sideTabs = computed(() => [
  { key: 'text', label: t('splitter.tabText') },
  ...INSPECTOR_TABS.map(tab => ({ key: tab.key, label: t(tab.labelKey) }))
])

function switchSideTab(value: string) {
  sideTab.value = value
  if (value === 'font' || value === 'appearance' || value === 'canvas') {
    inspectorTab.value = value
  }
  // 切换面板时回到顶部，避免沿用上一个面板的滚动位置
  nextTick(() => sideLeft.value?.scrollTo({ top: 0 }))
}

function setInspectorTab(value: InspectorTab) {
  inspectorTab.value = value
}

function onDocumentKeydown(e: KeyboardEvent) {
  if (e.isComposing) return
  const target = e.target
  if (target instanceof HTMLElement) {
    // 只有真正的文本输入目标才让出快捷键；按钮/链接获得焦点时 Ctrl+Z、Delete 仍然有效
    const tag = target.tagName
    if (tag === 'TEXTAREA' || tag === 'INPUT' || tag === 'SELECT' || target.isContentEditable) return
    // 弹窗 / 菜单（设置、确认、字体选择、导出菜单）打开时不触发标签快捷键
    if (target.closest('[role="dialog"], [role="alertdialog"], [role="menu"]')) return
    if (document.querySelector('.settings-overlay, .confirm-overlay')) return
  }
  const modifier = e.ctrlKey || e.metaKey
  if (modifier && e.key.toLowerCase() === 'z') {
    e.preventDefault()
    if (e.shiftKey) tags.redo()
    else tags.undo()
  } else if (modifier && e.key.toLowerCase() === 'y') {
    e.preventDefault()
    tags.redo()
  } else if (e.key === 'Delete') {
    tags.deleteSelectedTags()
  } else if (e.key === 'F2') {
    if (tags.selectedIndices.size === 1) {
      const idx = tags.selectedIndices.values().next().value
      if (idx !== undefined) tags.startEdit(idx)
    }
  }
}

onMounted(() => {
  fonts.loadFonts()
  document.addEventListener('keydown', onDocumentKeydown)
})

onUnmounted(() => {
  document.removeEventListener('keydown', onDocumentKeydown)
  document.body.style.cursor = ''
  document.body.style.userSelect = ''
})
</script>
<template>
  <section
    class="workbench"
    :class="{ 'is-exporting': saving }"
    :style="{ '--inspector-width': `${inspectorWidth}px` }"
    :aria-busy="saving"
  >
    <div ref="sideLeft" class="side-left">
      <div v-if="isCompact" class="side-tabs">
        <PanelTabs
          :model-value="sideTab"
          :items="sideTabs"
          :aria-label="t('splitter.tabOptions')"
          @update:model-value="switchSideTab"
        />
      </div>

      <TextPanel v-show="!isCompact || sideTab === 'text'" />
      <InspectorPanel
        v-show="!isCompact || sideTab !== 'text'"
        :active-tab="inspectorTab"
        :embedded="isCompact"
        @update:active-tab="setInspectorTab"
      />
    </div>

    <PreviewStage />

    <div
      v-if="!isCompact"
      class="inspector-resizer"
      role="separator"
      aria-orientation="vertical"
      :aria-label="t('splitter.resizeInspector')"
      :title="t('splitter.resizeInspector')"
      :aria-valuenow="inspectorWidth"
      :aria-valuemin="MIN_INSPECTOR_WIDTH"
      :aria-valuemax="MAX_INSPECTOR_WIDTH"
      tabindex="0"
      @pointerdown="startInspectorResize"
      @pointermove="onInspectorResize"
      @pointerup="endInspectorResize"
      @pointercancel="endInspectorResize"
      @lostpointercapture="endInspectorResize"
      @dblclick="resetInspectorWidth"
      @keydown="onInspectorResizeKey"
    ></div>

    <!-- 隐藏导出节点 -->
    <div class="export-holder">
      <div ref="exportRoot" class="export-root" :style="previewRootStyle">
        <div class="export-text" :style="previewTextStyle">
          <LetterText
            :text="exportText"
            :effect="letterEffect"
            :seed-key="exportSeedKey"
          />
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.workbench {
  height: 100%;
  min-height: 0;
  display: grid;
  grid-template-columns: 300px minmax(0, 1fr) 6px var(--inspector-width, 340px);
  grid-template-areas: 'text stage resizer inspector';
  overflow: hidden;
  background: var(--bg);
}

.side-left {
  display: contents;
}

.pane {
  min-width: 0;
  min-height: 0;
}

.pane-text {
  grid-area: text;
  display: flex;
  flex-direction: column;
  padding: 16px;
  overflow-y: auto;
  background: var(--surface);
  border-right: 1px solid var(--border);
}

.pane-inspector {
  grid-area: inspector;
}

.inspector-resizer {
  grid-area: resizer;
  position: relative;
  z-index: 2;
  cursor: col-resize;
  touch-action: none;
  background: var(--bg);
}

.inspector-resizer::after {
  content: '';
  position: absolute;
  top: 0;
  bottom: 0;
  left: 50%;
  width: 1px;
  background: var(--border);
  transform: translateX(-50%);
}

.inspector-resizer:hover::after,
.inspector-resizer:focus-visible::after {
  width: 3px;
  background: var(--accent);
}

.inspector-resizer:focus-visible {
  outline: none;
}

.pane-stage {
  grid-area: stage;
  position: relative;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: var(--bg);
}

/* 窄布局下只有一层面板标签；宽布局由 InspectorPanel 自己渲染标签 */
.side-tabs {
  position: sticky;
  top: 0;
  z-index: 5;
  flex: none;
  padding: 8px 12px;
  border-bottom: 1px solid var(--border);
  background: var(--surface);
}

/* 导出期间冻结渲染相关控件：字体切换会移除 @font-face，样式改动会影响后续图片 */
.workbench.is-exporting .pane-inspector :deep(:is(button, input, select, textarea)) {
  pointer-events: none;
  opacity: 0.55;
}

@media (max-width: 1279px) {
  .workbench {
    grid-template-columns: 320px minmax(0, 1fr);
    grid-template-areas: 'left stage';
  }

  .side-left {
    grid-area: left;
    display: flex;
    flex-direction: column;
    min-height: 0;
    overflow-y: auto;
    border-right: 1px solid var(--border);
    background: var(--surface);
  }

  .side-left > .pane {
    flex: none;
  }

  .pane-text {
    overflow: visible;
    border: none;
  }

  .pane-stage {
    grid-area: stage;
  }
}

@media (max-width: 899px) {
  .workbench {
    grid-template-columns: 1fr;
    grid-template-rows: minmax(300px, 52vh) minmax(0, 1fr);
    grid-template-areas:
      'stage'
      'left';
  }

  .side-left {
    border-right: none;
    border-top: 1px solid var(--border);
  }
}

.export-holder {
  position: fixed;
  left: -99999px;
  top: 0;
  width: 0;
  height: 0;
  overflow: hidden;
}

.export-root {
  position: absolute;
  left: 0;
  top: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
}

.export-text {
  white-space: pre-line;
  text-align: center;
}
</style>