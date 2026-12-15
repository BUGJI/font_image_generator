<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import {
  autoUpdate,
  flip,
  offset,
  shift,
  size,
  useFloating
} from '@floating-ui/vue'
import { useVirtualizer } from '@tanstack/vue-virtual'
import { useSplitterContext } from '@/composables/splitterContext'
import { useI18n } from '@/i18n'
import { quoteFamily } from '@/lib/css'
import { fontReferenceLabel } from '@/lib/fontReference'
import { readStorage, removeStorage, writeStorage } from '@/lib/storage'

const RECENT_KEY = 'fontgen.recentFonts.v2'
const LEGACY_RECENT_KEY = 'fontgen.recentFonts.v1'
const RECENT_LIMIT = 5

const { t } = useI18n()
const { fonts } = useSplitterContext()
const {
  fonts: allFonts,
  fontFilter,
  selectedFontId,
  missingFontRef,
  fontLoading,
  fontStatus,
  fontItems,
  onFontSelect
} = fonts

const open = ref(false)
const reference = ref<HTMLElement | null>(null)
const floatingEl = ref<HTMLElement | null>(null)
const listEl = ref<HTMLElement | null>(null)
const searchInput = ref<HTMLInputElement | null>(null)
const activeIndex = ref(0)

const { floatingStyles } = useFloating(reference, floatingEl, {
  placement: 'bottom-start',
  whileElementsMounted: autoUpdate,
  middleware: [
    offset(6),
    flip({ padding: 8 }),
    shift({ padding: 8 }),
    size({
      padding: 8,
      apply({ rects, availableHeight, elements }) {
        elements.floating.style.width = `${Math.max(rects.reference.width, 280)}px`
        elements.floating.style.maxHeight = `${Math.max(240, availableHeight)}px`
      }
    })
  ]
})

const virtualizer = useVirtualizer(computed(() => ({
  count: fontItems.value.length,
  getScrollElement: () => listEl.value,
  estimateSize: () => 32,
  overscan: 8
})))

const virtualRows = computed(() => virtualizer.value.getVirtualItems())
const totalSize = computed(() => virtualizer.value.getTotalSize())
const visibleRows = computed(() => virtualRows.value.map(row => ({
  key: row.key,
  index: row.index,
  start: row.start,
  item: fontItems.value[row.index]
})))
const activeFont = computed(() => fontItems.value[activeIndex.value])

function parseRecent(raw: string | null): string[] {
  try {
    const parsed = JSON.parse(raw || '[]')
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === 'string')
      : []
  } catch {
    return []
  }
}

function loadRecent(): string[] {
  const current = parseRecent(readStorage(RECENT_KEY))
  if (current.length > 0 || readStorage(RECENT_KEY) !== null) return current
  // 旧版记录的是文件路径，迁移为 face 0 的稳定 id
  return parseRecent(readStorage(LEGACY_RECENT_KEY))
}

const recentIds = ref<string[]>(loadRecent())

function findFont(idOrLegacyPath: string) {
  return allFonts.value.find(font => font.id === idOrLegacyPath) ??
    allFonts.value.find(font => font.faceIndex === 0 && font.path === idOrLegacyPath)
}

function labelFor(font: SystemFontInfo) {
  const duplicate = allFonts.value.filter(item => item.name === font.name).length > 1
  return duplicate && font.styleName ? `${font.name} (${font.styleName})` : font.name
}

const currentLabel = computed(() => {
  if (missingFontRef.value) {
    return t('splitter.missingFontName', { name: fontReferenceLabel(missingFontRef.value) })
  }
  const font = allFonts.value.find(item => item.id === selectedFontId.value)
  return font ? labelFor(font) : t('splitter.defaultFont')
})

const recentItems = computed(() => recentIds.value
  .map(id => findFont(id))
  .filter((font): font is SystemFontInfo => Boolean(font))
  .map(font => ({ id: font.id, label: labelFor(font) })))

