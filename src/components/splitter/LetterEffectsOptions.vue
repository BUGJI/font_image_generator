<script setup lang="ts">
import { computed, watch } from 'vue'
import InspectorSection from './InspectorSection.vue'
import NumberField from '@/components/fields/NumberField.vue'
import RangeField from '@/components/fields/RangeField.vue'
import SegmentedControl from '@/components/fields/SegmentedControl.vue'
import RgbaPicker from '@/components/RgbaPicker.vue'
import { useSplitterContext } from '@/composables/splitterContext'
import { showToast } from '@/composables/useToast'
import {
  LETTER_LIMITS,
  LETTER_PALETTE,
  LETTER_PALETTE_MAX,
  createLetterEffect,
  isLetterEffectActive,
  type LetterEffect
} from '@/lib/letterEffects'
import { useI18n } from '@/i18n'

const { t } = useI18n()
const { style } = useSplitterContext()
const { letterEffect, effects } = style

const motionOptions = computed(() => [
  { value: 'none', label: t('letter.motionNone') },
  { value: 'wave', label: t('letter.motionWave') },
  { value: 'arch', label: t('letter.motionArch') },
  { value: 'jitter', label: t('letter.motionJitter') },
  { value: 'bounce', label: t('letter.motionBounce') }
])

const colorOptions = computed(() => [
  { value: 'none', label: t('letter.colorNone') },
  { value: 'cycle', label: t('letter.colorCycle') },
  { value: 'gradient', label: t('letter.colorGradient') },
  { value: 'palette', label: t('letter.colorPalette') },
  { value: 'rainbow', label: t('letter.colorRainbow') }
])

const colorScopeOptions = computed(() => [
  { value: 'line', label: t('letter.colorScopeLine') },
  { value: 'text', label: t('letter.colorScopeText') }
])

const seedScopeOptions = computed(() => [
  { value: 'text', label: t('letter.seedScopeText') },
  { value: 'tag', label: t('letter.seedScopeTag') }
])

interface LetterPreset {
  labelKey: string
  params: Partial<LetterEffect>
}

const presets: LetterPreset[] = [
  {
    labelKey: 'letter.presetWave',
    params: { motion: 'wave', amplitude: 14, wavelength: 5, phase: 0, rotate: 8, scale: 0, colorMode: 'none' }
  },
  {
    labelKey: 'letter.presetArch',
    params: { motion: 'arch', amplitude: 22, wavelength: 4, rotate: 12, scale: 0, colorMode: 'none' }
  },
  {
    labelKey: 'letter.presetBounce',
    params: { motion: 'bounce', amplitude: 18, wavelength: 3, phase: 0, rotate: 0, scale: 18, colorMode: 'none' }
  },
  {
    labelKey: 'letter.presetJitter',
    // 预设直接按分割词独立随机，避免单字拆分时每张图完全一样
    params: { motion: 'jitter', amplitude: 6, rotate: 10, scale: 0, colorMode: 'none', seedScope: 'tag' }
  },
  {
    labelKey: 'letter.presetRainbow',
    params: { motion: 'none', rotate: 0, scale: 0, colorMode: 'rainbow', colorStep: 36 }
  },
  {
    labelKey: 'letter.presetGradient',
    params: {
      motion: 'none',
      rotate: 0,
      scale: 0,
      colorMode: 'gradient',
      colorScope: 'text',
      colorA: '#ff5f6dff',
      colorB: '#00aaffff'
    }
  },
  {
    labelKey: 'letter.presetRainbowWave',
    params: { motion: 'wave', amplitude: 10, wavelength: 6, phase: 0, rotate: 0, scale: 0, colorMode: 'rainbow', colorStep: 36 }
  }
]

const active = computed(() => isLetterEffectActive(letterEffect.value))
// 已启用但既没有动效也没有颜色：提示一下，避免看起来“开了却没反应”
const nothingToApply = computed(() => letterEffect.value.enabled && !active.value)
// 相位动画只对波浪和彩虹有意义
const animatable = computed(() => (
  letterEffect.value.motion === 'wave' || letterEffect.value.colorMode === 'rainbow'
))
const canAnimate = computed(() => letterEffect.value.enabled && animatable.value)

