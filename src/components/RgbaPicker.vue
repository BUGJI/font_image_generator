<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from '@/i18n'

const { t } = useI18n()

const props = withDefaults(defineProps<{
  modelValue: string
  compact?: boolean
}>(), {
  compact: false
})
const emit = defineEmits<{ 'update:modelValue': [value: string] }>()

const hex = computed(() => props.modelValue.slice(0, 7))
const alpha = computed(() => {
  const a = parseInt(props.modelValue.slice(7, 9), 16)
  return Math.round((Number.isNaN(a) ? 255 : a) / 255 * 100)
})

const hexInput = ref(hex.value)
watch(hex, value => {
  hexInput.value = value
})

function update(hexVal: string, alphaVal: number) {
  const a = Math.round(Math.min(100, Math.max(0, alphaVal)) / 100 * 255)
    .toString(16)
    .padStart(2, '0')
  emit('update:modelValue', `${hexVal}${a}`)
}

function onColorInput(e: Event) {
  update((e.target as HTMLInputElement).value, alpha.value)
}

function onAlphaInput(e: Event) {
  update(hex.value, Number((e.target as HTMLInputElement).value))
}

function onAlphaNumberInput(e: Event) {
  const n = Number((e.target as HTMLInputElement).value)
  if (Number.isFinite(n)) update(hex.value, n)
}

function onHexInput(e: Event) {
  hexInput.value = (e.target as HTMLInputElement).value
}

function commitHex() {
  const value = hexInput.value.trim()
  const match = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(value)
  if (!match) {
    hexInput.value = hex.value
    return
  }
  const digits = match[1].length === 3
    ? match[1].split('').map(char => char + char).join('')
    : match[1]
  hexInput.value = `#${digits.toLowerCase()}`
  update(hexInput.value, alpha.value)
}

interface EyeDropperResult {
  sRGBHex: string
}

interface EyeDropperConstructor {
  new (): { open: () => Promise<EyeDropperResult> }
}

const eyeDropperSupported = typeof window !== 'undefined' && 'EyeDropper' in window

async function pickColor() {
  const EyeDropper = (window as unknown as { EyeDropper?: EyeDropperConstructor }).EyeDropper
  if (!EyeDropper) return
  try {
    const result = await new EyeDropper().open()
    if (/^#[0-9a-f]{6}$/i.test(result.sRGBHex)) {
      update(result.sRGBHex.toLowerCase(), alpha.value)
    }
  } catch {
    /* 用户取消取色 */
  }
}
</script>

<template>
  <div class="rgba-picker" :class="{ compact }">
    <div class="color-row">
      <input
        type="color"
        :value="hex"
        :aria-label="t('colorPicker.color')"
        @input="onColorInput"
      >
      <div class="hex-field">
        <input
          class="hex-input"
          :value="hexInput"
          :aria-label="t('colorPicker.hex')"
          spellcheck="false"
          maxlength="7"
          @input="onHexInput"
          @change="commitHex"
        >
        <button
          v-if="eyeDropperSupported"
          type="button"
          class="eye-btn"
          :title="t('colorPicker.pickScreen')"
          :aria-label="t('colorPicker.pickScreen')"
          @click="pickColor"
        >
          <svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round">
            <path d="M10.5 2.5a1.6 1.6 0 0 1 2.3 2.3L6 11.6 3 12.5l.9-3z"></path>
            <path d="M9 4l3 3"></path>
          </svg>
        </button>
      </div>
      <span v-if="compact" class="alpha-inline">
        <span class="alpha-label" aria-hidden="true">α</span>
        <input
          class="alpha-number"
          type="number"
          min="0"
          max="100"
          :value="alpha"
          :aria-label="t('colorPicker.alpha')"
          @input="onAlphaNumberInput"
        >
        <span class="alpha-unit">%</span>
      </span>
    </div>
    <label v-if="!compact" class="field alpha-field">
      <span class="field-label">{{ t('colorPicker.alpha') }}</span>
      <input
        class="alpha"
        type="range"
        min="0"
        max="100"
        :value="alpha"
        :aria-label="t('colorPicker.alpha')"
        @input="onAlphaInput"
      >
      <span class="alpha-value">{{ alpha }}%</span>
    </label>
  </div>
</template>

<style scoped>
.rgba-picker {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.color-row {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.field {
  display: flex;
  flex-direction: row;
  align-items: center;
  gap: 6px;
  cursor: pointer;
}

.field-label {
  font-size: 0.75rem;
  color: var(--muted);
  flex: none;
}

.alpha-field {
  min-width: 0;
}

/* 优先级高于全局 .form-grid .field 的纵向布局 */
.rgba-picker .field {
  flex-direction: row;
  align-items: center;
  gap: 6px;
}

.rgba-picker input[type='color'] {
  width: 38px;
  height: 26px;
  padding: 0;
  border: 1px solid var(--border-strong);
  border-radius: 6px;
  background: transparent;
  cursor: pointer;
  flex: none;
}

.rgba-picker input[type='range'] {
  flex: 1;
  min-width: 60px;
  accent-color: var(--accent);
}

.alpha-value {
  min-width: 34px;
  color: var(--muted);
  font-size: 0.72rem;
  text-align: right;
  font-variant-numeric: tabular-nums;
}

.alpha-inline {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  flex: none;
}

.alpha-label {
  color: var(--muted);
  font-size: 0.72rem;
}

.alpha-number {
  width: 44px;
  padding: 3px 4px;
  border: 1px solid var(--border-strong);
  border-radius: 4px;
  background: var(--surface);
  color: var(--text);
  font-size: 0.74rem;
  text-align: right;
  font-variant-numeric: tabular-nums;
}

.alpha-unit {
  color: var(--muted);
  font-size: 0.7rem;
}

.hex-field {
  display: flex;
  align-items: center;
  gap: 4px;
  flex: none;
}

.hex-input {
  width: 82px;
  padding: 3px 5px;
  border: 1px solid var(--border-strong);
  border-radius: 4px;
  background: var(--surface);
  color: var(--text);
  font-family: monospace;
  font-size: 0.74rem;
}

.eye-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  padding: 0;
  border: 1px solid var(--border-strong);
  border-radius: 6px;
  background: var(--surface);
  color: var(--text-secondary);
  cursor: pointer;
}

.eye-btn:hover {
  border-color: var(--accent);
  color: var(--accent);
}
</style>
