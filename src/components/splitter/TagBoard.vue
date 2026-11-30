<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useSplitterContext } from '@/composables/splitterContext'
import { useI18n } from '@/i18n'

const { t } = useI18n()
const { tags, preview, exporter } = useSplitterContext()
const {
  editingIndex,
  editValue,
  draggingIndex,
  dropIndex,
  tagItems,
  selectedIndices,
  exportScope,
  toggleSelection,
  clearSelection,
  deleteSelectedTags,
  addSampleTags,
  onTagClick,
  onContainerClick,
  onDragStart,
  onDragEnd,
  onDragOver,
  onDragLeave,
  onDrop,
  startEdit,
  saveEdit,
  cancelEdit
} = tags
const { saving: exporting, saveToFolder } = exporter

const editInput = ref<HTMLInputElement | HTMLInputElement[] | null>(null)
const tagsEl = ref<HTMLElement | null>(null)
const focusIndex = ref(0)
const selectedCount = computed(() => selectedIndices.size)
const overflowSet = computed(() => new Set(preview.overflowIndices.value))

function exportSelected() {
  if (selectedCount.value === 0 || exporting.value) return
  exportScope.value = 'selected'
  void saveToFolder()
}

watch(editingIndex, async index => {
  if (index < 0) return
  await nextTick()
  // 只在进入编辑时 focus/全选一次；函数 ref 会在每次渲染时重复执行，导致每敲一个字就全选
  const target = Array.isArray(editInput.value) ? editInput.value[0] : editInput.value
  target?.focus()
  target?.select()
})

// 列表长度变化（删除 / 拆分）后把 roving tabindex 收回到有效范围内
watch(() => tagItems.value.length, length => {
  if (length === 0) focusIndex.value = 0
  else if (focusIndex.value >= length) focusIndex.value = length - 1
})

function focusAt(index: number) {
  nextTick(() => {
    tagsEl.value?.querySelector<HTMLElement>(`[data-tag-index="${index}"]`)?.focus()
  })
}

function moveFocus(index: number, delta: number) {
  const count = tagItems.value.length
  if (count === 0) return
  const next = (index + delta + count) % count
  focusIndex.value = next
  focusAt(next)
}

function onTagKeydown(index: number, e: KeyboardEvent) {
  if (e.isComposing) return
  if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
    e.preventDefault()
    e.stopPropagation()
    moveFocus(index, 1)
  } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
    e.preventDefault()
    e.stopPropagation()
    moveFocus(index, -1)
  } else if (e.key === 'Home') {
    e.preventDefault()
    e.stopPropagation()
    focusIndex.value = 0
    focusAt(0)
  } else if (e.key === 'End') {
    e.preventDefault()
    e.stopPropagation()
    const last = tagItems.value.length - 1
    focusIndex.value = last
    focusAt(last)
  }
}

function onTagDragOver(index: number, e: DragEvent) {
  onDragOver(index, e)
  // 拖到列表上下边缘时自动滚动，长列表也能拖到目标位置
  const el = tagsEl.value
  if (!el) return
  const rect = el.getBoundingClientRect()
  const edge = 28
  if (e.clientY < rect.top + edge) el.scrollTop -= 14
  else if (e.clientY > rect.bottom - edge) el.scrollTop += 14
}

function finishEdit(index: number, save: boolean) {
  if (save) saveEdit()
  else cancelEdit()
  // Enter / Esc 后把焦点还给标签，键盘操作可以继续
  focusIndex.value = index
  focusAt(index)
}
</script>

<template>
  <div class="tag-board">
    <div class="selection-slot" :class="{ open: selectedCount > 0 }">
      <div class="selection-inner">
        <div
          class="selection-bar"
          :inert="selectedCount === 0"
          :aria-hidden="selectedCount === 0"
        >
          <span class="selection-count">{{ t('splitter.selectedCount', { count: selectedCount }) }}</span>
          <div class="selection-actions">
            <button
              type="button"
              class="mini-action primary"
              :disabled="exporting || selectedCount === 0"
              :title="t('splitter.exportSelected', { count: selectedCount })"
              @click="exportSelected"
            >
              {{ t('splitter.exportSelectedShort') }}
            </button>
            <button type="button" class="mini-action" :disabled="selectedCount === 0" @click="deleteSelectedTags">
              {{ t('splitter.deleteSelected') }}
            </button>
            <button type="button" class="mini-action subtle" :disabled="selectedCount === 0" @click="clearSelection">
              {{ t('splitter.clearSelection') }}
            </button>
          </div>
        </div>
      </div>
    </div>

    <div
      ref="tagsEl"
      class="tags-area"
      role="listbox"
      aria-multiselectable="true"
      @click="onContainerClick"
    >
      <div v-if="tagItems.length === 0" class="placeholder">
        <span>{{ t('splitter.noText') }}</span>
        <button type="button" class="sample-btn" @click="addSampleTags">
          {{ t('splitter.loadSample') }}
        </button>
      </div>
      <template v-for="item in tagItems" :key="item.id">
        <div
          v-if="editingIndex !== item.index"
          class="tag"
          :class="{
            selected: item.selected,
            dragging: draggingIndex === item.index,
            'drop-before': dropIndex === item.index && draggingIndex !== null && draggingIndex > item.index,
            'drop-after': dropIndex === item.index && draggingIndex !== null && draggingIndex < item.index
          }"
          role="option"
          :tabindex="focusIndex === item.index ? 0 : -1"
          :aria-selected="item.selected"
          :title="item.selected ? `${item.tag} · ${t('splitter.editTagHint')}` : item.tag"
          :data-tag-index="item.index"
          draggable="true"
          @focus="focusIndex = item.index"
          @dragstart="onDragStart(item.index, $event)"
          @dragend="onDragEnd"
          @dragover="onTagDragOver(item.index, $event)"
          @dragleave="onDragLeave(item.index)"
          @drop="onDrop(item.index, $event)"
          @click="onTagClick(item.index, $event)"
          @dblclick="startEdit(item.index)"
          @contextmenu.prevent="onTagClick(item.index, $event)"
          @keydown="onTagKeydown(item.index, $event)"
          @keydown.space.prevent.stop="toggleSelection(item.index)"
          @keydown.enter.prevent.stop="startEdit(item.index)"
        >
          <span class="tag-text">{{ item.tag }}</span>
          <span
            v-if="overflowSet.has(item.index)"
            class="tag-overflow"
            :title="t('splitter.tagOverflow')"
            :aria-label="t('splitter.tagOverflow')"
          >!</span>
        </div>
        <input
          v-else
          ref="editInput"
          v-model="editValue"
          class="edit-input"
          :aria-label="t('splitter.editTag')"
          @blur="saveEdit"
          @keydown.enter.prevent.stop="finishEdit(item.index, true)"
          @keydown.esc.prevent.stop="finishEdit(item.index, false)"
        >
      </template>
    </div>
  </div>
