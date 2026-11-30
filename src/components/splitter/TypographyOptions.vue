<script setup lang="ts">
import { computed } from 'vue'
import FontPicker from './FontPicker.vue'
import InspectorSection from './InspectorSection.vue'
import NumberField from '@/components/fields/NumberField.vue'
import RangeField from '@/components/fields/RangeField.vue'
import SegmentedControl from '@/components/fields/SegmentedControl.vue'
import { useSplitterContext } from '@/composables/splitterContext'
import { showToast } from '@/composables/useToast'
import {
  MAX_FONT_SIZE,
  MIN_FONT_SIZE,
  clampFontSize,
  clampScale
} from '@/composables/useImageOptions'
import { useI18n } from '@/i18n'

const { t } = useI18n()
const { image, fonts, style, preview } = useSplitterContext()
const { options, getCanvasHeight } = image
const { isCustomFont, bold, italic, toggleFontStyle } = fonts
const {
  underline,
  strikethrough,
  toggleDecoration,
  fontSize,
  customFontSize,
  customCssConflicts
} = style
const { updatePreview, fitTextScale } = preview

const fontPropertyKeys = [
  'font-family',
  'font-size',
  'font-weight',
  'font-style',
  'letter-spacing',
  'line-height',
  'text-decoration'
]

const fontConflicts = computed(() => customCssConflicts.value.filter(key => fontPropertyKeys.includes(key)))
const fontSizeOverridden = computed(() => fontConflicts.value.includes('font-size'))
const fontWeightOverridden = computed(() => fontConflicts.value.includes('font-weight'))
const fontStyleOverridden = computed(() => fontConflicts.value.includes('font-style'))
const fontFamilyOverridden = computed(() => fontConflicts.value.includes('font-family'))
const letterSpacingOverridden = computed(() => fontConflicts.value.includes('letter-spacing'))
const lineHeightOverridden = computed(() => fontConflicts.value.includes('line-height'))
const spacingOverridden = computed(() => letterSpacingOverridden.value || lineHeightOverridden.value)
const decorationOverridden = computed(() => fontConflicts.value.includes('text-decoration'))

const fontSizeModeOptions = computed(() => [
  { value: 'scale', label: t('splitter.fontSizeModeScale') },
  { value: 'fixed', label: t('splitter.fontSizeModeFixed') }
])

function toggleStyle(styleName: 'bold' | 'italic' | 'underline' | 'strikethrough') {
  if (styleName === 'bold' || styleName === 'italic') toggleFontStyle(styleName)
  else toggleDecoration(styleName)
}

function setFontSizeMode(value: string) {
  if (fontSizeOverridden.value) return
  if (value === 'fixed') {
    options.fontSize = clampFontSize(fontSize.value)
    options.fontSizeMode = 'fixed'
  } else {
    const scale = fontSize.value / Math.max(1, getCanvasHeight() * 0.8)
    options.scale = clampScale(Math.round(scale * 100) / 100)
    options.fontSizeMode = 'scale'
  }
  updatePreview()
}

function resetTypography() {
  const previous = {
    scale: options.scale,
    fontSizeMode: options.fontSizeMode,
    fontSize: options.fontSize,
    letterSpacing: options.letterSpacing,
    lineHeight: options.lineHeight
  }
  options.scale = 1
  options.fontSizeMode = 'scale'
  options.fontSize = Math.round(getCanvasHeight() * 0.8)
  options.letterSpacing = 0
  options.lineHeight = 1.2
  updatePreview()
  showToast(t('splitter.resetDone'), {
    tone: 'info',
    action: {
      label: t('common.undo'),
      handler: () => {
        Object.assign(options, previous)
        updatePreview()
      }
    }
  })
}
</script>

