<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref } from 'vue'
import EffectParams from './EffectParams.vue'
import InspectorSection from './InspectorSection.vue'
import { useSplitterContext } from '@/composables/splitterContext'
import { confirmAction } from '@/composables/useConfirm'
import { showToast } from '@/composables/useToast'
import {
  EFFECT_KINDS,
  EFFECT_LABEL_KEYS,
  GRADIENT_LABEL_KEYS,
  MAX_EFFECTS,
  PATTERN_LABEL_KEYS,
  effectHasColor,
  effectHasColorEnd,
  resolveEffects,
  type EffectConflictChannel,
  type EffectKind,
  type TextEffect
} from '@/lib/effects'
import { useI18n, type MessageKey } from '@/i18n'

const { t } = useI18n()
const { style } = useSplitterContext()
const {
  effects,
  effectConflicts,
  addEffect,
  removeEffect,
  moveEffect,
  duplicateEffect
} = style

const kinds = EFFECT_KINDS
const labels = EFFECT_LABEL_KEYS
const dragIndex = ref(-1)
// 默认全部收起；新添加 / 复制的效果自动展开，避免一屏堆满参数
const expandedIds = ref(new Set<string>())
const listEl = ref<HTMLElement | null>(null)

function revealEffect(id: string) {
  void nextTick(() => {
    const card = listEl.value?.querySelector<HTMLElement>(`[data-effect-id="${id}"]`)
    card?.scrollIntoView({ block: 'nearest' })
  })
}

const kindOptions = computed(() => kinds.map(kind => ({ kind, label: t(labels[kind]) })))
const atMax = computed(() => effects.value.length >= MAX_EFFECTS)
const hasStroke = computed(() => effects.value.some(effect => effect.kind === 'stroke' && effect.enabled))
const hasGradient = computed(() => effects.value.some(effect => effect.kind === 'gradient' && effect.enabled))
const hasPattern = computed(() => effects.value.some(effect => effect.kind === 'pattern' && effect.enabled))
const hasBlend = computed(() => effects.value.some(effect => effect.kind === 'blend' && effect.enabled))

const CONFLICT_TITLES: Record<EffectConflictChannel, MessageKey> = {
  'text-stroke': 'effect.strokeConflict',
  fill: 'effect.fillConflict',
  blend: 'effect.blendConflict'
}

const conflictChannels = computed(() => {
  const map = new Map<string, EffectConflictChannel>()
  for (const conflict of effectConflicts.value) map.set(conflict.effectId, conflict.channel)
  return map
})

function isConflicted(id: string) {
  return conflictChannels.value.has(id)
}

function conflictTitle(id: string) {
  const channel = conflictChannels.value.get(id)
  return channel ? t(CONFLICT_TITLES[channel]) : ''
}

function isExpanded(id: string) {
  return expandedIds.value.has(id)
}

function toggleExpanded(id: string) {
  if (expandedIds.value.has(id)) expandedIds.value.delete(id)
  else expandedIds.value.add(id)
}

function addFromMenu(kind: EffectKind) {
  if (atMax.value) {
    showToast(t('effect.maxReached', { count: MAX_EFFECTS }), { tone: 'warning' })
    return
  }
  if (kind === 'stroke' && hasStroke.value) {
    showToast(t('effect.strokeExists'), { tone: 'warning' })
    return
  }
  if (kind === 'gradient' && hasGradient.value) {
    showToast(t('effect.gradientExists'), { tone: 'warning' })
    return
  }
  if (kind === 'pattern' && hasPattern.value) {
    showToast(t('effect.patternExists'), { tone: 'warning' })
    return
  }
  if (kind === 'blend' && hasBlend.value) {
    showToast(t('effect.blendExists'), { tone: 'warning' })
    return
  }
  const added = addEffect(kind)
  if (added) {
    expandedIds.value.add(added.id)
    revealEffect(added.id)
  }
}

function addFromSelect(event: Event) {
  const select = event.target as HTMLSelectElement
  const kind = select.value as EffectKind | ''
  if (kind) addFromMenu(kind)
  select.value = ''
}

function duplicate(id: string) {
  const added = duplicateEffect(id)
  if (!added) {
    showToast(t('effect.maxReached', { count: MAX_EFFECTS }), { tone: 'warning' })
    return
  }
  expandedIds.value.add(added.id)
  revealEffect(added.id)
}

