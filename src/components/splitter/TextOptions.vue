<script setup lang="ts">
import RangeField from '@/components/fields/RangeField.vue'
import { useSplitterContext } from '@/composables/splitterContext'
import { MAX_OFFSET } from '@/composables/useImageOptions'
import { useI18n } from '@/i18n'

const { t } = useI18n()
const { image, fonts, style, preview } = useSplitterContext()
const { options } = image
const { isCustomFont, bold, italic, toggleFontStyle } = fonts
const {
  customFontStyle,
  underline,
  strikethrough,
  presetList,
  applyCssPreset,
  toggleDecoration
} = style
const { updatePreview } = preview

function toggleStyle(styleName: 'bold' | 'italic' | 'underline' | 'strikethrough') {
  if (styleName === 'bold' || styleName === 'italic') toggleFontStyle(styleName)
  else toggleDecoration(styleName)
}
</script>

<template>
  <div class="option-group">
    <h4 class="group-title">{{ t('splitter.advanced') }}</h4>
    <div class="form-grid">
      <div class="field style-field">
        <span>{{ t('splitter.fontStyle') }}</span>
        <span class="inline">
          <button class="btn font-btn" :class="{ active: bold }" :disabled="isCustomFont" @click="toggleStyle('bold')"><b>B</b></button>
          <button class="btn font-btn" :class="{ active: italic }" :disabled="isCustomFont" @click="toggleStyle('italic')"><i>I</i></button>
          <button class="btn font-btn" :class="{ active: underline }" @click="toggleStyle('underline')"><u>U</u></button>
          <button class="btn font-btn" :class="{ active: strikethrough }" @click="toggleStyle('strikethrough')"><s>S</s></button>
          <span v-if="isCustomFont" class="hint">{{ t('splitter.customFontHint') }}</span>
        </span>
      </div>

      <div class="field css-field">
        <span>{{ t('splitter.customCss') }}</span>
        <textarea
          v-model="customFontStyle"
          class="control css-input"
          rows="3"
          :placeholder="t('splitter.customCssPlaceholder')"
          @input="updatePreview"
        ></textarea>
        <div class="css-preset-row">
          <span class="css-preset-label">{{ t('splitter.cssPreset') }}</span>
          <button
            v-for="preset in presetList"
            :key="preset.key"
            class="btn small"
            @click="applyCssPreset(preset.key)"
          >
            {{ t(preset.labelKey) }}
          </button>
        </div>
      </div>

      <RangeField
        v-model="options.letterSpacing"
        :label="t('splitter.letterSpacing')"
        :min="-100"
        :max="100"
        :step="1"
        :wheel-step="1"
        @update:model-value="updatePreview"
      />

      <RangeField
        v-model="options.lineHeight"
        :label="t('splitter.lineHeight')"
        :min="0.2"
        :max="2.2"
        :step="0.1"
        :wheel-step="0.05"
        @update:model-value="updatePreview"
      />

      <RangeField
        v-model="options.x"
        :label="t('splitter.xOffset')"
        :min="-MAX_OFFSET"
        :max="MAX_OFFSET"
        :step="1"
        :wheel-step="10"
        @update:model-value="updatePreview"
      />

      <RangeField
        v-model="options.y"
        :label="t('splitter.yOffset')"
        :min="-MAX_OFFSET"
        :max="MAX_OFFSET"
        :step="1"
        :wheel-step="10"
        @update:model-value="updatePreview"
      />
    </div>
  </div>
</template>

<style scoped>
.css-field {
  grid-column: 1 / -1;
}

/* 4 个字体样式按钮已占满一列，提示文字需要占满整行单独显示，否则会被挤成竖排 */
.style-field {
  grid-column: 1 / -1;
}

.style-field .inline {
  flex-wrap: wrap;
}

.style-field .hint {
  flex-basis: 100%;
  margin-top: 0;
}

.css-input {
  min-height: 64px;
  font-family: monospace;
  font-size: 0.78rem;
}

.css-preset-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin-top: 2px;
}

.css-preset-label {
  color: var(--muted);
  font-size: 0.75rem;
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