function rememberRecent(id: string) {
  if (!id) return
  recentIds.value = [id, ...recentIds.value.filter(item => item !== id)].slice(0, RECENT_LIMIT)
  writeStorage(RECENT_KEY, JSON.stringify(recentIds.value))
}

function clearRecent() {
  recentIds.value = []
  removeStorage(RECENT_KEY)
  removeStorage(LEGACY_RECENT_KEY)
}

async function openPicker() {
  open.value = true
  activeIndex.value = 0
  await nextTick()
  searchInput.value?.focus()
  searchInput.value?.select()
  if (listEl.value) listEl.value.scrollTop = 0
  virtualizer.value.measure()
  virtualizer.value.scrollToOffset(0)
}

function closePicker() {
  open.value = false
  // 关闭后把焦点还给触发按钮，避免焦点停在已隐藏的搜索框里
  void nextTick(() => reference.value?.focus())
}

function togglePicker() {
  if (open.value) closePicker()
  else void openPicker()
}

function choose(id: string) {
  selectedFontId.value = id
  closePicker()
  if (id) rememberRecent(id)
  void onFontSelect()
}

function clearSearch() {
  fontFilter.value = ''
  searchInput.value?.focus()
}

function moveActive(delta: number) {
  const count = fontItems.value.length
  if (count === 0) return
  activeIndex.value = (activeIndex.value + delta + count) % count
  virtualizer.value.scrollToIndex(activeIndex.value, { align: 'auto' })
}

function onSearchKeydown(e: KeyboardEvent) {
  if (e.key === 'ArrowDown') {
    e.preventDefault()
    moveActive(1)
  } else if (e.key === 'ArrowUp') {
    e.preventDefault()
    moveActive(-1)
  } else if (e.key === 'Enter') {
    e.preventDefault()
    const font = fontItems.value[activeIndex.value]
    if (font) choose(font.id)
  } else if (e.key === 'Escape') {
    e.preventDefault()
    closePicker()
  }
}

watch(fontFilter, () => {
  activeIndex.value = 0
  virtualizer.value.scrollToOffset(0)
})

watch(open, value => {
  if (!value) return
  const selected = fontItems.value.findIndex(font => font.id === selectedFontId.value)
  if (selected >= 0) {
    activeIndex.value = selected
    nextTick(() => virtualizer.value.scrollToIndex(selected, { align: 'auto' }))
  }
})
</script>

