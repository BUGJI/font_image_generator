<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import SegmentedControl from '@/components/fields/SegmentedControl.vue'
import { useI18n } from '@/i18n'

interface ExportProgress {
  percent: number
  text: string
}

type ExportScope = 'all' | 'selected'

const props = defineProps<{
  count: number
  selectedCount: number
  scope: ExportScope
  format: string
  width: number
  height: number
  saving: boolean
  canCancel: boolean
  canceling: boolean
  progress: ExportProgress | null
}>()

const emit = defineEmits<{
  (e: 'update:scope', value: ExportScope): void
  (e: 'save-folder'): void
  (e: 'save-zip'): void
  (e: 'copy'): void
  (e: 'cancel'): void
}>()

const { t } = useI18n()
const menuOpen = ref(false)
const caretButton = ref<HTMLButtonElement | null>(null)
const menuEl = ref<HTMLElement | null>(null)

const formatLabel = computed(() => {
  if (props.format === 'image/jpeg') return 'JPG'
  if (props.format === 'image/webp') return 'WEBP'
  return 'PNG'
})

const scopeOptions = computed(() => [
  { value: 'all', label: t('splitter.exportScopeAll') },
  {
    value: 'selected',
    label: t('splitter.exportScopeSelected', { count: props.selectedCount }),
    disabled: props.selectedCount === 0
  }
])

watch(() => props.saving, saving => {
  if (saving) closeMenu()
})

// 选择被清空时退回「全部」，与 useSplitterTags 里的兜底保持一致
watch(() => props.selectedCount, count => {
  if (count === 0 && props.scope === 'selected') emit('update:scope', 'all')
})

function setScope(value: string) {
  if (value === 'all' || value === 'selected') emit('update:scope', value)
}

async function openMenu() {
  menuOpen.value = true
  await nextTick()
  menuEl.value?.querySelector<HTMLButtonElement>('.menu-item:not(:disabled)')?.focus()
}

function closeMenu(restoreFocus = false) {
  if (!menuOpen.value) return
  menuOpen.value = false
  if (restoreFocus) void nextTick(() => caretButton.value?.focus())
}

function toggleMenu() {
  if (menuOpen.value) closeMenu(true)
  else void openMenu()
}

function choose(action: 'save-zip' | 'copy') {
  closeMenu(true)
  if (action === 'save-zip') emit('save-zip')
  else emit('copy')
}

function enabledMenuItems() {
  return Array.from(
    menuEl.value?.querySelectorAll<HTMLButtonElement>('.menu-item:not(:disabled)') ?? []
  )
}

function onMenuKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape') {
    e.preventDefault()
    closeMenu(true)
    return
  }
  if (e.key === 'Tab') {
    e.preventDefault()
    closeMenu(true)
    return
  }
  const items = enabledMenuItems()
  if (items.length === 0) return
  const index = items.indexOf(document.activeElement as HTMLButtonElement)
  if (e.key === 'ArrowDown') {
    e.preventDefault()
    items[(index + 1) % items.length]?.focus()
  } else if (e.key === 'ArrowUp') {
    e.preventDefault()
    items[(index - 1 + items.length) % items.length]?.focus()
  } else if (e.key === 'Home') {
    e.preventDefault()
    items[0]?.focus()
  } else if (e.key === 'End') {
    e.preventDefault()
    items[items.length - 1]?.focus()
  }
}

function onDocumentKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape') closeMenu()
}

onMounted(() => document.addEventListener('keydown', onDocumentKeydown))
onUnmounted(() => document.removeEventListener('keydown', onDocumentKeydown))
</script>

<template>
  <footer class="export-bar">
    <div class="export-info">
      <template v-if="progress">
        <div class="progress-track" role="progressbar" :aria-valuenow="progress.percent" aria-valuemin="0" aria-valuemax="100">
          <div class="progress-fill" :style="{ width: `${progress.percent}%` }"></div>
        </div>
        <p class="progress-text">{{ progress.text }}</p>
      </template>
      <template v-else>
        <p class="summary">
          {{ t('splitter.exportSummary', { count, format: formatLabel, width, height }) }}
        </p>
        <p v-if="saving" class="status muted">{{ t('status.preparing') }}</p>
      </template>
    </div>

    <div class="actions">
      <button
        v-if="saving && progress"
        class="btn ghost"
        :disabled="!canCancel || canceling"
        @click="emit('cancel')"
      >
        {{ canceling ? t('splitter.canceling') : t('splitter.cancelExport') }}
      </button>
      <template v-else-if="!saving">
        <SegmentedControl
          class="scope-control"
          :model-value="scope"
          :options="scopeOptions"
          @update:model-value="setScope"
        />
        <button
          class="btn icon-btn"
          :title="count === 0 ? t('status.addTextFirst') : t('splitter.copyImage')"
          :aria-label="t('splitter.copyImage')"
          :disabled="count === 0"
          @click="emit('copy')"
        >
          <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">
            <rect x="5" y="5" width="8" height="8" rx="1.5"></rect>
            <path d="M11 5V3.5A1.5 1.5 0 0 0 9.5 2h-6A1.5 1.5 0 0 0 2 3.5v6A1.5 1.5 0 0 0 3.5 11H5"></path>
          </svg>
        </button>
        <div class="primary-group">
          <button
            class="btn primary"
            :disabled="count === 0"
            :title="count === 0 ? t('status.addTextFirst') : undefined"
            @click="emit('save-folder')"
          >
            {{ t('splitter.saveToFolder') }}
          </button>
          <button
            ref="caretButton"
            class="btn caret"
            :title="t('splitter.moreSaveOptions')"
            :aria-label="t('splitter.moreSaveOptions')"
            aria-haspopup="menu"
            :aria-expanded="menuOpen"
            @click="toggleMenu"
          >
            <svg viewBox="0 0 10 10" width="10" height="10" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
              <path d="M1 3l4 4 4-4"></path>
            </svg>
          </button>
        </div>
      </template>
    </div>

    <div v-if="menuOpen" class="menu-backdrop" @click="closeMenu(true)"></div>
    <div
      v-if="menuOpen"
      ref="menuEl"
      class="menu"
      role="menu"
      @keydown="onMenuKeydown"
    >
      <button class="menu-item" role="menuitem" :disabled="count === 0" @click="choose('copy')">
        {{ t('splitter.copyImage') }}
      </button>
      <button class="menu-item" role="menuitem" :disabled="count === 0" @click="choose('save-zip')">
        {{ t('splitter.saveAsZip') }}
      </button>
    </div>
  </footer>
