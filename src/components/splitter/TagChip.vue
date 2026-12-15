<script setup lang="ts">
import { useI18n } from '@/i18n'

export interface TagChipItem {
  id: string
  tag: string
  index: number
  selected: boolean
}

const props = defineProps<{
  item: TagChipItem
  focusIndex: number
  overflow: boolean
  dragging: boolean
  dropBefore: boolean
  dropAfter: boolean
}>()

const emit = defineEmits<{
  (e: 'focus', index: number): void
  (e: 'dragstart', index: number, event: DragEvent): void
  (e: 'dragend'): void
  (e: 'dragover', index: number, event: DragEvent): void
  (e: 'dragleave', index: number): void
  (e: 'drop', index: number, event: DragEvent): void
  (e: 'click', index: number, event: MouseEvent): void
  (e: 'dblclick', index: number): void
  (e: 'contextmenu', index: number, event: MouseEvent): void
  (e: 'keydown', index: number, event: KeyboardEvent): void
  (e: 'toggle', index: number): void
  (e: 'edit', index: number): void
}>()

const { t } = useI18n()
</script>

<template>
  <div
    class="tag"
    :class="{
      selected: item.selected,
      dragging,
      'drop-before': dropBefore,
      'drop-after': dropAfter
    }"
    role="option"
    :tabindex="focusIndex === item.index ? 0 : -1"
    :aria-selected="item.selected"
    :aria-posinset="item.index + 1"
    :title="item.selected ? `${item.tag} · ${t('splitter.editTagHint')}` : item.tag"
    :data-tag-index="item.index"
    draggable="true"
    @focus="emit('focus', item.index)"
    @dragstart="emit('dragstart', item.index, $event)"
    @dragend="emit('dragend')"
    @dragover="emit('dragover', item.index, $event)"
    @dragleave="emit('dragleave', item.index)"
    @drop="emit('drop', item.index, $event)"
    @click="emit('click', item.index, $event)"
    @dblclick="emit('dblclick', item.index)"
    @contextmenu.prevent="emit('contextmenu', item.index, $event)"
    @keydown="emit('keydown', item.index, $event)"
    @keydown.space.prevent.stop="emit('toggle', item.index)"
    @keydown.enter.prevent.stop="emit('edit', item.index)"
  >
    <span class="tag-text">{{ item.tag }}</span>
    <span
      v-if="overflow"
      class="tag-overflow"
      :title="t('splitter.tagOverflow')"
      :aria-label="t('splitter.tagOverflow')"
    >!</span>
  </div>
</template>

<style scoped>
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
</style>
