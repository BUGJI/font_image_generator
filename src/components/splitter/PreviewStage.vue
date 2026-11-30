<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue'
import ExportBar from '@/components/ExportBar.vue'
import LetterText from './LetterText.vue'
import { useSplitterContext } from '@/composables/splitterContext'
import { showToast } from '@/composables/useToast'
import { MAX_OFFSET, clampNumber } from '@/composables/useImageOptions'
import { isLetterEffectActive } from '@/lib/letterEffects'
import { useI18n } from '@/i18n'

const { t } = useI18n()
const { image, style, tags, preview, exporter, exportCount } = useSplitterContext()

const { options, getCanvasWidth, getCanvasHeight } = image
const { previewRootStyle, previewTextStyle, letterEffect } = style
const { items, selectedIndices, currentCharIndex, exportScope } = tags

const {
  previewBox,
  previewText,
  previewSeedKey,
  previewFilename,
  previewScale,
  previewInterval,
  zoomMode,
  warningVisible,
  warningText,
  previewScaleStyle,
  frameStyle,
  onWarningClick,
  zoomIn,
  zoomOut,
  zoomFit,
  zoomActual,
  playing,
  toggleCycle,
  stepPreview,
  onStageWheel,
  updatePreview
} = preview

const {
  saving,
  cancelRequested,
  canCancel,
  exportProgressView,
  saveToFolder,
  saveToZip,
  copyCurrentImage,
  requestCancelExport
} = exporter

// 相位动画只影响预览；导出始终使用 letterEffect 里的静态相位
const phaseOffset = ref(0)
let phaseFrame = 0
let phaseLast = 0

const animatingLetters = computed(() => (
  items.value.length > 0
  && isLetterEffectActive(letterEffect.value)
  && letterEffect.value.animate
  && (letterEffect.value.motion === 'wave' || letterEffect.value.colorMode === 'rainbow')
))

const displayLetterEffect = computed(() => {
  if (phaseOffset.value === 0) return letterEffect.value
  return {
    ...letterEffect.value,
    phase: (letterEffect.value.phase + phaseOffset.value) % 360
  }
})

function phaseTick(now: number) {
  phaseFrame = 0
  if (!animatingLetters.value) {
    phaseOffset.value = 0
    return
  }
  if (!phaseLast) phaseLast = now
  const delta = Math.min(100, now - phaseLast)
  phaseLast = now
  // 60°/s，约 6 秒走完一个完整周期
  phaseOffset.value = (phaseOffset.value + delta * 0.06) % 360
  phaseFrame = requestAnimationFrame(phaseTick)
}

watch(animatingLetters, animate => {
  if (animate) {
    phaseLast = 0
    if (!phaseFrame) phaseFrame = requestAnimationFrame(phaseTick)
  } else {
    if (phaseFrame) cancelAnimationFrame(phaseFrame)
    phaseFrame = 0
    phaseOffset.value = 0
  }
}, { immediate: true })

onUnmounted(() => {
  if (phaseFrame) cancelAnimationFrame(phaseFrame)
})

function setPreviewBox(el: unknown) {
  previewBox.value = el instanceof HTMLElement ? el : null
}

const positionLabel = computed(() => {
  const total = items.value.length
  if (total === 0) return ''
  return `${(currentCharIndex.value % total) + 1} / ${total}`
})

function setExportScope(scope: 'all' | 'selected') {
  exportScope.value = scope
}

const dragging = ref(false)
let dragPointerId = 0
let dragStartX = 0
let dragStartY = 0
let dragStartOffsetX = 0
let dragStartOffsetY = 0

function onTextPointerDown(e: PointerEvent) {
  if (saving.value || e.button !== 0 || !e.isPrimary || !previewText.value) return
  dragPointerId = e.pointerId
  dragStartX = e.clientX
  dragStartY = e.clientY
  dragStartOffsetX = Number(options.x) || 0
  dragStartOffsetY = Number(options.y) || 0
  dragging.value = true
  try {
    ;(e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId)
  } catch {
    /* 合成事件或指针已释放时忽略 */
  }
}

function onTextPointerMove(e: PointerEvent) {
  if (!dragging.value || e.pointerId !== dragPointerId) return
  const scale = previewScale.value || 1
  const x = dragStartOffsetX + (e.clientX - dragStartX) / scale
  const y = dragStartOffsetY + (e.clientY - dragStartY) / scale
  options.x = Math.round(clampNumber(x, -MAX_OFFSET, MAX_OFFSET, dragStartOffsetX))
  options.y = Math.round(clampNumber(y, -MAX_OFFSET, MAX_OFFSET, dragStartOffsetY))
  updatePreview()
}

function endTextDrag(e: PointerEvent) {
  if (!dragging.value) return
  dragging.value = false
  const target = e.currentTarget as HTMLElement | null
  if (target?.hasPointerCapture?.(e.pointerId)) {
    target.releasePointerCapture(e.pointerId)
  }
}

