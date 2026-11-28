<script setup lang="ts">
interface SegmentOption {
  value: string
  label: string
  title?: string
  disabled?: boolean
}

const props = defineProps<{
  modelValue: string
  options: SegmentOption[]
  label?: string
}>()

const emit = defineEmits<{
  (e: 'update:modelValue', value: string): void
}>()

function onKeydown(e: KeyboardEvent, index: number) {
  if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
  e.preventDefault()
  const buttons = Array.from(
    (e.currentTarget as HTMLElement | null)?.parentElement?.querySelectorAll<HTMLButtonElement>('.segment') ?? []
  )
  if (buttons.length === 0) return
  const dir = e.key === 'ArrowRight' ? 1 : -1
  let next = index
  for (let i = 0; i < buttons.length; i++) {
    next = (next + dir + buttons.length) % buttons.length
    if (!buttons[next].disabled) break
  }
  const option = props.options[next]
  if (!option || option.disabled) return
  buttons[next]?.focus()
  emit('update:modelValue', option.value)
}
</script>

<template>
  <div class="segmented-field">
    <span v-if="label" class="field-label">{{ label }}</span>
    <div class="segmented" role="group" :aria-label="label">
      <button
        v-for="(option, index) in options"
        :key="option.value"
        type="button"
        class="segment"
        :class="{ active: modelValue === option.value }"
        :title="option.title ?? option.label"
        :aria-pressed="modelValue === option.value"
        :disabled="option.disabled"
        @click="emit('update:modelValue', option.value)"
        @keydown="onKeydown($event, index)"
      >
        {{ option.label }}
      </button>
    </div>
  </div>
</template>

<style scoped>
.segmented-field {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.segmented {
  display: flex;
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-sm);
  overflow: hidden;
}

.segment {
  flex: 1;
  padding: 5px 4px;
  border: none;
  border-right: 1px solid var(--border);
  background: var(--surface);
  color: var(--text-secondary);
  font-size: 0.76rem;
  cursor: pointer;
}

.segment:last-child {
  border-right: none;
}

.segment:hover:not(:disabled) {
  background: var(--surface-2);
  color: var(--text);
}

/* 父容器 overflow:hidden 会裁掉默认外描边，改为内描边保证键盘焦点可见 */
.segment:focus-visible {
  position: relative;
  z-index: 1;
  outline: 2px solid var(--accent);
  outline-offset: -2px;
}

.segment.active:focus-visible {
  outline-color: var(--accent-contrast);
}

.segment:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.segment.active {
  background: var(--accent);
  color: var(--accent-contrast);
}
</style>