function remove(id: string) {
  const index = effects.value.findIndex(effect => effect.id === id)
  if (index === -1) return
  const effect = effects.value[index]
  expandedIds.value.delete(id)
  removeEffect(id)
  showToast(t('effect.removed', { name: t(labels[effect.kind]) }), {
    tone: 'info',
    action: {
      label: t('common.undo'),
      handler: () => {
        if (effects.value.length >= MAX_EFFECTS) {
          showToast(t('effect.maxReached', { count: MAX_EFFECTS }), { tone: 'warning' })
          return
        }
        const restore = { ...effect, params: { ...effect.params } }
        effects.value.splice(Math.min(index, effects.value.length), 0, restore)
        expandedIds.value.add(restore.id)
        revealEffect(restore.id)
      }
    }
  })
}

async function clearEffects() {
  if (effects.value.length === 0) return
  const confirmed = await confirmAction({
    title: t('effect.clearAll'),
    message: t('effect.clearAllConfirm', { count: effects.value.length }),
    tone: 'danger'
  })
  if (!confirmed) return
  effects.value = []
  expandedIds.value.clear()
}

function moveBy(id: string, delta: number) {
  const index = effects.value.findIndex(effect => effect.id === id)
  if (index === -1) return
  moveEffect(index, index + delta)
}

function closeCardMenu(event: MouseEvent) {
  const details = (event.currentTarget as HTMLElement | null)?.closest('details')
  if (details) details.removeAttribute('open')
}

function formatNumber(value: number) {
  return String(Math.round(value * 100) / 100)
}

function summarize(effect: TextEffect) {
  const p = effect.params
  switch (effect.kind) {
    case 'shadow': {
      const summary = `${formatNumber(p.x)}, ${formatNumber(p.y)}, ${formatNumber(p.blur)}px`
      return p.repeat > 1 ? `${summary} ×${p.repeat}` : summary
    }
    case 'outline':
    case 'stroke': {
      const parts = [`${formatNumber(p.width)}px`]
      if (effect.kind === 'stroke' && p.hollow) parts.push(t('effect.hollow'))
      return parts.join(' · ')
    }
    case 'glow': {
      const summary = `${formatNumber(p.radius)}px`
      return p.layers > 1 ? `${summary} ×${p.layers}` : summary
    }
    case 'blur':
      return `${formatNumber(p.radius)}px`
    case 'perspective': {
      const parts = [`X ${formatNumber(p.rotateX)}° · Y ${formatNumber(p.rotateY)}°`]
      if (p.rotateZ) parts.push(`Z ${formatNumber(p.rotateZ)}°`)
      if (p.skewX) parts.push(`S ${formatNumber(p.skewX)}°`)
      if (Math.abs(p.scale - 1) > 1e-4) parts.push(`×${formatNumber(p.scale)}`)
      if (p.flipX) parts.push('↔')
      if (p.flipY) parts.push('↕')
      return parts.join(' · ')
    }
    case 'gradient':
      return `${t(GRADIENT_LABEL_KEYS[p.gradientType])} · ${formatNumber(p.angle)}°`
    case 'pattern':
      return `${t(PATTERN_LABEL_KEYS[p.patternType])} · ${formatNumber(p.patternSize)}px`
    case 'extrude':
      return `${formatNumber(p.depth)}px · ${formatNumber(p.angle)}°`
    case 'dropShadow': {
      const summary = `${formatNumber(p.x)}, ${formatNumber(p.y)}, ${formatNumber(p.blur)}px`
      return p.layers > 1 ? `${summary} ×${p.layers}` : summary
    }
    case 'emboss':
      return `${formatNumber(p.depth)}px · ${formatNumber(p.angle)}°`
    case 'multiStroke':
      return `${p.layers} × ${formatNumber(p.width)}px`
    case 'chromatic':
      return `${formatNumber(p.x)}, ${formatNumber(p.y)}px`
    case 'blend':
      return p.blendMode
    case 'grade':
      return resolveEffects([effect]).filter || t('effect.gradeNeutral')
    default:
      return ''
  }
}

function onDragStart(index: number, event: DragEvent) {
  dragIndex.value = index
  if (event.dataTransfer) {
    event.dataTransfer.effectAllowed = 'move'
    event.dataTransfer.setData('text/plain', String(index))
  }
}

function onDrop(index: number) {
  if (dragIndex.value < 0) return
  moveEffect(dragIndex.value, index)
  dragIndex.value = -1
}

function onDragEnd() {
  dragIndex.value = -1
}

function onDocumentClick(event: MouseEvent) {
  const target = event.target as Node
  document.querySelectorAll<HTMLDetailsElement>('.effect-menu[open]').forEach(menu => {
    if (!menu.contains(target)) menu.open = false
  })
}

onMounted(() => document.addEventListener('click', onDocumentClick))
onUnmounted(() => document.removeEventListener('click', onDocumentClick))
</script>

