<script setup lang="ts">
import { computed } from 'vue'

const props = withDefaults(defineProps<{
  modelValue: number
  label: string
  min: number
  max: number
  step?: number
  wheelStep?: number
  unit?: string
  disabled?: boolean
}>(), {
  step: 1,
  wheelStep: 1,
  disabled: false
})

const emit = defineEmits<{
  (e: 'update:modelValue', value: number): void
  (e: 'commit', value: number): void
}>()

const displayValue = computed(() => String(Math.round(props.modelValue * 1000) / 1000))

function clamp(value: number) {
  return Math.min(props.max, Math.max(props.min, value))
}

function commit(value: number) {
  if (props.disabled) return
  const next = clamp(value)
  emit('update:modelValue', next)
  emit('commit', next)
}

function onRangeInput(e: Event) {
  if (props.disabled) return
  emit('update:modelValue', Number((e.target as HTMLInputElement).value))
}

function onRangeChange(e: Event) {
  commit(Number((e.target as HTMLInputElement).value))
}

function onNumberInput(e: Event) {
  if (props.disabled) return
  const n = Number((e.target as HTMLInputElement).value)
  if (Number.isFinite(n)) emit('update:modelValue', n)
}

function onNumberBlur(e: Event) {
  const n = Number((e.target as HTMLInputElement).value)
  commit(Number.isFinite(n) ? n : props.modelValue)
}

function onWheel(e: WheelEvent) {
  if (props.disabled) return
  // 未聚焦时把滚轮让给面板滚动，避免「只是滚动页面却改了参数」
  if (document.activeElement !== e.currentTarget) return
  e.preventDefault()
  const step = props.wheelStep * (e.ctrlKey ? 10 : 1)
  commit(props.modelValue + (e.deltaY < 0 ? step : -step))
}
</script>

<template>
  <div class="range-field">
    <div class="range-head">
      <span class="range-label">{{ label }}</span>
      <span class="range-number">
        <input
          type="number"
          :aria-label="label"
          :value="displayValue"
          :min="min"
          :max="max"
          :step="step"
          :disabled="disabled"
          @input="onNumberInput"
          @blur="onNumberBlur"
          @wheel="onWheel"
        >
        <span v-if="unit" class="unit">{{ unit }}</span>
      </span>
    </div>
    <input
      type="range"
      :aria-label="label"
      :value="modelValue"
      :min="min"
      :max="max"
      :step="step"
      :disabled="disabled"
      @input="onRangeInput"
      @change="onRangeChange"
      @wheel="onWheel"
    >
  </div>
</template>

<style scoped>
.range-field {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.range-field:has(input:disabled) {
  opacity: 0.5;
}

.range-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.range-label {
  color: var(--text-secondary);
  font-size: 0.8rem;
}

.range-number {
  display: inline-flex;
  align-items: center;
  gap: 2px;
}

.range-number input {
  width: 58px;
  padding: 2px 4px;
  border: 1px solid var(--border-strong);
  border-radius: 4px;
  background: var(--surface);
  color: var(--text);
  font-size: 0.75rem;
  text-align: right;
}

.unit {
  color: var(--muted);
  font-size: 0.7rem;
}

.range-field input[type='range'] {
  width: 100%;
  margin: 0;
}
</style>
