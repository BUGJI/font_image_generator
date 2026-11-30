<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref } from 'vue'
import InspectorSection from './InspectorSection.vue'
import NumberField from '@/components/fields/NumberField.vue'
import RangeField from '@/components/fields/RangeField.vue'
import RgbaPicker from '@/components/RgbaPicker.vue'
import { useSplitterContext } from '@/composables/splitterContext'
import { confirmAction } from '@/composables/useConfirm'
import { showToast } from '@/composables/useToast'
import {
  BLEND_MODES,
  EFFECT_KINDS,
  EFFECT_LABEL_KEYS,
  GRADIENT_TYPES,
  MAX_EFFECTS,
  PATTERN_TYPES,
  resolveEffects,
  type EffectConflictChannel,
  type EffectKind,
  type TextEffect
} from '@/lib/effects'
import { useI18n } from '@/i18n'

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

const CONFLICT_TITLES: Record<EffectConflictChannel, string> = {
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
      return `${t(`effect.gradient${p.gradientType[0].toUpperCase()}${p.gradientType.slice(1)}`)} · ${formatNumber(p.angle)}°`
    case 'pattern':
      return `${t(`effect.pattern${p.patternType[0].toUpperCase()}${p.patternType.slice(1)}`)} · ${formatNumber(p.patternSize)}px`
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

function hasColor(effect: TextEffect) {
  return effect.kind === 'shadow'
    || effect.kind === 'outline'
    || effect.kind === 'glow'
    || effect.kind === 'stroke'
    || effect.kind === 'gradient'
    || effect.kind === 'pattern'
    || effect.kind === 'extrude'
    || effect.kind === 'dropShadow'
    || effect.kind === 'emboss'
    || effect.kind === 'multiStroke'
    || effect.kind === 'chromatic'
}

function hasColorEnd(effect: TextEffect) {
  return effect.kind === 'gradient'
    || effect.kind === 'pattern'
    || effect.kind === 'extrude'
    || effect.kind === 'emboss'
    || effect.kind === 'multiStroke'
    || effect.kind === 'chromatic'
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
          >⠿</span>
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
                v-if="hasColor(effect)"
                class="summary-color"
                :style="{ backgroundColor: effect.params.color }"
              ></span>
              <span
                v-if="hasColorEnd(effect)"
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
            >⋯</summary>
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

        <div v-show="isExpanded(effect.id)" class="effect-params">
          <template v-if="effect.kind === 'shadow'">
            <NumberField
              v-model="effect.params.x"
              :label="t('effect.offsetX')"
              :min="-500"
              :max="500"
              suffix="px"
            />
            <NumberField
              v-model="effect.params.y"
              :label="t('effect.offsetY')"
              :min="-500"
              :max="500"
              suffix="px"
            />
            <NumberField
              v-model="effect.params.blur"
              :label="t('effect.blurRadius')"
              :min="0"
              :max="500"
              suffix="px"
            />
            <NumberField
              v-model="effect.params.repeat"
              :label="t('effect.repeat')"
              :min="1"
              :max="20"
              :integer="true"
            />
            <div class="color-field">
              <span class="param-label">{{ t('effect.color') }}</span>
              <RgbaPicker v-model="effect.params.color" />
            </div>
          </template>

          <template v-else-if="effect.kind === 'outline'">
            <NumberField
              v-model="effect.params.width"
              :label="t('effect.width')"
              :min="0"
              :max="100"
              suffix="px"
            />
            <div class="color-field">
              <span class="param-label">{{ t('effect.color') }}</span>
              <RgbaPicker v-model="effect.params.color" />
            </div>
          </template>

          <template v-else-if="effect.kind === 'glow'">
            <RangeField
              v-model="effect.params.radius"
              :label="t('effect.radius')"
              :min="0"
              :max="200"
              unit="px"
            />
            <NumberField
              v-model="effect.params.layers"
              :label="t('effect.layers')"
              :min="1"
              :max="6"
              :integer="true"
            />
            <div class="color-field">
              <span class="param-label">{{ t('effect.color') }}</span>
              <RgbaPicker v-model="effect.params.color" />
            </div>
          </template>

          <template v-else-if="effect.kind === 'stroke'">
            <NumberField
              v-model="effect.params.width"
              :label="t('effect.width')"
              :min="0"
              :max="100"
              suffix="px"
            />
            <div class="color-field">
              <span class="param-label">{{ t('effect.color') }}</span>
              <RgbaPicker v-model="effect.params.color" />
            </div>
            <label class="effect-check">
              <input v-model="effect.params.hollow" type="checkbox">
              <span>{{ t('effect.hollow') }}</span>
            </label>
            <p class="effect-note">{{ t('effect.strokeHollowNote') }}</p>
          </template>

          <template v-else-if="effect.kind === 'blur'">
            <RangeField
              v-model="effect.params.radius"
              :label="t('effect.radius')"
              :min="0"
              :max="200"
              unit="px"
            />
            <p class="effect-note">{{ t('effect.blurNote') }}</p>
          </template>

          <template v-else-if="effect.kind === 'perspective'">
            <NumberField
              v-model="effect.params.perspective"
              :label="t('effect.perspectiveDistance')"
              :min="0"
              :max="2000"
              suffix="px"
            />
            <NumberField
              v-model="effect.params.rotateX"
              :label="t('effect.rotateX')"
              :min="-180"
              :max="180"
              suffix="°"
            />
            <NumberField
              v-model="effect.params.rotateY"
              :label="t('effect.rotateY')"
              :min="-180"
              :max="180"
              suffix="°"
            />
            <NumberField
              v-model="effect.params.rotateZ"
              :label="t('effect.rotateZ')"
              :min="-180"
              :max="180"
              suffix="°"
            />
            <NumberField
              v-model="effect.params.skewX"
              :label="t('effect.skewX')"
              :min="-180"
              :max="180"
              suffix="°"
            />
            <NumberField
              v-model="effect.params.scale"
              :label="t('effect.scale')"
              :min="0.1"
              :max="5"
              :step="0.01"
              :wheel-step="0.01"
            />
            <label class="effect-check">
              <input v-model="effect.params.flipX" type="checkbox">
              <span>{{ t('effect.flipX') }}</span>
            </label>
            <label class="effect-check">
              <input v-model="effect.params.flipY" type="checkbox">
              <span>{{ t('effect.flipY') }}</span>
            </label>
            <p class="effect-note">{{ t('effect.transformNote') }}</p>
          </template>

          <template v-else-if="effect.kind === 'gradient'">
            <label class="effect-select-field">
              <span class="param-label">{{ t('effect.gradientType') }}</span>
              <select v-model="effect.params.gradientType">
                <option v-for="type in GRADIENT_TYPES" :key="type" :value="type">
                  {{ t(`effect.gradient${type[0].toUpperCase()}${type.slice(1)}`) }}
                </option>
              </select>
            </label>
            <label class="effect-select-field">
              <span class="param-label">{{ t('effect.stopCount') }}</span>
              <select v-model.number="effect.params.stopCount">
                <option :value="2">2</option>
                <option :value="3">3</option>
                <option :value="4">4</option>
                <option :value="5">5</option>
              </select>
            </label>
            <NumberField
              v-if="effect.params.gradientType !== 'radial'"
              v-model="effect.params.angle"
              :label="t('effect.angle')"
              :min="0"
              :max="360"
              suffix="°"
            />
            <div class="color-field">
              <span class="param-label">{{ t('effect.color') }}</span>
              <RgbaPicker v-model="effect.params.color" />
            </div>
            <div v-if="effect.params.stopCount >= 3" class="color-field">
              <span class="param-label">{{ t('effect.colorMid') }}</span>
              <RgbaPicker v-model="effect.params.colorMid" />
            </div>
            <div v-if="effect.params.stopCount >= 4" class="color-field">
              <span class="param-label">{{ t('effect.colorMid2') }}</span>
              <RgbaPicker v-model="effect.params.colorMid2" />
            </div>
            <div v-if="effect.params.stopCount >= 5" class="color-field">
              <span class="param-label">{{ t('effect.colorMid3') }}</span>
              <RgbaPicker v-model="effect.params.colorMid3" />
            </div>
            <div class="color-field">
              <span class="param-label">{{ t('effect.colorEnd') }}</span>
              <RgbaPicker v-model="effect.params.colorEnd" />
            </div>
            <p class="effect-note">{{ t('effect.gradientNote') }}</p>
          </template>

          <template v-else-if="effect.kind === 'pattern'">
            <label class="effect-select-field">
              <span class="param-label">{{ t('effect.patternType') }}</span>
              <select v-model="effect.params.patternType">
                <option v-for="type in PATTERN_TYPES" :key="type" :value="type">
                  {{ t(`effect.pattern${type[0].toUpperCase()}${type.slice(1)}`) }}
                </option>
              </select>
            </label>
            <NumberField
              v-model="effect.params.patternSize"
              :label="t('effect.patternSize')"
              :min="2"
              :max="200"
              suffix="px"
            />
            <NumberField
              v-if="effect.params.patternType === 'stripes' || effect.params.patternType === 'grid'"
              v-model="effect.params.patternAngle"
              :label="t('effect.angle')"
              :min="0"
              :max="360"
              suffix="°"
            />
            <div class="color-field">
              <span class="param-label">{{ t('effect.color') }}</span>
              <RgbaPicker v-model="effect.params.color" />
            </div>
            <div class="color-field">
              <span class="param-label">{{ t('effect.colorEnd') }}</span>
              <RgbaPicker v-model="effect.params.colorEnd" />
            </div>
            <p class="effect-note">{{ t('effect.patternNote') }}</p>
          </template>

          <template v-else-if="effect.kind === 'extrude'">
            <NumberField
              v-model="effect.params.depth"
              :label="t('effect.depth')"
              :min="1"
              :max="120"
              :integer="true"
              suffix="px"
            />
            <NumberField
              v-model="effect.params.angle"
              :label="t('effect.angle')"
              :min="0"
              :max="360"
              suffix="°"
            />
            <div class="color-field">
              <span class="param-label">{{ t('effect.color') }}</span>
              <RgbaPicker v-model="effect.params.color" />
            </div>
            <div class="color-field">
              <span class="param-label">{{ t('effect.colorEnd') }}</span>
              <RgbaPicker v-model="effect.params.colorEnd" />
            </div>
            <p class="effect-note">{{ t('effect.extrudeNote') }}</p>
          </template>

          <template v-else-if="effect.kind === 'dropShadow'">
            <NumberField
              v-model="effect.params.x"
              :label="t('effect.offsetX')"
              :min="-500"
              :max="500"
              suffix="px"
            />
            <NumberField
              v-model="effect.params.y"
              :label="t('effect.offsetY')"
              :min="-500"
              :max="500"
              suffix="px"
            />
            <NumberField
              v-model="effect.params.blur"
              :label="t('effect.blurRadius')"
              :min="0"
              :max="500"
              suffix="px"
            />
            <NumberField
              v-model="effect.params.layers"
              :label="t('effect.layers')"
              :min="1"
              :max="6"
              :integer="true"
            />
            <div class="color-field">
              <span class="param-label">{{ t('effect.color') }}</span>
              <RgbaPicker v-model="effect.params.color" />
            </div>
            <p class="effect-note">{{ t('effect.dropShadowNote') }}</p>
          </template>

          <template v-else-if="effect.kind === 'emboss'">
            <NumberField
              v-model="effect.params.angle"
              :label="t('effect.angle')"
              :min="0"
              :max="360"
              suffix="°"
            />
            <NumberField
              v-model="effect.params.depth"
              :label="t('effect.distance')"
              :min="1"
              :max="120"
              :integer="true"
              suffix="px"
            />
            <NumberField
              v-model="effect.params.blur"
              :label="t('effect.blurRadius')"
              :min="0"
              :max="100"
              suffix="px"
            />
            <div class="color-field">
              <span class="param-label">{{ t('effect.highlightColor') }}</span>
              <RgbaPicker v-model="effect.params.color" />
            </div>
            <div class="color-field">
              <span class="param-label">{{ t('effect.shadowColor') }}</span>
              <RgbaPicker v-model="effect.params.colorEnd" />
            </div>
            <p class="effect-note">{{ t('effect.embossNote') }}</p>
          </template>

          <template v-else-if="effect.kind === 'multiStroke'">
            <NumberField
              v-model="effect.params.layers"
              :label="t('effect.layers')"
              :min="1"
              :max="4"
              :integer="true"
            />
            <NumberField
              v-model="effect.params.width"
              :label="t('effect.width')"
              :min="1"
              :max="30"
              suffix="px"
            />
            <div class="color-field">
              <span class="param-label">{{ t('effect.color') }}</span>
              <RgbaPicker v-model="effect.params.color" />
            </div>
            <div class="color-field">
              <span class="param-label">{{ t('effect.colorEnd') }}</span>
              <RgbaPicker v-model="effect.params.colorEnd" />
            </div>
            <label class="effect-check">
              <input v-model="effect.params.hollow" type="checkbox">
              <span>{{ t('effect.hollow') }}</span>
            </label>
            <p class="effect-note">{{ t('effect.multiStrokeNote') }}</p>
          </template>

          <template v-else-if="effect.kind === 'chromatic'">
            <NumberField
              v-model="effect.params.x"
              :label="t('effect.offsetX')"
              :min="-100"
              :max="100"
              suffix="px"
            />
            <NumberField
              v-model="effect.params.y"
              :label="t('effect.offsetY')"
              :min="-100"
              :max="100"
              suffix="px"
            />
            <NumberField
              v-model="effect.params.blur"
              :label="t('effect.blurRadius')"
              :min="0"
              :max="100"
              suffix="px"
            />
            <div class="color-field">
              <span class="param-label">{{ t('effect.color') }}</span>
              <RgbaPicker v-model="effect.params.color" />
            </div>
            <div class="color-field">
              <span class="param-label">{{ t('effect.colorEnd') }}</span>
              <RgbaPicker v-model="effect.params.colorEnd" />
            </div>
            <p class="effect-note">{{ t('effect.chromaticNote') }}</p>
          </template>

          <template v-else-if="effect.kind === 'blend'">
            <label class="effect-select-field">
              <span class="param-label">{{ t('effect.blendMode') }}</span>
              <select v-model="effect.params.blendMode">
                <option v-for="mode in BLEND_MODES" :key="mode" :value="mode">{{ mode }}</option>
              </select>
            </label>
            <p class="effect-note">{{ t('effect.blendNote') }}</p>
          </template>

          <template v-else-if="effect.kind === 'grade'">
            <RangeField
              v-model="effect.params.brightness"
              :label="t('effect.brightness')"
              :min="0"
              :max="3"
              :step="0.05"
              :wheel-step="0.05"
            />
            <RangeField
              v-model="effect.params.contrast"
              :label="t('effect.contrast')"
              :min="0"
              :max="3"
              :step="0.05"
              :wheel-step="0.05"
            />
            <RangeField
              v-model="effect.params.saturate"
              :label="t('effect.saturate')"
              :min="0"
              :max="3"
              :step="0.05"
              :wheel-step="0.05"
            />
            <RangeField
              v-model="effect.params.hue"
              :label="t('effect.hue')"
              :min="-180"
              :max="180"
              :step="1"
              unit="°"
            />
            <RangeField
              v-model="effect.params.sepia"
              :label="t('effect.sepia')"
              :min="0"
              :max="1"
              :step="0.01"
              :wheel-step="0.01"
            />
            <RangeField
              v-model="effect.params.grayscale"
              :label="t('effect.grayscale')"
              :min="0"
              :max="1"
              :step="0.01"
              :wheel-step="0.01"
            />
            <p class="effect-note">{{ t('effect.gradeNote') }}</p>
          </template>
        </div>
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
  max-width: 112px;
  padding: 4px 6px;
  border: 1px solid var(--accent);
  border-radius: var(--radius-sm);
  background: var(--surface);
  color: var(--accent);
  font-size: 0.75rem;
  cursor: pointer;
}

.menu-summary::-webkit-details-marker {
  display: none;
}

.effect-order-hint,
.effect-note {
  color: var(--muted);
  font-size: 0.72rem;
  line-height: 1.5;
}

.effect-order-hint {
  margin-bottom: 6px;
}

.effect-empty {
  margin-bottom: 8px;
  color: var(--muted);
  font-size: 0.75rem;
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
  font-size: 0.8rem;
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
  font-size: 0.7rem;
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
  width: 22px;
  height: 22px;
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
  padding: 5px 8px;
  border: none;
  border-radius: 4px;
  background: transparent;
  color: var(--text);
  font-size: 0.76rem;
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

.effect-params {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 6px 10px;
  margin-top: 6px;
}

.color-field,
.effect-select-field {
  grid-column: 1 / -1;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.effect-select-field select {
  padding: 4px 6px;
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-sm);
  background: var(--surface);
  color: var(--text);
  font-size: 0.78rem;
  cursor: pointer;
}

.param-label {
  color: var(--text-secondary);
  font-size: 0.8rem;
}

.effect-check {
  grid-column: 1 / -1;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  color: var(--text-secondary);
  font-size: 0.78rem;
  cursor: pointer;
}

.effect-note {
  grid-column: 1 / -1;
}

.clear-effects {
  margin-top: 8px;
  padding: 3px 0;
  border: none;
  background: transparent;
  color: var(--muted);
  font-size: 0.72rem;
  text-align: left;
  cursor: pointer;
}

.clear-effects:hover {
  color: var(--danger);
}
</style>