// 切到不支持动画的模式时自动关闭，避免复选框消失后状态还留着
watch(animatable, value => {
  if (!value) letterEffect.value.animate = false
}, { immediate: true })

// 渐变 / 图案填充会把文字颜色变成透明，逐字颜色会盖在填充之上
const hasFill = computed(() => effects.value.some(effect =>
  effect.enabled && (effect.kind === 'gradient' || effect.kind === 'pattern')
))
const showFillHint = computed(() =>
  active.value && letterEffect.value.colorMode !== 'none' && hasFill.value
)

function snapshot(): LetterEffect {
  return { ...letterEffect.value, palette: [...letterEffect.value.palette] }
}

/** 参数区在关闭状态下也可调，用户一改动就自动启用，避免“点了没反应” */
function activate() {
  letterEffect.value.enabled = true
}

function isPresetActive(preset: LetterPreset) {
  if (!letterEffect.value.enabled) return false
  return Object.entries(preset.params).every(([key, value]) => {
    const current = (letterEffect.value as unknown as Record<string, unknown>)[key]
    return current === value
  })
}

function applyPreset(preset: LetterPreset) {
  if (isPresetActive(preset)) return
  const previous = snapshot()
  Object.assign(letterEffect.value, preset.params, { enabled: true })
  showToast(t('letter.presetApplied'), {
    tone: 'info',
    action: {
      label: t('common.undo'),
      handler: () => Object.assign(letterEffect.value, previous)
    }
  })
}

function reseed() {
  letterEffect.value.seed = 1 + Math.floor(Math.random() * 999999)
  activate()
}

function addPaletteColor() {
  const palette = letterEffect.value.palette
  if (palette.length >= LETTER_PALETTE_MAX) return
  palette.push(palette[palette.length - 1] ?? LETTER_PALETTE[0])
  activate()
}

function removePaletteColor(index: number) {
  if (letterEffect.value.palette.length <= 1) return
  letterEffect.value.palette.splice(index, 1)
  activate()
}

const isDefault = computed(() => (
  JSON.stringify(letterEffect.value) === JSON.stringify(createLetterEffect())
))

function resetLetterEffect() {
  if (isDefault.value) return
  const previous = snapshot()
  Object.assign(letterEffect.value, createLetterEffect())
  showToast(t('letter.resetDone'), {
    tone: 'info',
    action: {
      label: t('common.undo'),
      handler: () => Object.assign(letterEffect.value, previous)
    }
  })
}
</script>