<template>
  <div class="font-picker">
    <button
      ref="reference"
      type="button"
      class="font-trigger"
      :class="{ missing: missingFontRef }"
      aria-haspopup="listbox"
      :aria-expanded="open"
      @click="togglePicker"
    >
      <span class="trigger-text">{{ currentLabel }}</span>
      <span class="trigger-count">{{ fontLoading ? '…' : allFonts.length }}</span>
      <svg viewBox="0 0 10 10" width="10" height="10" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
        <path d="M1 3l4 4 4-4"></path>
      </svg>
    </button>
    <div v-if="missingFontRef" class="font-missing" role="alert">
      <p>{{ t('splitter.missingFont', { name: fontReferenceLabel(missingFontRef) }) }}</p>
      <button type="button" class="font-replace" @click="openPicker">
        {{ t('splitter.replaceFont') }}
      </button>
    </div>
    <p v-if="fontLoading" class="hint">{{ t('splitter.loading') }}</p>
    <p v-else-if="fontStatus" class="hint">{{ fontStatus }}</p>
  </div>

  <Teleport to="body">
    <div v-show="open" class="font-backdrop" @click="closePicker"></div>
    <div
      v-show="open"
      ref="floatingEl"
      class="font-popover"
      :style="floatingStyles"
      role="dialog"
      :aria-label="t('splitter.systemFonts')"
      @keydown.esc.prevent.stop="closePicker"
    >
      <div class="font-search-wrap">
        <input
          ref="searchInput"
          v-model="fontFilter"
          class="control font-search"
          :placeholder="t('splitter.searchFonts')"
          :aria-label="t('splitter.searchFonts')"
          @keydown="onSearchKeydown"
        >
        <button
          v-if="fontFilter"
          type="button"
          class="search-clear"
          :title="t('splitter.clearSearch')"
          :aria-label="t('splitter.clearSearch')"
          @click="clearSearch"
        >×</button>
      </div>

      <template v-if="!fontFilter.trim() && recentItems.length > 0">
        <div class="recent-head">
          <p class="section-label">{{ t('splitter.recentFonts') }}</p>
          <button type="button" class="recent-clear" @click="clearRecent">
            {{ t('splitter.clearRecentFonts') }}
          </button>
        </div>
        <button
          v-for="recent in recentItems"
          :key="recent.id"
          type="button"
          class="font-recent"
          @click="choose(recent.id)"
        >
          {{ recent.label }}
        </button>
      </template>

      <button
        type="button"
        class="font-default"
        :class="{ selected: selectedFontId === '' }"
        @click="choose('')"
      >
        {{ t('splitter.defaultFont') }}
      </button>

      <div v-if="activeFont" class="font-specimen">
        <span
          class="specimen-sample"
          :style="{ fontFamily: quoteFamily(activeFont.familyName) }"
        >{{ t('splitter.fontSpecimen') }}</span>
        <span class="specimen-name">{{ activeFont.label }}</span>
      </div>

      <div ref="listEl" class="font-list" role="listbox" :aria-busy="fontLoading">
        <div v-if="fontLoading && fontItems.length === 0" class="font-loading" role="status">
          <span class="spinner" aria-hidden="true"></span>
          {{ t('splitter.loading') }}
        </div>
        <p v-else-if="fontItems.length === 0" class="font-empty">
          {{ fontFilter.trim() ? t('splitter.noFonts') : t('splitter.noSystemFonts') }}
        </p>
        <div class="font-spacer" :style="{ height: `${totalSize}px` }">
          <button
            v-for="row in visibleRows"
            :key="row.item.id"
            type="button"
            class="font-option"
            :class="{ active: activeIndex === row.index, selected: selectedFontId === row.item.id }"
            :style="{ transform: `translateY(${row.start}px)` }"
            role="option"
            :aria-selected="selectedFontId === row.item.id"
            @click="choose(row.item.id)"
            @mouseenter="activeIndex = row.index"
          >
            <span class="option-name">{{ row.item.name }}</span>
            <span v-if="row.item.styleName" class="option-style">{{ row.item.styleName }}</span>
            <span
              class="option-sample"
              :style="{ fontFamily: quoteFamily(row.item.familyName) }"
              aria-hidden="true"
            >Aa</span>
          </button>
        </div>
      </div>

      <p class="popover-foot">{{ fontItems.length }} / {{ allFonts.length }}</p>
    </div>
  </Teleport>
</template>

<style scoped>
.font-picker {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.font-trigger {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 7px 10px;
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-sm);
  background: var(--surface);
  color: var(--text);
  font-size: 0.85rem;
  text-align: left;
  cursor: pointer;
}

.font-trigger:hover {
  border-color: var(--accent);
}

.font-trigger.missing {
  border-color: var(--warning);
  color: var(--warning);
}

.font-missing {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 8px 10px;
  border: 1px solid var(--warning);
  border-radius: var(--radius-sm);
  background: var(--warning-soft);
  color: var(--warning);
  font-size: 0.76rem;
  line-height: 1.45;
}

.font-replace {
  align-self: flex-start;
  padding: 3px 8px;
  border: 1px solid currentColor;
  border-radius: var(--radius-sm);
  background: transparent;
  color: inherit;
  font-family: inherit;
  font-size: 0.74rem;
  cursor: pointer;
}

