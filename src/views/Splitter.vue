<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import TextPanel from '@/components/splitter/TextPanel.vue'
import InspectorPanel from '@/components/splitter/InspectorPanel.vue'
import PreviewStage from '@/components/splitter/PreviewStage.vue'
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
  underline: style.underline.value,
  strikethrough: style.strikethrough.value
}))

watch(
  [tags.items, image.options, style.customFontStyle, style.underline, style.strikethrough],
  persistence.schedule,
  { deep: true }
)

// 首次加载时把 v1 数据写入 v2，避免一直停留在旧 key
persistence.schedule()

const { saving, exportText } = exporter
const { previewRootStyle, previewTextStyle } = style

const isCompact = useMediaQuery('(max-width: 1279px)')
const sideTab = ref<'text' | 'inspector'>('text')
const sideLeft = ref<HTMLElement | null>(null)

function switchSideTab(tab: 'text' | 'inspector') {
  sideTab.value = tab
  // 切换文本/选项时回到顶部，避免沿用上一个面板的滚动位置
  nextTick(() => sideLeft.value?.scrollTo({ top: 0 }))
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
})
</script>
<template>
  <section class="workbench" :class="{ 'is-exporting': saving }" :aria-busy="saving">
    <div ref="sideLeft" class="side-left">
      <div v-if="isCompact" class="side-tabs" role="tablist">
        <button
          class="side-tab"
          role="tab"
          :aria-selected="sideTab === 'text'"
          :class="{ active: sideTab === 'text' }"
          @click="switchSideTab('text')"
        >
          {{ t('splitter.tabText') }}
        </button>
        <button
          class="side-tab"
          role="tab"
          :aria-selected="sideTab === 'inspector'"
          :class="{ active: sideTab === 'inspector' }"
          @click="switchSideTab('inspector')"
        >
          {{ t('splitter.tabOptions') }}
        </button>
      </div>

      <TextPanel v-show="!isCompact || sideTab === 'text'" />
      <InspectorPanel v-show="!isCompact || sideTab === 'inspector'" />
    </div>

    <PreviewStage />

    <!-- 隐藏导出节点 -->
    <div class="export-holder">
      <div ref="exportRoot" class="export-root" :style="previewRootStyle">
        <div class="export-text" :style="previewTextStyle">{{ exportText }}</div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.workbench {
  height: 100%;
  min-height: 0;
  display: grid;
  grid-template-columns: 300px minmax(0, 1fr) 340px;
  grid-template-areas: 'text stage inspector';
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
  padding: 16px;
  overflow-y: auto;
  background: var(--surface);
  border-left: 1px solid var(--border);
}

.pane-stage {
  grid-area: stage;
  position: relative;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: var(--bg);
}

.side-tabs {
  position: sticky;
  top: 0;
  z-index: 5;
  display: flex;
  gap: 4px;
  padding: 8px 12px;
  border-bottom: 1px solid var(--border);
  background: var(--surface);
}

.side-tab {
  flex: 1;
  padding: 5px 8px;
  border: 1px solid transparent;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--text-secondary);
  font-size: 0.8rem;
  cursor: pointer;
}

.side-tab:hover {
  background: var(--surface-2);
  color: var(--text);
}

.side-tab.active {
  background: var(--accent);
  color: var(--accent-contrast);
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
  }

  .side-left > .pane {
    flex: none;
  }

  .pane-text,
  .pane-inspector {
    overflow: visible;
    border: none;
  }

  .pane-stage {
    grid-area: stage;
  }

  /* 窄布局下让检查器 tab 固定在「文本 / 选项」下面，而不是被吸到滚动区外 */
  .side-left :deep(.inspector-tabs) {
    top: 48px;
    margin-top: 0;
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