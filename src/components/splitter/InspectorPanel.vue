<script setup lang="ts">
import { ref, watch } from 'vue'
import CanvasOptions from './CanvasOptions.vue'
import TextOptions from './TextOptions.vue'
import FontPicker from './FontPicker.vue'
import { useSplitterContext } from '@/composables/splitterContext'
import { useI18n } from '@/i18n'

const { t } = useI18n()
const { exporter } = useSplitterContext()
const saving = exporter.saving
const activeTab = ref<'font' | 'canvas' | 'style'>('font')
const root = ref<HTMLElement | null>(null)

watch(activeTab, () => {
  root.value?.scrollTo({ top: 0 })
  const side = root.value?.closest('.side-left') as HTMLElement | null
  side?.scrollTo({ top: 0 })
})

const tabs = [
  { key: 'font' as const, labelKey: 'splitter.inspector.font' },
  { key: 'canvas' as const, labelKey: 'splitter.inspector.canvas' },
  { key: 'style' as const, labelKey: 'splitter.inspector.style' }
]
</script>

<template>
  <div ref="root" class="pane pane-inspector" :inert="saving" :aria-busy="saving">
    <div class="inspector-tabs" role="tablist">
      <button
        v-for="tab in tabs"
        :key="tab.key"
        class="inspector-tab"
        role="tab"
        :aria-selected="activeTab === tab.key"
        :class="{ active: activeTab === tab.key }"
        @click="activeTab = tab.key"
      >
        {{ t(tab.labelKey) }}
      </button>
    </div>

    <div v-show="activeTab === 'font'" class="inspector-section" role="tabpanel">
      <h3>{{ t('splitter.systemFonts') }}</h3>
      <FontPicker />
    </div>

    <div v-show="activeTab === 'canvas'" class="inspector-section" role="tabpanel">
      <CanvasOptions />
    </div>

    <div v-show="activeTab === 'style'" class="inspector-section" role="tabpanel">
      <TextOptions />
    </div>
  </div>
</template>

<style scoped>
.inspector-tabs {
  position: sticky;
  top: -16px;
  z-index: 3;
  display: flex;
  gap: 4px;
  margin: -16px -16px 12px;
  padding: 8px 12px;
  border-bottom: 1px solid var(--border);
  background: var(--surface);
}

.inspector-tab {
  flex: 1;
  padding: 5px 8px;
  border: 1px solid transparent;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--text-secondary);
  font-size: 0.8rem;
  cursor: pointer;
}

.inspector-tab:hover {
  background: var(--surface-2);
  color: var(--text);
}

.inspector-tab.active {
  background: var(--accent);
  color: var(--accent-contrast);
}

.inspector-section h3 {
  margin-bottom: 10px;
  color: var(--accent);
  font-size: 0.95rem;
}
</style>
