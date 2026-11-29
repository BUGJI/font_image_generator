<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import AppearanceOptions from './AppearanceOptions.vue'
import CanvasOptions from './CanvasOptions.vue'
import PanelTabs from './PanelTabs.vue'
import TypographyOptions from './TypographyOptions.vue'
import { INSPECTOR_TABS, type InspectorTab } from './inspectorTabs'
import { useSplitterContext } from '@/composables/splitterContext'
import { useI18n } from '@/i18n'

const props = withDefaults(defineProps<{
  activeTab?: InspectorTab
  embedded?: boolean
}>(), {
  activeTab: 'font',
  embedded: false
})

const emit = defineEmits<{
  'update:activeTab': [value: InspectorTab]
}>()

const { t } = useI18n()
const { exporter } = useSplitterContext()
const saving = exporter.saving
const body = ref<HTMLElement | null>(null)

const tabs = computed(() => INSPECTOR_TABS.map(tab => ({
  key: tab.key,
  label: t(tab.labelKey)
})))

watch(() => props.activeTab, () => {
  if (!props.embedded) body.value?.scrollTo({ top: 0 })
})

function onTabChange(value: string) {
  emit('update:activeTab', value as InspectorTab)
}
</script>

<template>
  <div
    class="pane pane-inspector"
    :class="{ embedded }"
    :inert="saving"
    :aria-busy="saving"
  >
    <div v-if="!embedded" class="inspector-tabs-wrap">
      <PanelTabs
        :model-value="activeTab"
        :items="tabs"
        :aria-label="t('splitter.tabOptions')"
        @update:model-value="onTabChange"
      />
    </div>

    <p v-if="saving" class="export-lock" role="status">
      {{ t('splitter.exportLocked') }}
    </p>

    <div ref="body" class="inspector-body">
      <div
        v-show="activeTab === 'font'"
        id="inspector-panel-font"
        class="inspector-section"
        role="tabpanel"
        :aria-label="t('splitter.inspector.font')"
      >
        <TypographyOptions />
      </div>

      <div
        v-show="activeTab === 'appearance'"
        id="inspector-panel-appearance"
        class="inspector-section"
        role="tabpanel"
        :aria-label="t('splitter.inspector.appearance')"
      >
        <AppearanceOptions />
      </div>

      <div
        v-show="activeTab === 'canvas'"
        id="inspector-panel-canvas"
        class="inspector-section"
        role="tabpanel"
        :aria-label="t('splitter.inspector.canvas')"
      >
        <CanvasOptions />
      </div>
    </div>
  </div>
</template>

<style scoped>
.pane-inspector {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
  background: var(--surface);
}

.inspector-tabs-wrap {
  flex: none;
  padding: 8px 12px;
  border-bottom: 1px solid var(--border);
}

.export-lock {
  flex: none;
  padding: 6px 12px;
  border-bottom: 1px solid var(--border);
  background: var(--warning-soft);
  color: var(--warning);
  font-size: 0.72rem;
  line-height: 1.4;
}

.inspector-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 16px;
}

.pane-inspector.embedded {
  display: block;
  overflow: visible;
  border: none;
}

.pane-inspector.embedded .inspector-body {
  overflow: visible;
  padding: 16px;
}

.inspector-section {
  min-width: 0;
}
</style>
