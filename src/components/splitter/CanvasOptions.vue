<script setup lang="ts">
import { computed, ref } from 'vue'
import InspectorSection from './InspectorSection.vue'
import NumberField from '@/components/fields/NumberField.vue'
import RgbaPicker from '@/components/RgbaPicker.vue'
import SegmentedControl from '@/components/fields/SegmentedControl.vue'
import { useSplitterContext } from '@/composables/splitterContext'
import { showToast } from '@/composables/useToast'
import { useSettings } from '@/composables/useSettings'
import { DEFAULT_CANVAS, MAX_CANVAS, MAX_OFFSET, clampDimension } from '@/composables/useImageOptions'
import { MAX_TOTAL_PIXELS, isCanvasBlockedByBudget } from '@/lib/budget'
import { useI18n, type MessageKey } from '@/i18n'

const { t } = useI18n()
const { ignorePixelBudget } = useSettings()
const { image, preview } = useSplitterContext()
const { options, commitDimension, getCanvasWidth, getCanvasHeight } = image
const budgetMegapixels = Math.round(MAX_TOTAL_PIXELS / 1024 / 1024)
const budgetExceeded = computed(() => isCanvasBlockedByBudget(
  getCanvasWidth(),
  getCanvasHeight(),
  ignorePixelBudget.value
))
const { updatePreview, autoFitWidth, alignText, currentAlignment } = preview

const ratioLocked = ref(false)
const ratio = ref(1)
const preset = ref('')

const canvasPresets = [
  { key: '512', label: '512 × 512', width: 512, height: 512 },
  { key: '1024', label: '1024 × 1024', width: 1024, height: 1024 },
  { key: '1080', label: '1080 × 1080', width: 1080, height: 1080 },
  { key: 'wide', label: '1920 × 1080', width: 1920, height: 1080 },
  { key: 'portrait', label: '1080 × 1920', width: 1080, height: 1920 },
  { key: 'social', label: '1200 × 630', width: 1200, height: 630 }
]

const formatOptions = computed(() => [
  { value: 'image/png', label: 'PNG', title: t('splitter.formatPngHint') },
  { value: 'image/jpeg', label: 'JPG', title: t('splitter.formatJpgHint') },
  { value: 'image/webp', label: 'WEBP', title: t('splitter.formatWebpHint') }
])

const bgPresets = computed(() => [
  { key: 'transparent', color: '#00000000', label: t('splitter.transparent') },
  { key: 'white', color: '#ffffffff', label: t('splitter.white') },
  { key: 'black', color: '#000000ff', label: t('splitter.black') }
])

type AlignOption = {
  h: 'left' | 'center' | 'right'
  v: 'top' | 'middle' | 'bottom'
  icon: string
  labelKey: MessageKey
}

const alignOptions: AlignOption[] = [
  { h: 'left', v: 'top', icon: '↖', labelKey: 'splitter.alignTopLeft' },
  { h: 'center', v: 'top', icon: '↑', labelKey: 'splitter.alignTop' },
  { h: 'right', v: 'top', icon: '↗', labelKey: 'splitter.alignTopRight' },
  { h: 'left', v: 'middle', icon: '←', labelKey: 'splitter.alignLeft' },
  { h: 'center', v: 'middle', icon: '•', labelKey: 'splitter.center' },
  { h: 'right', v: 'middle', icon: '→', labelKey: 'splitter.alignRight' },
  { h: 'left', v: 'bottom', icon: '↙', labelKey: 'splitter.alignBottomLeft' },
  { h: 'center', v: 'bottom', icon: '↓', labelKey: 'splitter.alignBottom' },
  { h: 'right', v: 'bottom', icon: '↘', labelKey: 'splitter.alignBottomRight' }
]

const bgAlpha = computed(() => {
  const value = options.bgColor.slice(7, 9)
  if (!value) return 100
  const alpha = parseInt(value, 16)
  return Number.isNaN(alpha) ? 100 : Math.round(alpha / 255 * 100)
})

