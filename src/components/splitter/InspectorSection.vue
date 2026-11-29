<script setup lang="ts">
import { ref, watch } from 'vue'

const props = withDefaults(defineProps<{
  title: string
  collapsible?: boolean
  defaultOpen?: boolean
  storageKey?: string
  count?: number | string
}>(), {
  collapsible: false,
  defaultOpen: true,
  storageKey: ''
})

const STORAGE_PREFIX = 'fontgen.section.'

function readOpen() {
  if (!props.collapsible) return true
  if (props.storageKey) {
    try {
      const saved = localStorage.getItem(STORAGE_PREFIX + props.storageKey)
      if (saved === '0' || saved === '1') return saved === '1'
    } catch {
      /* 忽略存储不可用 */
    }
  }
  return props.defaultOpen
}

const open = ref(readOpen())

watch(open, value => {
  if (!props.collapsible || !props.storageKey) return
  try {
    localStorage.setItem(STORAGE_PREFIX + props.storageKey, value ? '1' : '0')
  } catch {
    /* 忽略存储配额或隐私模式错误 */
  }
})
</script>

<template>
  <section class="inspector-section-block">
    <header class="section-head">
      <button
        v-if="collapsible"
        type="button"
        class="section-toggle"
        :aria-expanded="open"
        @click="open = !open"
      >
        <span class="chevron" :class="{ open }" aria-hidden="true">▸</span>
        <span class="section-title">{{ title }}</span>
        <span v-if="count !== undefined" class="section-count">{{ count }}</span>
      </button>
      <div v-else class="section-title-wrap">
        <span class="section-title">{{ title }}</span>
        <span v-if="count !== undefined" class="section-count">{{ count }}</span>
      </div>
      <div class="section-actions">
        <slot name="actions" />
      </div>
    </header>
    <div v-show="!collapsible || open" class="section-body">
      <slot />
    </div>
  </section>
</template>

<style scoped>
.inspector-section-block {
  margin-bottom: 16px;
}

.inspector-section-block:last-child {
  margin-bottom: 0;
}

.section-head {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 24px;
  margin-bottom: 8px;
  padding-bottom: 4px;
  border-bottom: 1px solid var(--border);
}

.section-toggle,
.section-title-wrap {
  display: flex;
  align-items: center;
  gap: 6px;
  flex: 1;
  min-width: 0;
  padding: 0;
  border: none;
  background: transparent;
  color: var(--muted);
  font-size: 0.78rem;
  font-weight: 500;
  text-align: left;
}

.section-toggle {
  cursor: pointer;
}

.section-toggle:hover .section-title {
  color: var(--text-secondary);
}

.section-title {
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.section-count {
  flex: none;
  min-width: 18px;
  padding: 1px 5px;
  border-radius: 999px;
  background: var(--surface-2);
  color: var(--muted);
  font-size: 0.68rem;
  text-align: center;
  font-variant-numeric: tabular-nums;
}

.section-actions {
  position: relative;
  display: flex;
  flex: none;
  align-items: center;
  gap: 4px;
  margin-left: auto;
}

.chevron {
  flex: none;
  width: 10px;
  color: var(--muted);
  font-size: 0.72rem;
  line-height: 1;
  transition: transform 0.15s ease;
}

.chevron.open {
  transform: rotate(90deg);
}
</style>