<template>
  <div class="typography-options">
    <InspectorSection
      :title="t('splitter.font')"
      collapsible
      storage-key="inspector.font"
    >
      <FontPicker />

      <div class="field style-field">
        <span>{{ t('splitter.fontStyle') }}</span>
        <span class="inline">
          <button
            class="btn font-btn"
            :class="{ active: bold }"
            :disabled="isCustomFont || fontWeightOverridden"
            :aria-pressed="bold"
            @click="toggleStyle('bold')"
          ><b>B</b></button>
          <button
            class="btn font-btn"
            :class="{ active: italic }"
            :disabled="isCustomFont || fontStyleOverridden"
            :aria-pressed="italic"
            @click="toggleStyle('italic')"
          ><i>I</i></button>
          <button
            class="btn font-btn"
            :class="{ active: underline }"
            :disabled="decorationOverridden"
            :aria-pressed="underline"
            @click="toggleStyle('underline')"
          ><u>U</u></button>
          <button
            class="btn font-btn"
            :class="{ active: strikethrough }"
            :disabled="decorationOverridden"
            :aria-pressed="strikethrough"
            @click="toggleStyle('strikethrough')"
          ><s>S</s></button>
        </span>
      </div>

      <p v-if="isCustomFont" class="hint">{{ t('splitter.customFontHint') }}</p>
      <p v-if="fontFamilyOverridden" class="hint">{{ t('splitter.fontFamilyFromCss') }}</p>
      <p v-if="fontWeightOverridden || fontStyleOverridden" class="hint">
        {{ t('splitter.fontStyleFromCss') }}
      </p>
      <p v-if="spacingOverridden" class="hint">
        {{ t('splitter.spacingFromCss') }}
      </p>
      <p v-if="decorationOverridden" class="hint">
        {{ t('splitter.decorationFromCss') }}
      </p>
    </InspectorSection>

    <InspectorSection
      :title="t('splitter.typography')"
      collapsible
      storage-key="inspector.typography"
    >
      <template #actions>
        <button
          type="button"
          class="section-reset"
          :title="t('splitter.resetTypography')"
          :aria-label="t('splitter.resetTypography')"
          @click="resetTypography"
        >
          <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M3.5 3.5v4h4"></path>
            <path d="M4.6 7.5a4.5 4.5 0 1 1 .1 3.2"></path>
          </svg>
        </button>
      </template>

      <div class="form-stack">
        <template v-if="!fontSizeOverridden">
          <SegmentedControl
            :model-value="options.fontSizeMode"
            :options="fontSizeModeOptions"
            :label="t('splitter.fontSizeMode')"
            @update:model-value="setFontSizeMode"
          />

          <RangeField
            v-if="options.fontSizeMode === 'scale'"
            v-model="options.scale"
            :label="t('splitter.fontScale')"
            :min="0.05"
            :max="2"
            :step="0.01"
            :wheel-step="0.05"
            @update:model-value="updatePreview"
          />

          <NumberField
            v-else
            v-model="options.fontSize"
            :label="t('splitter.fontSize')"
            :min="MIN_FONT_SIZE"
            :max="MAX_FONT_SIZE"
            integer
            suffix="px"
            @update:model-value="updatePreview"
          />

          <div class="size-readout-row">
            <p v-if="options.fontSizeMode === 'scale'" class="size-readout">
              {{ t('splitter.fontSizeActual', { size: Math.round(fontSize) }) }}
            </p>
            <p v-else class="size-readout">
              {{ t('splitter.fontSizeFixedHint') }}
            </p>
            <button
              type="button"
              class="fit-text"
              :title="t('splitter.fitFontHint')"
              @click="fitTextScale"
            >{{ t('splitter.fitFont') }}</button>
          </div>
        </template>

        <p v-else class="size-readout">
          {{ customFontSize !== null
            ? t('splitter.fontSizeFromCss', { size: Math.round(customFontSize) })
            : t('splitter.fontSizeFromCssGeneric') }}
        </p>

        <RangeField
          v-model="options.letterSpacing"
          :label="t('splitter.letterSpacing')"
          :min="-100"
          :max="100"
          :step="1"
          :wheel-step="1"
          unit="px"
          :disabled="letterSpacingOverridden"
          @update:model-value="updatePreview"
        />

        <RangeField
          v-model="options.lineHeight"
          :label="t('splitter.lineHeight')"
          :min="0.2"
          :max="2.2"
          :step="0.1"
          :wheel-step="0.05"
          :disabled="lineHeightOverridden"
          @update:model-value="updatePreview"
        />
      </div>
    </InspectorSection>
  </div>
</template>

<style scoped>
.typography-options {
  min-width: 0;
}

.style-field {
  display: flex;
  flex-direction: column;
  gap: 5px;
  margin-top: 12px;
  font-size: 0.8rem;
  color: var(--text-secondary);
}

.style-field .inline {
  flex-wrap: wrap;
}

.form-stack {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.size-readout-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-top: -6px;
}

.size-readout {
  color: var(--muted);
  font-size: 0.75rem;
  font-variant-numeric: tabular-nums;
}

.fit-text {
  flex: none;
  padding: 2px 7px;
  border: 1px solid var(--accent);
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--accent);
  font-family: inherit;
  font-size: 0.75rem;
  cursor: pointer;
}

.fit-text:hover {
  background: var(--accent);
  color: var(--accent-contrast);
}

.font-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  padding: 0;
  font-size: 0.85rem;
  line-height: 1;
  flex: none;
}

.font-btn.active {
  background: var(--accent);
  color: var(--accent-contrast);
}
</style>