const jpegAlphaWarning = computed(() => options.format === 'image/jpeg' && bgAlpha.value < 100)

function currentRatio() {
  return Math.max(1, options.width) / Math.max(1, options.height)
}

function toggleRatio() {
  ratioLocked.value = !ratioLocked.value
  if (ratioLocked.value) ratio.value = currentRatio()
}

function swapDimensions() {
  const width = options.width
  options.width = options.height
  options.height = width
  if (ratioLocked.value) ratio.value = currentRatio()
  updatePreview()
}

function applyPreset() {
  const selected = canvasPresets.find(item => item.key === preset.value)
  if (!selected) return
  options.width = selected.width
  options.height = selected.height
  ratio.value = selected.width / selected.height
  preset.value = ''
  updatePreview()
}

function onWidthInput(value: number) {
  options.width = value
  if (ratioLocked.value) {
    options.height = clampDimension(Math.round(value / (ratio.value || 1)))
  }
  updatePreview()
}

function onWidthCommit(value: number) {
  options.width = clampDimension(value)
  if (ratioLocked.value) {
    options.height = clampDimension(Math.round(options.width / (ratio.value || 1)))
  }
  commitDimension('width')
}

function onHeightInput(value: number) {
  options.height = value
  if (ratioLocked.value) {
    options.width = clampDimension(Math.round(value * (ratio.value || 1)))
  }
  updatePreview()
}

function onHeightCommit(value: number) {
  options.height = clampDimension(value)
  if (ratioLocked.value) {
    options.width = clampDimension(Math.round(options.height * (ratio.value || 1)))
  }
  commitDimension('height')
}

function resetSize() {
  const previous = {
    width: options.width,
    height: options.height,
    ratioLocked: ratioLocked.value,
    ratio: ratio.value,
    preset: preset.value
  }
  options.width = DEFAULT_CANVAS
  options.height = DEFAULT_CANVAS
  ratio.value = 1
  ratioLocked.value = false
  preset.value = ''
  updatePreview()
  showToast(t('splitter.resetDone'), {
    tone: 'info',
    action: {
      label: t('common.undo'),
      handler: () => {
        options.width = previous.width
        options.height = previous.height
        ratioLocked.value = previous.ratioLocked
        ratio.value = previous.ratio
        preset.value = previous.preset
        updatePreview()
      }
    }
  })
}

function fitTextWidth() {
  const before = options.width
  autoFitWidth()
  if (ratioLocked.value && options.width !== before) {
    options.height = clampDimension(Math.round(options.width / (ratio.value || 1)))
    updatePreview()
  }
}

function setBg(color: string) {
  options.bgColor = color
  updatePreview()
}

function resetBg() {
  if (options.bgColor === '#00000000') return
  const previous = options.bgColor
  setBg('#00000000')
  showToast(t('splitter.resetDone'), {
    tone: 'info',
    action: {
      label: t('common.undo'),
      handler: () => setBg(previous)
    }
  })
}

function isAligned(option: AlignOption) {
  return currentAlignment.value?.horizontal === option.h
    && currentAlignment.value?.vertical === option.v
}
</script>