<template>
  <InspectorSection
    :title="t('effect.title')"
    :count="`${effects.length}/${MAX_EFFECTS}`"
    collapsible
    storage-key="inspector.effects"
  >
    <template #actions>
      <select
        class="add-select"
        :value="''"
        :aria-label="t('effect.add')"
        @change="addFromSelect"
      >
        <option value="" disabled>{{ t('effect.add') }}</option>
        <option
          v-for="option in kindOptions"
          :key="option.kind"
          :value="option.kind"
          :disabled="atMax || (option.kind === 'stroke' && hasStroke) || (option.kind === 'gradient' && hasGradient) || (option.kind === 'pattern' && hasPattern) || (option.kind === 'blend' && hasBlend)"
        >
          {{ option.label }}
        </option>
      </select>
    </template>

    <p v-if="effects.length > 0" class="effect-order-hint">{{ t('effect.orderHint') }}</p>

    <p v-if="effects.length === 0" class="effect-empty">{{ t('effect.empty') }}</p>

    <ul v-else ref="listEl" class="effect-list">
      <li
        v-for="(effect, index) in effects"
        :key="effect.id"
        :data-effect-id="effect.id"
        class="effect-card"
        :class="{
          disabled: !effect.enabled,
          dragging: dragIndex === index,
          conflicted: isConflicted(effect.id)
        }"
        @dragover.prevent
        @drop.prevent="onDrop(index)"
      >
        <div class="effect-head">
          <span
            class="drag-handle"
            draggable="true"
            :title="t('effect.dragHint')"
            @dragstart="onDragStart(index, $event)"
            @dragend="onDragEnd"
          >
            <svg viewBox="0 0 10 16" width="10" height="16" fill="currentColor" aria-hidden="true">
              <circle cx="3" cy="4" r="1"></circle>
              <circle cx="7" cy="4" r="1"></circle>
              <circle cx="3" cy="8" r="1"></circle>
              <circle cx="7" cy="8" r="1"></circle>
              <circle cx="3" cy="12" r="1"></circle>
              <circle cx="7" cy="12" r="1"></circle>
            </svg>
          </span>
          <label class="effect-toggle" :title="effect.enabled ? t('effect.disable') : t('effect.enable')">
            <input
              v-model="effect.enabled"
              type="checkbox"
              :aria-label="effect.enabled ? t('effect.disable') : t('effect.enable')"
            >
          </label>
          <button
            type="button"
            class="effect-name"
            :aria-expanded="isExpanded(effect.id)"
            @click="toggleExpanded(effect.id)"
          >
            <span class="effect-name-row">
              <span class="chevron" :class="{ open: isExpanded(effect.id) }" aria-hidden="true">▸</span>
              <span class="effect-name-label">{{ t(labels[effect.kind]) }}</span>
              <span
                v-if="isConflicted(effect.id)"
                class="effect-conflict"
                role="img"
                :title="conflictTitle(effect.id)"
                :aria-label="conflictTitle(effect.id)"
              >!</span>
            </span>
            <span v-if="!isExpanded(effect.id)" class="effect-summary">
              <span
                v-if="effectHasColor(effect.kind)"
                class="summary-color"
                :style="{ backgroundColor: effect.params.color }"
              ></span>
              <span
                v-if="effectHasColorEnd(effect.kind)"
                class="summary-color"
                :style="{ backgroundColor: effect.params.colorEnd }"
              ></span>
              <span class="summary-text">{{ summarize(effect) }}</span>
            </span>
          </button>
          <details class="effect-menu">
            <summary
              class="effect-icon menu-summary"
              :title="t('effect.moreActions')"
              :aria-label="t('effect.moreActions')"
              aria-haspopup="menu"
            >
              <svg viewBox="0 0 16 16" width="14" height="14" fill="currentColor" aria-hidden="true">
                <circle cx="3.5" cy="8" r="1.3"></circle>
                <circle cx="8" cy="8" r="1.3"></circle>
                <circle cx="12.5" cy="8" r="1.3"></circle>
              </svg>
            </summary>
            <div class="effect-menu-list" role="menu">
              <button
                type="button"
                role="menuitem"
                :disabled="index === 0"
                @click="moveBy(effect.id, -1); closeCardMenu($event)"
              >↑ {{ t('effect.moveUp') }}</button>
              <button
                type="button"
                role="menuitem"
                :disabled="index === effects.length - 1"
                @click="moveBy(effect.id, 1); closeCardMenu($event)"
              >↓ {{ t('effect.moveDown') }}</button>
              <button type="button" role="menuitem" @click="duplicate(effect.id); closeCardMenu($event)">
                ⧉ {{ t('effect.duplicate') }}
              </button>
              <button type="button" role="menuitem" class="danger" @click="remove(effect.id); closeCardMenu($event)">
                × {{ t('effect.remove') }}
              </button>
            </div>
          </details>
        </div>

        <EffectParams v-show="isExpanded(effect.id)" :effect="effect" />
      </li>
    </ul>

    <button
      v-if="effects.length > 1"
      type="button"
      class="clear-effects"
      @click="clearEffects"
    >
      {{ t('effect.clearAll') }}
    </button>
  </InspectorSection>
