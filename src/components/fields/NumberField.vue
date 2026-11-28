<script setup lang="ts">
import { computed } from 'vue'

const props = withDefaults(defineProps<{
  modelValue: number
  label?: string
  min?: number
  max?: number
  step?: number
  wheelStep?: number
  integer?: boolean
  suffix?: string
}>(), {
  min: -Infinity,
  max: Infinity,
  step: 1,
  wheelStep: 1,
  integer: false
})

const emit = defineEmits<{
  (e: 'update:modelValue', value: number): void
  (e: 'commit', value: number): void
}>()

const displayValue = computed(() => props.integer
  ? String(Math.round(props.modelValue))
  : String(props.modelValue))

function clamp(value: number) {
  let next = Math.min(props.max, Math.max(props.min, value))
  if (props.integer) next = Math.round(next)
  return next
}

function commit(value: number) {
  const next = clamp(value)
  emit('update:modelValue', next)
  emit('commit', next)
}

function onInput(e: Event) {
  const n = Number((e.target as HTMLInputElement).value)
  if (Number.isFinite(n)) emit('update:modelValue', n)
}

function onBlur(e: Event) {
  const n = Number((e.target as HTMLInputElement).value)
  commit(Number.isFinite(n) ? n : props.modelValue)
}

function onWheel(e: WheelEvent) {
  // 未聚焦时把滚轮让给面板滚动，避免「只是滚动页面却改了参数」
  if (document.activeElement !== e.currentTarget) return
  e.preventDefault()
  const step = props.wheelStep * (e.ctrlKey ? 10 : 1)
  commit(props.modelValue + (e.deltaY < 0 ? step : -step))
}
</script>

<template>
  <div class="number-field">
    <span v-if="label" class="field-label">{{ label }}</span>
    <div class="number-row">
      <input
        class="control"
        type="number"
        :aria-label="label"
        :value="displayValue"
        :min="Number.isFinite(min) ? min : undefined"
        :max="Number.isFinite(max) ? max : undefined"
        :step="step"
        @input="onInput"
        @blur="onBlur"
        @wheel="onWheel"
      >
      <span v-if="suffix" class="suffix">{{ suffix }}</span>
      <slot name="action"></slot>
    </div>
  </div>
</template>

<style scoped>
.number-field {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.number-row {
  display: flex;
  align-items: center;
  gap: 6px;
}

.number-row .control {
  flex: 1;
  min-width: 0;
  margin-bottom: 0;
}

.suffix {
  flex: none;
  color: var(--muted);
  font-size: 0.72rem;
}
</style>