<template>
  <div class="canvas-options">
    <InspectorSection
      :title="t('splitter.size')"
      collapsible
      storage-key="inspector.canvas.size"
    >
      <template #actions>
        <button type="button" class="btn small" @click="fitTextWidth">
          {{ t('splitter.fitTextWidth') }}
        </button>
        <button
          type="button"
          class="section-reset"
          :title="t('splitter.reset')"
          :aria-label="t('splitter.reset')"
          @click="resetSize"
        >
          <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M3.5 3.5v4h4"></path>
            <path d="M4.6 7.5a4.5 4.5 0 1 1 .1 3.2"></path>
          </svg>
        </button>
      </template>

      <div class="size-grid">
        <NumberField
          :model-value="options.width"
          :label="t('splitter.width')"
          :min="16"
          :max="MAX_CANVAS"
          :wheel-step="8"
          integer
          suffix="px"
          @update:model-value="onWidthInput"
          @commit="onWidthCommit"
        />
        <NumberField
          :model-value="options.height"
          :label="t('splitter.height')"
          :min="16"
          :max="MAX_CANVAS"
          :wheel-step="8"
          integer
          suffix="px"
          @update:model-value="onHeightInput"
          @commit="onHeightCommit"
        />
      </div>

      <div class="canvas-actions">
        <button
          type="button"
          class="canvas-tool"
          :class="{ active: ratioLocked }"
          :title="t('splitter.aspectLock')"
          :aria-label="t('splitter.aspectLock')"
          :aria-pressed="ratioLocked"
          @click="toggleRatio"
        >
          <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <rect x="3.5" y="7" width="9" height="6.5" rx="1.2"></rect>
            <path v-if="ratioLocked" d="M5.5 7V5.2a2.5 2.5 0 0 1 5 0V7"></path>
            <path v-else d="M5.5 7V5.2a2.5 2.5 0 0 1 4.9-.7"></path>
          </svg>
        </button>
        <button
          type="button"
          class="canvas-tool"
          :title="t('splitter.swapDimensions')"
          :aria-label="t('splitter.swapDimensions')"
          @click="swapDimensions"
        >
          <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M3 5.5h9.5"></path>
            <path d="M10 3 12.5 5.5 10 8"></path>
            <path d="M13 10.5H3.5"></path>
            <path d="M6 8 3.5 10.5 6 13"></path>
          </svg>
        </button>
        <select
          v-model="preset"
          class="mini-select"
          :aria-label="t('splitter.canvasPreset')"
          @change="applyPreset"
        >
          <option value="" disabled>{{ t('splitter.canvasPreset') }}</option>
          <option v-for="item in canvasPresets" :key="item.key" :value="item.key">
            {{ item.label }}
          </option>
        </select>
      </div>

      <p v-if="budgetExceeded" class="inline-note" role="alert">
        {{ t('splitter.pixelBudgetCanvasNote', {
          width: getCanvasWidth(),
          height: getCanvasHeight(),
          megapixels: budgetMegapixels
        }) }}
      </p>
    </InspectorSection>

    <InspectorSection
      :title="t('splitter.position')"
      collapsible
      storage-key="inspector.canvas.position"
    >
      <div class="form-grid">
        <NumberField
          v-model="options.x"
          :label="t('splitter.xOffset')"
          :min="-MAX_OFFSET"
          :max="MAX_OFFSET"
          :wheel-step="10"
          suffix="px"
          @update:model-value="updatePreview"
        />
        <NumberField
          v-model="options.y"
          :label="t('splitter.yOffset')"
          :min="-MAX_OFFSET"
          :max="MAX_OFFSET"
          :wheel-step="10"
          suffix="px"
          @update:model-value="updatePreview"
        />
      </div>

      <div class="align-row">
        <span class="align-label">{{ t('splitter.align') }}</span>
        <div class="align-grid" role="group" :aria-label="t('splitter.align')">
          <button
            v-for="option in alignOptions"
            :key="option.labelKey"
            type="button"
            class="align-btn"
            :class="{ active: isAligned(option) }"
            :title="t(option.labelKey)"
            :aria-label="t(option.labelKey)"
            :aria-pressed="isAligned(option)"
            @click="alignText(option.h, option.v)"
          >
            {{ option.icon }}
          </button>
        </div>
        <span v-if="!currentAlignment" class="align-state">{{ t('splitter.alignCustom') }}</span>
      </div>

      <p class="hint">{{ t('splitter.globalOffsetHint') }}</p>
    </InspectorSection>

    <InspectorSection
      :title="t('splitter.background')"
      collapsible
      storage-key="inspector.canvas.background"
    >
      <template #actions>
        <button
          type="button"
          class="section-reset"
          :title="t('splitter.reset')"
          :aria-label="t('splitter.reset')"
          @click="resetBg"
        >
          <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M3.5 3.5v4h4"></path>
            <path d="M4.6 7.5a4.5 4.5 0 1 1 .1 3.2"></path>
          </svg>
        </button>
      </template>

      <RgbaPicker
        v-model="options.bgColor"
        compact
        @update:model-value="updatePreview"
      />

      <div class="quick-colors">
        <button
          v-for="item in bgPresets"
          :key="item.key"
          type="button"
          class="quick-color"
          @click="setBg(item.color)"
        >
          <span
            class="swatch"
            :class="{ transparent: item.key === 'transparent' }"
            :style="{ backgroundColor: item.key === 'transparent' ? undefined : item.color }"
          ></span>
          {{ item.label }}
        </button>
      </div>

      <p v-if="jpegAlphaWarning" class="inline-note">
        {{ t('splitter.jpegAlphaNote') }}
      </p>
    </InspectorSection>

    <InspectorSection
      :title="t('splitter.output')"
      collapsible
      storage-key="inspector.canvas.output"
    >
      <SegmentedControl
        v-model="options.format"
        :options="formatOptions"
        :label="t('splitter.format')"
        @update:model-value="updatePreview"
      />
    </InspectorSection>
  </div>
