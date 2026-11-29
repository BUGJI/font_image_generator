<script setup lang="ts">
import { nextTick, ref } from 'vue'

interface TabItem {
  key: string
  label: string
}

const props = defineProps<{
  modelValue: string
  items: TabItem[]
  ariaLabel?: string
}>()

const emit = defineEmits<{
  'update:modelValue': [value: string]
}>()

const buttons = ref<HTMLButtonElement[]>([])

function select(key: string) {
  if (key !== props.modelValue) emit('update:modelValue', key)
}

function onKeydown(e: KeyboardEvent, index: number) {
  const count = props.items.length
  if (count === 0) return
  let next = index
  if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = (index + 1) % count
  else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = (index - 1 + count) % count
  else if (e.key === 'Home') next = 0
  else if (e.key === 'End') next = count - 1
  else return
  e.preventDefault()
  const item = props.items[next]
  if (!item) return
  select(item.key)
  void nextTick(() => buttons.value[next]?.focus())
}
</script>

<template>
  <div class="panel-tabs" role="tablist" :aria-label="ariaLabel">
    <button
      v-for="(item, index) in items"
      :key="item.key"
      ref="buttons"
      type="button"
      class="panel-tab"
      role="tab"
      :class="{ active: modelValue === item.key }"
      :aria-selected="modelValue === item.key"
      :tabindex="modelValue === item.key ? 0 : -1"
      @click="select(item.key)"
      @keydown="onKeydown($event, index)"
    >
      {{ item.label }}
    </button>
  </div>
</template>

<style scoped>
.panel-tabs {
  display: flex;
  gap: 4px;
  min-width: 0;
}

.panel-tab {
  flex: 1;
  min-width: 0;
  padding: 5px 8px;
  border: 1px solid transparent;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--text-secondary);
  font-size: 0.8rem;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  cursor: pointer;
}

.panel-tab:hover {
  background: var(--surface-2);
  color: var(--text);
}

.panel-tab.active {
  background: var(--accent);
  color: var(--accent-contrast);
}

.panel-tab:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 1px;
}
</style>
