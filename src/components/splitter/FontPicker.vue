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

const RECENT_KEY = 'fontgen.recentFonts.v1'
const RECENT_LIMIT = 5

const { t } = useI18n()
const { fonts } = useSplitterContext()
const {
  fonts: allFonts,
  fontFilter,
  selectedFontPath,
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

function loadRecent(): string[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]')
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === 'string')
      : []
  } catch {
    return []
  }
}

const recentPaths = ref<string[]>(loadRecent())

function labelFor(font: SystemFontInfo) {
  const duplicate = allFonts.value.filter(item => item.name === font.name).length > 1
  return duplicate && font.styleName ? `${font.name} (${font.styleName})` : font.name
}

const currentLabel = computed(() => {
  const font = allFonts.value.find(item => item.path === selectedFontPath.value)
  return font ? labelFor(font) : t('splitter.defaultFont')
})

const recentItems = computed(() => recentPaths.value
  .map(path => allFonts.value.find(font => font.path === path))
  .filter((font): font is SystemFontInfo => Boolean(font))
  .map(font => ({ path: font.path, label: labelFor(font) })))

function rememberRecent(path: string) {
  if (!path) return
  recentPaths.value = [path, ...recentPaths.value.filter(item => item !== path)].slice(0, RECENT_LIMIT)
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(recentPaths.value))
  } catch {
    /* 忽略存储配额或隐私模式错误 */
  }
}

function clearRecent() {
  recentPaths.value = []
  try {
    localStorage.removeItem(RECENT_KEY)
  } catch {
    /* 忽略存储配额或隐私模式错误 */
  }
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

function choose(path: string) {
  selectedFontPath.value = path
  closePicker()
  if (path) rememberRecent(path)
  void onFontSelect()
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
    if (font) choose(font.path)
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
  const selected = fontItems.value.findIndex(font => font.path === selectedFontPath.value)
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
      aria-haspopup="listbox"
      :aria-expanded="open"
      @click="togglePicker"
    >
      <span class="trigger-text">{{ currentLabel }}</span>
      <span class="trigger-count">{{ allFonts.length }}</span>
      <svg viewBox="0 0 10 10" width="10" height="10" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
        <path d="M1 3l4 4 4-4"></path>
      </svg>
    </button>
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
      <input
        ref="searchInput"
        v-model="fontFilter"
        class="control font-search"
        :placeholder="t('splitter.searchFonts')"
        :aria-label="t('splitter.searchFonts')"
        @keydown="onSearchKeydown"
      >

      <template v-if="!fontFilter.trim() && recentItems.length > 0">
        <div class="recent-head">
          <p class="section-label">{{ t('splitter.recentFonts') }}</p>
          <button type="button" class="recent-clear" @click="clearRecent">
            {{ t('splitter.clearRecentFonts') }}
          </button>
        </div>
        <button
          v-for="recent in recentItems"
          :key="recent.path"
          type="button"
          class="font-recent"
          @click="choose(recent.path)"
        >
          {{ recent.label }}
        </button>
      </template>

      <button
        type="button"
        class="font-default"
        :class="{ selected: selectedFontPath === '' }"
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

      <div ref="listEl" class="font-list" role="listbox">
        <p v-if="fontItems.length === 0" class="font-empty">{{ t('splitter.noFonts') }}</p>
        <div class="font-spacer" :style="{ height: `${totalSize}px` }">
          <button
            v-for="row in visibleRows"
            :key="row.item.path"
            type="button"
            class="font-option"
            :class="{ active: activeIndex === row.index, selected: selectedFontPath === row.item.path }"
            :style="{ transform: `translateY(${row.start}px)` }"
            role="option"
            :aria-selected="selectedFontPath === row.item.path"
            @click="choose(row.item.path)"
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

.font-search {
  flex: none;
  margin-bottom: 6px;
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