</template>

<style scoped>
.canvas-options {
  min-width: 0;
}

.size-grid,
.form-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px 12px;
}

.canvas-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin-top: 9px;
}

.canvas-tool {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 28px;
  padding: 0;
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-sm);
  background: var(--surface);
  color: var(--text-secondary);
  font-size: 0.85rem;
  line-height: 1;
  cursor: pointer;
}

.canvas-tool:hover {
  background: var(--surface-2);
  color: var(--text);
}

.canvas-tool.active {
  border-color: var(--accent);
  background: var(--accent);
  color: var(--accent-contrast);
}

.mini-select {
  flex: 1;
  min-width: 120px;
  padding: 4px 6px;
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-sm);
  background: var(--surface);
  color: var(--text);
  font-size: 0.78rem;
}

.align-row {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: 10px;
}

.align-label {
  flex: none;
  color: var(--text-secondary);
  font-size: 0.78rem;
}

.align-grid {
  display: grid;
  grid-template-columns: repeat(3, 26px);
  gap: 3px;
}

.align-btn {
  width: 26px;
  height: 26px;
  padding: 0;
  border: 1px solid var(--border-strong);
  border-radius: 4px;
  background: var(--surface);
  color: var(--text-secondary);
  font-size: 0.8rem;
  line-height: 1;
  cursor: pointer;
}

.align-btn:hover {
  border-color: var(--accent);
  background: var(--accent-soft);
  color: var(--accent);
}

.align-btn.active {
  border-color: var(--accent);
  background: var(--accent);
  color: var(--accent-contrast);
}

.align-state {
  color: var(--muted);
  font-size: 0.75rem;
  white-space: nowrap;
}

.quick-colors {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 8px;
}

.quick-color {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 8px;
  border: 1px solid var(--border-strong);
  border-radius: 999px;
  background: var(--surface);
  color: var(--text-secondary);
  font-size: 0.75rem;
  cursor: pointer;
}

.quick-color:hover {
  border-color: var(--accent);
  color: var(--text);
}

.swatch {
  width: 12px;
  height: 12px;
  border: 1px solid var(--border-strong);
  border-radius: 3px;
}

.swatch.transparent {
  background-color: var(--surface);
  background-image: conic-gradient(var(--checker) 25%, transparent 0 50%, var(--checker) 0 75%, transparent 0);
  background-size: 6px 6px;
}

.inline-note {
  margin-top: 7px;
  padding: 5px 8px;
  border-radius: 4px;
  background: var(--warning-soft);
  color: var(--warning);
  font-size: 0.75rem;
  line-height: 1.5;
}
</style>
