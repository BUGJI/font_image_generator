<script setup lang="ts">
import { computed } from 'vue'
import SegmentedControl from '@/components/fields/SegmentedControl.vue'
import TagBoard from './TagBoard.vue'
import { useSplitterContext } from '@/composables/splitterContext'
import { useSettings } from '@/composables/useSettings'
import { useI18n } from '@/i18n'
import { partitionNewTexts, splitText } from '@/lib/split'

const { t, locale } = useI18n()
const { tags, exporter } = useSplitterContext()
const saving = exporter.saving
const {
  text,
  tagTexts,
  canUndo,
  canRedo,
  editingIndex,
  undo,
  redo,
  addSplitTag,
  clearAllTags,
  splitBy,
  handleTextKeydown
} = tags
const { splitMode, ignorePunctuation, dedupeMode } = useSettings()

const modeOptions = computed(() => [
  { value: 'char', label: t('splitter.modeChar'), title: `${t('splitter.modeChar')} (Alt+1)` },
  { value: 'word', label: t('splitter.modeWord'), title: `${t('splitter.modeWord')} (Alt+2)` },
  { value: 'line', label: t('splitter.modeLine'), title: `${t('splitter.modeLine')} (Alt+3)` }
])

const splitShortcut = computed(() => {
  if (splitMode.value === 'word') return 'Alt+2'
  if (splitMode.value === 'line') return 'Alt+3'
  return 'Alt+1'
})

const preview = computed(() => {
  const parts = splitText(text.value, splitMode.value, locale.value, {
    ignorePunctuation: ignorePunctuation.value
  })
  const { newTags, skipped } = partitionNewTexts(
    parts,
    tagTexts.value,
    dedupeMode.value,
    locale.value
  )
  return {
    added: newTags.length,
    skipped
  }
})

function doSplit() {
  void splitBy(splitMode.value)
}
</script>

<template>
  <div
    class="pane pane-text"
    :class="{ 'is-locked': saving }"
    :inert="saving"
    :aria-busy="saving"
  >
    <div class="panel-head">
      <h3>{{ t('splitter.inputText') }}</h3>
      <div class="history-actions">
        <button
          class="icon-mini"
          :title="t('splitter.undo')"
          :aria-label="t('splitter.undo')"
          :disabled="!canUndo"
          @click="undo"
        >
          <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M6.5 3.5 3 7l3.5 3.5"></path>
            <path d="M3 7h6.5a4 4 0 0 1 0 8H6"></path>
          </svg>
        </button>
        <button
          class="icon-mini"
          :title="t('splitter.redo')"
          :aria-label="t('splitter.redo')"
          :disabled="!canRedo"
          @click="redo"
        >
          <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M9.5 3.5 13 7l-3.5 3.5"></path>
            <path d="M13 7H6.5a4 4 0 0 0 0 8H10"></path>
          </svg>
        </button>
      </div>
    </div>

    <textarea
      v-model="text"
      rows="6"
      :placeholder="t('splitter.inputPlaceholder')"
      @keydown="handleTextKeydown"
    ></textarea>

    <div class="btn-row">
      <button class="btn primary" title="Ctrl+Enter" :disabled="!text.trim()" @click="addSplitTag">{{ t('splitter.add') }}</button>
      <button class="btn danger" :disabled="tagTexts.length === 0" @click="clearAllTags">{{ t('splitter.clear') }}</button>
    </div>

    <div class="split-row">
      <SegmentedControl
        v-model="splitMode"
        class="split-modes"
        :options="modeOptions"
      />
      <button
        class="btn split-btn"
        :disabled="preview.added === 0"
        :title="t('splitter.splitHint', { shortcut: splitShortcut })"
        @click="doSplit"
      >
        {{ t('splitter.split') }}
      </button>
    </div>

    <div class="split-preview">
      <template v-if="text.trim()">
        <span v-if="preview.added === 0" class="preview-empty">{{ t('splitter.splitPreviewNone') }}</span>
        <span v-else-if="preview.skipped > 0">
          {{ t('splitter.splitPreviewSkipped', { count: preview.added, skipped: preview.skipped }) }}
        </span>
        <span v-else>{{ t('splitter.splitPreview', { count: preview.added }) }}</span>
      </template>
      <div class="split-options">
        <label class="split-option">
          <span>{{ t('splitter.dedupe') }}</span>
          <select v-model="dedupeMode" class="mini-select">
            <option value="strict">{{ t('settings.dedupe.strict') }}</option>
            <option value="ignoreCase">{{ t('settings.dedupe.ignoreCase') }}</option>
            <option value="none">{{ t('settings.dedupe.none') }}</option>
          </select>
        </label>
        <label class="split-option">
          <input v-model="ignorePunctuation" type="checkbox">
          <span>{{ t('splitter.ignorePunctuation') }}</span>
        </label>
      </div>
    </div>

    <TagBoard />

    <p class="hint">
      <template v-if="editingIndex >= 0">{{ t('splitter.hint.editing') }}</template>
      <template v-else-if="tagTexts.length > 0">
        {{ t('splitter.hint.tags', { count: tagTexts.length }) }}
      </template>
      <template v-else>{{ t('splitter.hint.empty') }}</template>
    </p>
  </div>
</template>

<style scoped>
.pane-text.is-locked {
  opacity: 0.68;
}

.panel-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 10px;
}

.panel-head h3 {
  margin: 0;
  color: var(--accent);
  font-size: 0.95rem;
}

.history-actions {
  display: flex;
  gap: 2px;
}

.icon-mini {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  padding: 0;
  border: 1px solid transparent;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--text-secondary);
  font-size: 0.9rem;
  line-height: 1;
  cursor: pointer;
}

.icon-mini:hover:not(:disabled) {
  border-color: var(--border-strong);
  background: var(--surface-2);
  color: var(--text);
}

.icon-mini:disabled {
  opacity: 0.3;
  cursor: not-allowed;
}

.split-row {
  display: flex;
  align-items: stretch;
  gap: 6px;
  margin-bottom: 6px;
}

.split-modes {
  flex: 1;
  min-width: 0;
}

.split-btn {
  flex: none;
  min-width: 64px;
  padding: 5px 10px;
}

.split-preview {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 6px;
  min-height: 20px;
  margin-bottom: 10px;
  color: var(--muted);
  font-size: 0.76rem;
}

.preview-empty {
  color: var(--warning);
}

.split-options {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
}

.split-option {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  cursor: pointer;
  white-space: nowrap;
}

.split-option input {
  accent-color: var(--accent);
}

.mini-select {
  padding: 2px 4px;
  border: 1px solid var(--border-strong);
  border-radius: 4px;
  background: var(--surface);
  color: var(--text);
  font-size: 0.76rem;
}
</style>
