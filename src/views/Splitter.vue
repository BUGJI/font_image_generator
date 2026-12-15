<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import TextPanel from '@/components/splitter/TextPanel.vue'
import InspectorPanel from '@/components/splitter/InspectorPanel.vue'
import PanelTabs from '@/components/splitter/PanelTabs.vue'
import PreviewStage from '@/components/splitter/PreviewStage.vue'
import LetterText from '@/components/splitter/LetterText.vue'
import { useI18n } from '@/i18n'
import { showToast } from '@/composables/useToast'
import {
  exportWorkspaceBackup,
  loadWorkspaceDetailed,
  useWorkspacePersistence
} from '@/composables/useWorkspace'
import { createWorkspaceRenderState } from '@/lib/render'
import { fontReferenceLabel } from '@/lib/fontReference'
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
import {
  MAX_INSPECTOR_WIDTH,
  MIN_INSPECTOR_WIDTH,
  useInspectorLayout
} from '@/composables/useInspectorLayout'
import { usePanelTabs } from '@/composables/usePanelTabs'
import { useEditorShortcuts } from '@/composables/useEditorShortcuts'

const { t } = useI18n()

const { workspace: saved, issue: workspaceIssue } = loadWorkspaceDetailed()
const initial = createWorkspaceRenderState(saved)
let refreshPreview = () => {}

const image = useImageOptions(initial.options, () => refreshPreview())
const fonts = useFontLibrary({
  onChange: () => refreshPreview(),
  initialFont: initial.font
})
const style = useTextStyle({
  options: image.options,
  loadedFontName: fonts.loadedFontName,
  isCustomFont: fonts.isCustomFont,
  bold: fonts.bold,
  italic: fonts.italic,
  initial: initial.text,
  onChange: () => refreshPreview()
})
const tags = useSplitterTags({
  initialTags: initial.tags,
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
  resolveText: style.resolveText,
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
  resolveText: style.resolveText,
  buildFilename,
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
  strikethrough: style.strikethrough.value,
  font: fonts.fontReference.value ? { ...fonts.fontReference.value } : null
}))

watch(
  [
    tags.items,
    image.options,
    style.customFontStyle,
    style.effects,
    style.letterEffect,
    style.underline,
    style.strikethrough,
    fonts.fontReference
  ],
  persistence.schedule,
  { deep: true }
)

watch(fonts.missingFontRef, missing => {
  if (!missing) return
  showToast(t('splitter.missingFont', { name: fontReferenceLabel(missing) }), {
    tone: 'error',
    duration: 12000
  })
})

// 首次加载时把 v1 数据写入 v2，避免一直停留在旧 key
persistence.schedule()

const { saving, exportText, resolvedExport } = exporter
const { letterEffect } = style

const isCompact = useMediaQuery('(max-width: 1279px)')
const sideLeft = ref<HTMLElement | null>(null)

const {
  inspectorWidth,
  startInspectorResize,
  onInspectorResize,
  endInspectorResize,
  resetInspectorWidth,
  onInspectorResizeKey
} = useInspectorLayout()

const { sideTab, inspectorTab, sideTabs, switchSideTab, setInspectorTab } = usePanelTabs(() => {
  // 切换面板时回到顶部，避免沿用上一个面板的滚动位置
  nextTick(() => sideLeft.value?.scrollTo({ top: 0 }))
})

useEditorShortcuts(tags)

onMounted(() => {
  fonts.loadFonts()
  if (workspaceIssue) {
    showToast(t('status.workspaceLoadFailed', { error: workspaceIssue.error }), {
      tone: 'error',
      duration: 15000,
      action: {
        label: t('status.exportRawWorkspace'),
        handler: () => {
          void exportWorkspaceBackup({ raw: true }).then(result => {
            if (result.ok) showToast(t('status.workspaceExportDone', { path: result.path ?? '' }), { tone: 'success' })
            else if (!result.canceled) showToast(t('status.workspaceExportFailed'), { tone: 'error' })
          })
        }
      }
    })
  }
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
      <div ref="exportRoot" class="export-root" :style="resolvedExport.rootStyle">
        <div class="export-text" :style="resolvedExport.textStyle">
          <LetterText
            :text="exportText"
            :effect="letterEffect"
            :seed-key="resolvedExport.letter.seedKey"
            :resolution="resolvedExport.letter"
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
  grid-template-columns: 300px minmax(0, 1fr) 8px var(--inspector-width, 340px);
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
  transition: width 0.15s ease, background-color 0.15s ease;
}

/* 静止时是一条分隔线，hover / 聚焦时显示中间的拖拽把手 */
.inspector-resizer::before {
  content: '';
  position: absolute;
  top: 50%;
  left: 50%;
  z-index: 1;
  width: 4px;
  height: 26px;
  border-radius: 2px;
  background: var(--border-strong);
  opacity: 0;
  transform: translate(-50%, -50%);
  transition: opacity 0.15s ease, background-color 0.15s ease;
}

.inspector-resizer:hover::after,
.inspector-resizer:focus-visible::after {
  width: 3px;
  background: var(--accent);
}

.inspector-resizer:hover::before,
.inspector-resizer:focus-visible::before {
  opacity: 1;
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
    grid-template-rows: minmax(280px, 46vh) minmax(0, 1fr);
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