</template>

<style scoped>
.add-select {
  max-width: 118px;
  padding: 4px 6px;
  border: 1px solid var(--accent);
  border-radius: var(--radius-sm);
  background: var(--surface);
  color: var(--accent);
  font-size: 0.78rem;
  cursor: pointer;
}

.menu-summary::-webkit-details-marker {
  display: none;
}

.effect-order-hint {
  color: var(--muted);
  font-size: 0.75rem;
  line-height: 1.5;
}

.effect-order-hint {
  margin-bottom: 6px;
}

.effect-empty {
  margin-bottom: 8px;
  color: var(--muted);
  font-size: 0.78rem;
}

.effect-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.effect-card {
  padding: 6px 8px;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--surface-2);
}

.effect-card.dragging {
  border-color: var(--accent);
  opacity: 0.7;
}

.effect-card.conflicted {
  border-color: var(--warning);
}

.effect-card.disabled .effect-params {
  opacity: 0.45;
}

.effect-card.disabled .effect-summary,
.effect-card.disabled .effect-name-label {
  opacity: 0.55;
}

.effect-head {
  display: flex;
  align-items: center;
  gap: 6px;
}

.drag-handle {
  display: inline-flex;
  align-items: center;
  flex: none;
  padding: 0 2px;
  color: var(--muted);
  font-size: 0.9rem;
  line-height: 1;
  cursor: grab;
  user-select: none;
}

.drag-handle:active {
  cursor: grabbing;
}

.effect-toggle {
  display: inline-flex;
  align-items: center;
  flex: none;
  cursor: pointer;
}

.effect-toggle input,
.effect-check input {
  accent-color: var(--accent);
  margin: 0;
}

.effect-name {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 1px;
  padding: 0;
  border: none;
  background: transparent;
  color: var(--text-secondary);
  font-size: 0.82rem;
  text-align: left;
  cursor: pointer;
}

.effect-name-row {
  display: flex;
  align-items: center;
  gap: 5px;
  min-width: 0;
  width: 100%;
}

.chevron {
  flex: none;
  width: 9px;
  color: var(--muted);
  font-size: 0.7rem;
  line-height: 1;
  transition: transform 0.15s ease;
}

.chevron.open {
  transform: rotate(90deg);
}

.effect-name-label {
  min-width: 0;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.effect-conflict {
  flex: none;
  width: 14px;
  height: 14px;
  border-radius: 50%;
  background: var(--warning);
  color: var(--warning-soft);
  font-size: 0.65rem;
  font-weight: 700;
  line-height: 14px;
  text-align: center;
}

.effect-summary {
  display: flex;
  align-items: center;
  gap: 5px;
  max-width: 100%;
  min-width: 0;
  color: var(--muted);
  font-size: 0.72rem;
  line-height: 1.4;
}

.summary-color {
  flex: none;
  width: 10px;
  height: 10px;
  border: 1px solid var(--border-strong);
  border-radius: 2px;
}

.summary-text {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.effect-menu {
  position: relative;
  flex: none;
}

.menu-summary {
  list-style: none;
}

.effect-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  padding: 0;
  border: 1px solid transparent;
  border-radius: 4px;
  background: transparent;
  color: var(--text-secondary);
  font-size: 0.85rem;
  line-height: 1;
  cursor: pointer;
}

.effect-icon:hover {
  border-color: var(--border-strong);
  background: var(--surface);
  color: var(--text);
}

.effect-menu-list {
  position: absolute;
  top: calc(100% + 4px);
  right: 0;
  z-index: 30;
  display: flex;
  flex-direction: column;
  min-width: 124px;
  padding: 4px;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--surface);
  box-shadow: var(--shadow-md);
}

.effect-menu-list button {
  padding: 6px 9px;
  border: none;
  border-radius: 4px;
  background: transparent;
  color: var(--text);
  font-size: 0.78rem;
  text-align: left;
  cursor: pointer;
}

.effect-menu-list button:hover:not(:disabled) {
  background: var(--accent-soft);
  color: var(--accent);
}

.effect-menu-list button.danger:hover:not(:disabled) {
  background: var(--danger-soft);
  color: var(--danger);
}

.effect-menu-list button:disabled {
  opacity: 0.35;
  cursor: not-allowed;
}

.clear-effects {
  margin-top: 8px;
  padding: 4px 0;
  border: none;
  background: transparent;
  color: var(--muted);
  font-size: 0.75rem;
  text-align: left;
  cursor: pointer;
}

.clear-effects:hover {
  color: var(--danger);
}
</style>