<template>
  <InspectorSection
    :title="t('letter.title')"
    collapsible
    storage-key="inspector.letter"
  >
    <template #actions>
      <button
        type="button"
        class="section-reset"
        :title="t('letter.reset')"
        :aria-label="t('letter.reset')"
        :disabled="isDefault"
        @click="resetLetterEffect"
      >↺</button>
    </template>

    <div class="letter-options">
      <label class="letter-toggle">
        <input v-model="letterEffect.enabled" type="checkbox">
        <span>{{ t('letter.enable') }}</span>
      </label>

      <p v-if="nothingToApply" class="letter-hint warning">{{ t('letter.noEffect') }}</p>

      <div class="letter-presets">
        <span class="preset-label">{{ t('letter.presets') }}</span>
        <button
          v-for="preset in presets"
          :key="preset.labelKey"
          type="button"
          class="preset-btn"
          :class="{ active: isPresetActive(preset) }"
          :aria-pressed="isPresetActive(preset)"
          @click="applyPreset(preset)"
        >{{ t(preset.labelKey) }}</button>
      </div>

      <p class="letter-hint">{{ t('letter.hint') }}</p>

      <SegmentedControl
        v-model="letterEffect.motion"
        :options="motionOptions"
        :label="t('letter.motion')"
        @update:model-value="activate"
      />

      <template v-if="letterEffect.motion !== 'none'">
        <RangeField
          v-model="letterEffect.amplitude"
          :label="t('letter.amplitude')"
          :min="LETTER_LIMITS.amplitude.min"
          :max="LETTER_LIMITS.amplitude.max"
          :step="1"
          unit="px"
          @update:model-value="activate"
        />
        <RangeField
          v-if="letterEffect.motion === 'wave' || letterEffect.motion === 'bounce'"
          v-model="letterEffect.wavelength"
          :label="t('letter.wavelength')"
          :min="LETTER_LIMITS.wavelength.min"
          :max="LETTER_LIMITS.wavelength.max"
          :step="1"
          @update:model-value="activate"
        />
        <RangeField
          v-if="letterEffect.motion !== 'bounce'"
          v-model="letterEffect.rotate"
          :label="t('letter.rotate')"
          :min="LETTER_LIMITS.rotate.min"
          :max="LETTER_LIMITS.rotate.max"
          :step="1"
          unit="°"
          @update:model-value="activate"
        />
        <RangeField
          v-model="letterEffect.scale"
          :label="t('letter.scale')"
          :min="LETTER_LIMITS.scale.min"
          :max="LETTER_LIMITS.scale.max"
          :step="1"
          unit="%"
          @update:model-value="activate"
        />
      </template>

      <!-- 相位同时影响波浪 / 弹跳和彩虹，纯彩虹模式下也要能调 -->
      <RangeField
        v-if="letterEffect.motion === 'wave' || letterEffect.motion === 'bounce' || letterEffect.colorMode === 'rainbow'"
        v-model="letterEffect.phase"
        :label="t('letter.phase')"
        :min="LETTER_LIMITS.phase.min"
        :max="LETTER_LIMITS.phase.max"
        :step="1"
        unit="°"
        @update:model-value="activate"
      />

      <label v-if="canAnimate" class="letter-check">
        <input v-model="letterEffect.animate" type="checkbox">
        <span>{{ t('letter.animate') }}</span>
      </label>
      <p v-if="canAnimate && letterEffect.animate" class="letter-hint">
        {{ t('letter.animateHint') }}
      </p>

      <template v-if="letterEffect.motion === 'jitter'">
        <label class="letter-select-field">
          <span class="param-label">{{ t('letter.seedScope') }}</span>
          <select v-model="letterEffect.seedScope" @change="activate">
            <option v-for="option in seedScopeOptions" :key="option.value" :value="option.value">
              {{ option.label }}
            </option>
          </select>
        </label>
        <p v-if="letterEffect.seedScope === 'tag'" class="letter-hint">
          {{ t('letter.seedScopeHint') }}
        </p>
        <div class="seed-field">
          <NumberField
            v-model="letterEffect.seed"
            :label="t('letter.seed')"
            :min="LETTER_LIMITS.seed.min"
            :max="LETTER_LIMITS.seed.max"
            :integer="true"
            @update:model-value="activate"
          />
          <button
            type="button"
            class="preset-btn reseed"
            :title="t('letter.reseed')"
            @click="reseed"
          >{{ t('letter.reseed') }}</button>
        </div>
      </template>

      <label class="letter-select-field">
        <span class="param-label">{{ t('letter.colorMode') }}</span>
        <select v-model="letterEffect.colorMode" @change="activate">
          <option v-for="option in colorOptions" :key="option.value" :value="option.value">
            {{ option.label }}
          </option>
        </select>
      </label>

      <template v-if="letterEffect.colorMode !== 'none'">
        <label class="letter-select-field">
          <span class="param-label">{{ t('letter.colorScope') }}</span>
          <select v-model="letterEffect.colorScope" @change="activate">
            <option v-for="option in colorScopeOptions" :key="option.value" :value="option.value">
              {{ option.label }}
            </option>
          </select>
        </label>
        <!-- 调色板与彩虹有各自的取色方式，起始颜色只对色相循环和双色渐变有意义 -->
        <div
          v-if="letterEffect.colorMode === 'cycle' || letterEffect.colorMode === 'gradient'"
          class="color-field"
        >
          <span class="param-label">{{ t('letter.colorA') }}</span>
          <RgbaPicker v-model="letterEffect.colorA" @update:model-value="activate" />
        </div>
        <div v-if="letterEffect.colorMode === 'gradient'" class="color-field">
          <span class="param-label">{{ t('letter.colorB') }}</span>
          <RgbaPicker v-model="letterEffect.colorB" @update:model-value="activate" />
        </div>
        <RangeField
          v-if="letterEffect.colorMode === 'cycle' || letterEffect.colorMode === 'rainbow'"
          v-model="letterEffect.colorStep"
          :label="t('letter.colorStep')"
          :min="LETTER_LIMITS.colorStep.min"
          :max="LETTER_LIMITS.colorStep.max"
          :step="1"
          unit="°"
          @update:model-value="activate"
        />
        <template v-if="letterEffect.colorMode === 'palette'">
          <p class="letter-hint">{{ t('letter.paletteHint') }}</p>
          <div class="palette-editor">
            <div
              v-for="(_, index) in letterEffect.palette"
              :key="index"
              class="palette-row"
            >
              <RgbaPicker
                v-model="letterEffect.palette[index]"
                compact
                @update:model-value="activate"
              />
              <button
                type="button"
                class="palette-remove"
                :title="t('letter.paletteRemove')"
                :aria-label="t('letter.paletteRemove')"
                :disabled="letterEffect.palette.length <= 1"
                @click="removePaletteColor(index)"
              >×</button>
            </div>
            <button
              v-if="letterEffect.palette.length < LETTER_PALETTE_MAX"
              type="button"
              class="preset-btn palette-add"
              @click="addPaletteColor"
            >{{ t('letter.paletteAdd') }}</button>
          </div>
        </template>
        <p v-if="letterEffect.colorMode === 'rainbow'" class="letter-hint">
          {{ t('letter.rainbowHint') }}
        </p>
      </template>

      <p v-if="showFillHint" class="letter-hint warning">{{ t('letter.fillConflict') }}</p>
    </div>
  </InspectorSection>