function resetTextPosition() {
  if (options.x === 0 && options.y === 0) return
  const previous = { x: options.x, y: options.y }
  options.x = 0
  options.y = 0
  updatePreview()
  showToast(t('splitter.resetDone'), {
    tone: 'info',
    action: {
      label: t('common.undo'),
      handler: () => {
        options.x = previous.x
        options.y = previous.y
        updatePreview()
      }
    }
  })
}
</script>

<template>
  <div class="pane pane-stage">
    <div class="stage-head">
      <h3>{{ t('splitter.preview') }} <span class="filename">{{ previewFilename }}</span></h3>
      <div class="stage-tools">
        <div v-if="items.length > 1" class="preview-nav">
          <button
            class="zoom-btn"
            :title="t('splitter.prevPreview')"
            :aria-label="t('splitter.prevPreview')"
            @click="stepPreview(-1)"
          >&#8249;</button>
          <span class="preview-position">{{ positionLabel }}</span>
          <button
            class="zoom-btn"
            :title="t('splitter.nextPreview')"
            :aria-label="t('splitter.nextPreview')"
            @click="stepPreview(1)"
          >&#8250;</button>
        </div>
        <div class="zoom-controls" :title="t('splitter.zoomHint')">
          <button
            class="zoom-btn"
            :title="playing ? t('splitter.pauseCycle') : t('splitter.playCycle')"
            :aria-label="playing ? t('splitter.pauseCycle') : t('splitter.playCycle')"
            @click="toggleCycle"
          >
            <svg v-if="playing" viewBox="0 0 10 10" width="10" height="10" fill="currentColor">
              <rect x="2" y="1.5" width="2" height="7"></rect>
              <rect x="6" y="1.5" width="2" height="7"></rect>
            </svg>
            <svg v-else viewBox="0 0 10 10" width="10" height="10" fill="currentColor">
              <path d="M2.5 1.5L8.5 5L2.5 8.5Z"></path>
            </svg>
          </button>
          <button
            class="zoom-btn"
            :title="t('splitter.zoomOut')"
            :aria-label="t('splitter.zoomOut')"
            @click="zoomOut"
          >−</button>
          <button
            class="zoom-value"
            :class="{ active: zoomMode === 'actual' }"
            :title="t('splitter.zoomActual')"
            @click="zoomActual"
          >
            {{ Math.round(previewScale * 100) }}%
          </button>
          <button
            class="zoom-btn"
            :title="t('splitter.zoomIn')"
            :aria-label="t('splitter.zoomIn')"
            @click="zoomIn"
          >+</button>
          <button class="btn small" :class="{ active: zoomMode === 'fit' }" @click="zoomFit">
            {{ t('splitter.zoomFit') }}
          </button>
        </div>
      </div>
    </div>

    <div
      :ref="setPreviewBox"
      class="stage-scroll"
      @wheel.ctrl.prevent="onStageWheel"
    >
      <div class="artboard-frame" :style="frameStyle">
        <div class="preview-root" :style="[previewRootStyle, previewScaleStyle]">
          <div
            class="preview-text"
            :class="{ dragging }"
            :style="previewTextStyle"
            :title="t('splitter.dragTextHint')"
            @pointerdown="onTextPointerDown"
            @pointermove="onTextPointerMove"
            @pointerup="endTextDrag"
            @pointercancel="endTextDrag"
            @lostpointercapture="endTextDrag"
            @dblclick="resetTextPosition"
          >
            <LetterText
              :text="previewText"
              :effect="displayLetterEffect"
              :seed-key="previewSeedKey"
            />
          </div>
        </div>
      </div>
      <p v-if="items.length === 0" class="stage-empty">{{ t('splitter.emptyPreview') }}</p>
      <span v-if="animatingLetters" class="animate-badge" role="status">
        {{ t('letter.previewBadge') }}
      </span>
    </div>

    <button
      v-if="warningVisible"
      type="button"
      class="warning-badge"
      @click="onWarningClick"
    >{{ warningText }}</button>
    <p v-if="items.length > 1" class="stage-hint">
      {{ playing
        ? t('splitter.previewCycle', { seconds: previewInterval })
        : t('splitter.previewCyclePaused') }}
    </p>

    <ExportBar
      :count="exportCount"
      :selected-count="selectedIndices.size"
      :scope="exportScope"
      :format="options.format"
      :width="getCanvasWidth()"
      :height="getCanvasHeight()"
      :saving="saving"
      :can-cancel="canCancel"
      :canceling="cancelRequested"
      :progress="exportProgressView"
      @update:scope="setExportScope"
      @save-folder="saveToFolder"
      @save-zip="saveToZip"
      @copy="copyCurrentImage"
      @cancel="requestCancelExport"
    />
  </div>