.font-replace:hover {
  background: var(--warning);
  color: var(--surface);
}

.trigger-text {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.trigger-count {
  flex: none;
  color: var(--muted);
  font-size: 0.72rem;
  font-variant-numeric: tabular-nums;
}

.font-trigger svg {
  flex: none;
  color: var(--muted);
}

.font-backdrop {
  position: fixed;
  inset: 0;
  z-index: 60;
}

.font-popover {
  position: absolute;
  top: 0;
  left: 0;
  z-index: 61;
  display: flex;
  flex-direction: column;
  min-height: 240px;
  padding: 8px;
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  background: var(--surface);
  box-shadow: var(--shadow-lg);
}

.font-search-wrap {
  position: relative;
  display: flex;
  flex: none;
  margin-bottom: 6px;
}

.font-search {
  flex: 1;
  min-width: 0;
  padding-right: 28px;
}

.search-clear {
  position: absolute;
  top: 50%;
  right: 4px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  padding: 0;
  border: none;
  border-radius: 4px;
  background: transparent;
  color: var(--muted);
  font-size: 0.9rem;
  line-height: 1;
  transform: translateY(-50%);
  cursor: pointer;
}

.search-clear:hover {
  background: var(--surface-2);
  color: var(--text);
}

.section-label {
  padding: 4px 2px;
  color: var(--muted);
  font-size: 0.72rem;
}

.recent-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 4px 2px;
}

.recent-head .section-label {
  padding: 0;
}

.recent-clear {
  padding: 2px 4px;
  border: none;
  background: transparent;
  color: var(--muted);
  font-size: 0.7rem;
  cursor: pointer;
}

.recent-clear:hover {
  color: var(--text-secondary);
}

.font-recent,
.font-default,
.font-option {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  min-height: 32px;
  padding: 4px 8px;
  border: none;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--text);
  font-size: 0.82rem;
  text-align: left;
  cursor: pointer;
}

.font-recent:hover,
.font-default:hover,
.font-option:hover,
.font-option.active {
  background: var(--accent-soft);
  color: var(--accent);
}

.font-default {
  margin-bottom: 4px;
  border-bottom: 1px solid var(--border);
  border-radius: var(--radius-sm) var(--radius-sm) 0 0;
}

.font-specimen {
  flex: none;
  margin: 4px 0 6px;
  padding: 6px 8px;
  border-radius: var(--radius-sm);
  background: var(--surface-2);
  overflow: hidden;
}

.specimen-sample {
  display: block;
  overflow: hidden;
  color: var(--text);
  font-size: 1.35rem;
  line-height: 1.45;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.specimen-name {
  display: block;
  overflow: hidden;
  color: var(--muted);
  font-size: 0.72rem;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.font-empty {
  padding: 12px 8px;
  color: var(--muted);
  font-size: 0.8rem;
}

.font-loading {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 14px 8px;
  color: var(--text-secondary);
  font-size: 0.82rem;
}

.spinner {
  width: 14px;
  height: 14px;
  border: 2px solid var(--border-strong);
  border-top-color: var(--accent);
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}

.font-default.selected,
.font-option.selected {
  color: var(--accent);
  font-weight: 600;
}

.font-list {
  position: relative;
  flex: 1;
  min-height: 120px;
  overflow-y: auto;
  border-top: 1px solid var(--border);
}

.font-spacer {
  position: relative;
  width: 100%;
}

.font-option {
  position: absolute;
  top: 0;
  left: 0;
  height: 32px;
}

.option-name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.option-style {
  flex: none;
  color: var(--muted);
  font-size: 0.7rem;
}

.option-sample {
  flex: none;
  margin-left: 2px;
  color: var(--muted);
  font-size: 0.8rem;
}

.popover-foot {
  flex: none;
  padding-top: 4px;
  color: var(--muted);
  font-size: 0.7rem;
  text-align: right;
  font-variant-numeric: tabular-nums;
}
</style>
