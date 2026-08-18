<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from '@/i18n'

const { t } = useI18n()

const props = defineProps<{ modelValue: string }>()
const emit = defineEmits<{ 'update:modelValue': [value: string] }>()

const hex = computed(() => props.modelValue.slice(0, 7))
const alpha = computed(() => {
  const a = parseInt(props.modelValue.slice(7, 9), 16)
  return Math.round((Number.isNaN(a) ? 255 : a) / 255 * 100)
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
</script>

<template>
  <div class="rgba-picker">
    <div class="field">
      <span class="field-label">{{ t('colorPicker.color') }}</span>
      <input type="color" :value="hex" @input="onColorInput">
    </div>
    <div class="field">
      <span class="field-label">{{ t('colorPicker.alpha') }}</span>
      <input class="alpha" type="range" min="0" max="100" :value="alpha" @input="onAlphaInput">
    </div>
    <span class="value">{{ modelValue }}</span>
  </div>
</template>

<style scoped>
.rgba-picker {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}

.field {
  display: flex;
  align-items: center;
  gap: 6px;
}

.field-label {
  font-size: 0.75rem;
  color: var(--muted);
  flex: none;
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
  min-width: 90px;
  accent-color: var(--accent);
}

.rgba-picker .value {
  font-family: monospace;
  font-size: 0.72rem;
  color: var(--muted);
  flex: none;
}
</style>