</template>

<style scoped>
.stage-head {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 9px 16px;
  background: var(--surface);
  border-bottom: 1px solid var(--border);
}

.stage-head h3 {
  min-width: 0;
  margin: 0;
  font-size: 0.95rem;
  color: var(--accent);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.filename {
  margin-left: 6px;
  color: var(--muted);
  font-size: 0.75rem;
  font-weight: 400;
}

.stage-tools {
  flex: none;
  display: flex;
  align-items: center;
  gap: 10px;
}

.preview-nav {
  display: flex;
  align-items: center;
  gap: 1px;
}

.preview-position {
  min-width: 46px;
  text-align: center;
  color: var(--muted);
  font-size: 0.76rem;
  font-variant-numeric: tabular-nums;
}

.zoom-controls {
  flex: none;
  display: flex;
  align-items: center;
  gap: 4px;
}

.zoom-btn {
  width: 26px;
  height: 26px;
  padding: 0;
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-sm);
  background: var(--surface);
  color: var(--text-secondary);
  font-size: 0.9rem;
  line-height: 1;
  cursor: pointer;
}

.zoom-btn:hover {
  background: var(--surface-2);
  color: var(--text);
}

.zoom-value {
  min-width: 46px;
  height: 26px;
  padding: 0 2px;
  border: none;
  border-radius: var(--radius-sm);
  background: transparent;
  text-align: center;
  font-size: 0.76rem;
  color: var(--muted);
  font-variant-numeric: tabular-nums;
  cursor: pointer;
}

.zoom-value:hover {
  background: var(--surface-2);
  color: var(--text);
}

.zoom-value.active {
  color: var(--accent);
  font-weight: 600;
}

.zoom-controls .btn.small {
  height: 26px;
  padding: 0 8px;
}

.zoom-controls .btn.small.active {
  background: var(--accent);
  color: var(--accent-contrast);
}

.stage-scroll {
  position: relative;
  flex: 1;
  min-height: 0;
  display: flex;
  padding: 24px;
  overflow: auto;
  background-color: var(--surface-2);
  background-image: radial-gradient(var(--border) 0.6px, transparent 0.6px);
  background-size: 14px 14px;
}

.artboard-frame {
  position: relative;
  flex: none;
  margin: auto;
  overflow: hidden;
  border-radius: 2px;
  box-shadow: var(--shadow-md);
  background-color: var(--surface);
  background-image: conic-gradient(var(--checker) 25%, transparent 0 50%, var(--checker) 0 75%, transparent 0);
  background-size: 14px 14px;
}

.preview-root {
  position: absolute;
  top: 0;
  left: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
}

.preview-text {
  white-space: pre-line;
  text-align: center;
  cursor: grab;
  touch-action: none;
  user-select: none;
}

.preview-text.dragging {
  cursor: grabbing;
}

.stage-hint {
  flex: none;
  padding: 6px 12px 8px;
  text-align: center;
  font-size: 0.75rem;
  color: var(--muted);
  background: var(--surface);
}

.stage-empty {
  position: absolute;
  top: 50%;
  left: 50%;
  margin: 0;
  padding: 10px 16px;
  border: 1px dashed var(--border-strong);
  border-radius: var(--radius-md);
  background: var(--surface);
  color: var(--text-secondary);
  font-size: 0.85rem;
  white-space: nowrap;
  transform: translate(-50%, -50%);
  pointer-events: none;
}

.animate-badge {
  position: absolute;
  z-index: 4;
  left: 12px;
  bottom: 12px;
  padding: 3px 10px;
  border-radius: 999px;
  background: var(--accent-soft);
  color: var(--accent);
  font-size: 0.72rem;
  line-height: 1.4;
  white-space: nowrap;
  pointer-events: none;
}

.warning-badge {
  position: absolute;
  z-index: 5;
  top: 58px;
  left: 50%;
  transform: translateX(-50%);
  padding: 4px 12px;
  border: none;
  border-radius: 999px;
  background: var(--danger);
  color: var(--danger-contrast);
  font-family: inherit;
  font-size: 0.75rem;
  cursor: pointer;
  white-space: nowrap;
  box-shadow: var(--shadow-sm);
}

.warning-badge:hover {
  filter: brightness(1.05);
}

@media (max-width: 899px) {
  .stage-head {
    gap: 8px;
    padding: 7px 10px;
  }

  .filename {
    display: none;
  }

  .preview-nav {
    display: none;
  }

  .zoom-value {
    min-width: 38px;
  }

  .zoom-controls .btn.small {
    padding: 0 6px;
  }

  .stage-scroll {
    padding: 12px;
  }

  .stage-hint {
    display: none;
  }

  :deep(.export-bar) {
    gap: 10px;
    padding: 8px 12px;
  }
}
</style>