</template>

<style scoped>
.export-bar {
  position: relative;
  flex: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 16px;
  border-top: 1px solid var(--border);
  background: var(--surface);
}

.export-info {
  flex: 1;
  min-width: 0;
}

.summary {
  font-size: 0.85rem;
  color: var(--text);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.status {
  margin-top: 3px;
  font-size: 0.78rem;
  line-height: 1.5;
  word-break: break-word;
}

.status.muted {
  color: var(--muted);
}

.progress-track {
  height: 4px;
  border-radius: 999px;
  background: var(--border);
  overflow: hidden;
}

.progress-fill {
  height: 100%;
  border-radius: inherit;
  background: var(--accent);
  transition: width 0.15s ease;
}

.progress-text {
  margin-top: 6px;
  font-size: 0.78rem;
  color: var(--text-secondary);
  font-variant-numeric: tabular-nums;
}

.actions {
  display: flex;
  flex: none;
  align-items: center;
  gap: 8px;
  position: relative;
  z-index: 22;
}

.scope-control {
  width: auto;
  flex: none;
}

.scope-control :deep(.segment) {
  flex: none;
  padding: 5px 8px;
  white-space: nowrap;
}

.primary-group {
  display: flex;
  align-items: stretch;
}

.btn {
  height: 34px;
  padding: 0 14px;
  border: 1px solid var(--accent);
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--accent);
  font-size: 0.85rem;
  cursor: pointer;
  transition: background-color 0.15s ease, color 0.15s ease, filter 0.15s ease;
}

.btn:hover:not(:disabled) {
  background: var(--accent);
  color: var(--accent-contrast);
}

.btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.btn.primary {
  background: var(--accent);
  color: var(--accent-contrast);
  border-radius: var(--radius-sm) 0 0 var(--radius-sm);
}

.btn.primary:hover:not(:disabled) {
  filter: brightness(1.08);
}

.btn.ghost {
  border-color: var(--border-strong);
  color: var(--text-secondary);
}

.btn.ghost:hover:not(:disabled) {
  background: var(--surface-2);
  color: var(--text);
}

.btn.icon-btn {
  width: 34px;
  padding: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-color: var(--border-strong);
  color: var(--text-secondary);
}

.btn.icon-btn:hover:not(:disabled) {
  border-color: var(--accent);
  background: var(--accent-soft);
  color: var(--accent);
}

.btn.caret {
  width: 34px;
  padding: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-left: none;
  border-radius: 0 var(--radius-sm) var(--radius-sm) 0;
  background: var(--accent);
  color: var(--accent-contrast);
}

.btn.caret:hover:not(:disabled) {
  filter: brightness(1.08);
}

.menu-backdrop {
  position: fixed;
  inset: 0;
  z-index: 20;
}

.menu {
  position: absolute;
  right: 16px;
  bottom: calc(100% + 8px);
  z-index: 22;
  min-width: 180px;
  padding: 4px;
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  background: var(--surface);
  box-shadow: var(--shadow-md);
}

.menu-item {
  display: block;
  width: 100%;
  padding: 8px 12px;
  border: none;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--text);
  text-align: left;
  font-size: 0.85rem;
  cursor: pointer;
}

.menu-item:hover:not(:disabled),
.menu-item:focus-visible {
  background: var(--accent-soft);
  color: var(--accent);
}

.menu-item:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

@media (max-width: 899px) {
  .export-bar {
    gap: 8px;
    padding: 8px 10px;
  }

  .scope-control {
    width: auto;
  }

  .btn {
    padding: 0 10px;
    font-size: 0.8rem;
  }

  .btn.icon-btn,
  .btn.caret {
    width: 32px;
    padding: 0;
  }
}
</style>