</template>

<style scoped>
.letter-options {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.letter-toggle {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--text-secondary);
  font-size: 0.82rem;
  cursor: pointer;
}

.letter-toggle input {
  margin: 0;
  accent-color: var(--accent);
}

.letter-check {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--text-secondary);
  font-size: 0.8rem;
  cursor: pointer;
}

.letter-check input {
  margin: 0;
  accent-color: var(--accent);
}

.letter-presets {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
}

.preset-label {
  color: var(--muted);
  font-size: 0.72rem;
}

.preset-btn {
  padding: 3px 8px;
  border: 1px solid var(--border-strong);
  border-radius: 999px;
  background: var(--surface);
  color: var(--text-secondary);
  font-size: 0.72rem;
  line-height: 1.4;
  cursor: pointer;
}

.preset-btn:hover {
  border-color: var(--accent);
  color: var(--accent);
}

.preset-btn.active {
  border-color: var(--accent);
  background: var(--accent-soft);
  color: var(--accent);
  font-weight: 600;
}

.letter-hint {
  color: var(--muted);
  font-size: 0.72rem;
  line-height: 1.5;
}

.letter-hint.warning {
  color: var(--warning);
}

.seed-field {
  display: flex;
  align-items: flex-end;
  gap: 6px;
}

.seed-field :deep(.number-field) {
  flex: 1;
  min-width: 0;
}

.reseed {
  flex: none;
  height: 28px;
  border-radius: var(--radius-sm);
}

.letter-select-field,
.color-field {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.letter-select-field select {
  padding: 4px 6px;
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-sm);
  background: var(--surface);
  color: var(--text);
  font-size: 0.78rem;
  cursor: pointer;
}

.param-label {
  color: var(--text-secondary);
  font-size: 0.8rem;
}

.palette-editor {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.palette-row {
  display: flex;
  align-items: flex-start;
  gap: 6px;
}

.palette-row :deep(.rgba-picker) {
  flex: 1;
  min-width: 0;
}

.palette-remove {
  flex: none;
  width: 24px;
  height: 26px;
  padding: 0;
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-sm);
  background: var(--surface);
  color: var(--muted);
  font-size: 0.9rem;
  line-height: 1;
  cursor: pointer;
}

.palette-remove:hover:not(:disabled) {
  border-color: var(--danger);
  color: var(--danger);
}

.palette-remove:disabled {
  opacity: 0.35;
  cursor: not-allowed;
}

.palette-add {
  align-self: flex-start;
}

.section-reset {
  width: 24px;
  height: 24px;
  padding: 0;
  border: 1px solid transparent;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--muted);
  font-size: 0.9rem;
  line-height: 1;
  cursor: pointer;
}

.section-reset:hover:not(:disabled) {
  border-color: var(--border-strong);
  background: var(--surface-2);
  color: var(--text);
}

.section-reset:disabled {
  opacity: 0.35;
  cursor: default;
}
</style>