</template>

<style scoped>
.tag-board {
  display: flex;
  flex: 1 1 160px;
  flex-direction: column;
  gap: 6px;
  min-height: 140px;
}

.selection-slot {
  display: grid;
  grid-template-rows: 0fr;
  opacity: 0;
  transition: grid-template-rows 0.18s ease, opacity 0.18s ease;
}

.selection-slot.open {
  grid-template-rows: 1fr;
  opacity: 1;
}

.selection-slot:not(.open) {
  pointer-events: none;
}

.selection-inner {
  min-height: 0;
  overflow: hidden;
}

.selection-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px 8px;
  padding: 4px 8px;
  border: 1px solid var(--accent);
  border-radius: var(--radius-sm);
  background: var(--accent-soft);
  font-size: 0.76rem;
}

.selection-count {
  color: var(--accent);
  font-weight: 600;
  white-space: nowrap;
}

.selection-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  justify-content: flex-end;
}

.mini-action {
  padding: 3px 7px;
  border: 1px solid transparent;
  border-radius: 4px;
  background: transparent;
  color: var(--accent);
  font-size: 0.76rem;
  cursor: pointer;
}

.mini-action:hover:not(:disabled) {
  border-color: var(--accent);
  background: var(--surface);
}

.mini-action.primary {
  border-color: var(--accent);
  background: var(--accent);
  color: var(--accent-contrast);
}

.mini-action.primary:hover:not(:disabled) {
  background: transparent;
  color: var(--accent);
}

.mini-action:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.mini-action.subtle {
  color: var(--text-secondary);
}

.mini-action.subtle:hover:not(:disabled) {
  border-color: var(--border-strong);
  color: var(--text);
}

.tags-area {
  flex: 1;
  min-height: 120px;
  max-height: 420px;
  overflow-y: auto;
  border: 1px dashed var(--border-strong);
  border-radius: var(--radius-sm);
  padding: 8px;
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  align-content: flex-start;
}

.placeholder {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 8px;
  color: var(--muted);
  font-size: 0.85rem;
}

.sample-btn {
  padding: 4px 9px;
  border: 1px solid var(--accent);
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--accent);
  font-family: inherit;
  font-size: 0.78rem;
  cursor: pointer;
}

.sample-btn:hover {
  background: var(--accent);
  color: var(--accent-contrast);
}

.tag {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  max-width: 100%;
  padding: 4px 8px;
  background: var(--accent-soft);
  border: 1px solid var(--accent);
  color: var(--accent);
  border-radius: var(--radius-sm);
  cursor: pointer;
  font-size: 0.86rem;
  user-select: none;
}

.tag:hover {
  border-color: var(--accent);
  background: var(--surface-2);
}

.tag.selected {
  background: var(--accent);
  color: var(--accent-contrast);
}

.tag.selected:hover {
  background: var(--accent);
  filter: brightness(1.06);
}

.tag-overflow {
  flex: none;
  width: 13px;
  height: 13px;
  border-radius: 50%;
  background: var(--danger);
  color: var(--danger-contrast);
  font-size: 9px;
  font-weight: 700;
  line-height: 13px;
  text-align: center;
}

.tag:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

.tag.selected:focus-visible {
  outline-color: var(--accent-contrast);
}

.tag.dragging {
  opacity: 0.5;
}

.tag.drop-before::before,
.tag.drop-after::after {
  content: '';
  position: absolute;
  z-index: 1;
  top: -2px;
  bottom: -2px;
  width: 2px;
  border-radius: 1px;
  background: var(--accent);
}

.tag.drop-before::before {
  left: -4px;
}

.tag.drop-after::after {
  right: -4px;
}

.tag-text {
  max-width: 220px;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.edit-input {
  width: 220px;
  max-width: 100%;
  padding: 4px 8px;
  border: 2px solid var(--accent);
  border-radius: var(--radius-sm);
  background: var(--surface);
  color: var(--text);
  font-size: 0.86rem;
}
</style>
