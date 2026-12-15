<script setup lang="ts">
import InspectorSection from './InspectorSection.vue'
import { useSplitterContext } from '@/composables/splitterContext'
import { confirmAction } from '@/composables/useConfirm'
import { showToast } from '@/composables/useToast'
import { EFFECT_RECIPES, recipeCss } from '@/lib/effects'
import { useI18n } from '@/i18n'

const { t } = useI18n()
const { style, preview } = useSplitterContext()
const { customFontStyle, customCssConflicts, customCssErrors, customCssWarnings, generatedCss } = style
const { updatePreview } = preview

const cssPresets = EFFECT_RECIPES

function insertPreset(key: string) {
  const css = recipeCss(key)
  if (!css) return
  const current = customFontStyle.value.trim()
  customFontStyle.value = current ? `${current}\n${css}` : css
  updatePreview()
}

async function clearCss() {
  if (!customFontStyle.value.trim()) return
  const confirmed = await confirmAction({
    title: t('splitter.clearCss'),
    message: t('splitter.clearCssConfirm'),
    tone: 'danger'
  })
  if (!confirmed) return
  customFontStyle.value = ''
  updatePreview()
}

async function copyGeneratedCss() {
  try {
    await navigator.clipboard.writeText(generatedCss.value)
    showToast(t('effect.copied'), { tone: 'success' })
  } catch {
    showToast(t('effect.copyFailed'), { tone: 'error' })
  }
}
</script>

<template>
  <InspectorSection
    :title="t('splitter.advancedCss')"
    collapsible
    storage-key="inspector.advancedCss"
    :default-open="false"
  >
    <p class="section-note">{{ t('splitter.cssPrecedence') }}</p>

    <textarea
      v-model="customFontStyle"
      class="control css-input"
      rows="5"
      spellcheck="false"
      :placeholder="t('splitter.customCssPlaceholder')"
      @input="updatePreview"
    ></textarea>

    <div class="css-preset-row">
      <span class="css-preset-label">{{ t('splitter.cssPreset') }}</span>
      <button
        v-for="preset in cssPresets"
        :key="preset.key"
        type="button"
        class="btn small preset-chip"
        :title="preset.hintKey ? t(preset.hintKey) : undefined"
        @click="insertPreset(preset.key)"
      >
        {{ t(preset.labelKey) }}
      </button>
    </div>

    <div class="css-actions">
      <button
        type="button"
        class="btn small"
        :disabled="!customFontStyle.trim()"
        @click="clearCss"
      >
        {{ t('splitter.clearCss') }}
      </button>
    </div>

    <p
      v-for="(item, index) in customCssErrors"
      :key="`err-${index}`"
      class="css-error"
      role="alert"
    >
      {{ t('splitter.customCssError', { line: item.line, column: item.column, message: item.message }) }}
    </p>

    <p
      v-for="(item, index) in customCssWarnings"
      :key="`warn-${index}`"
      class="css-warning"
    >
      {{ t('splitter.customCssWarning', { line: item.line, column: item.column, message: item.message }) }}
    </p>

    <p v-if="customCssConflicts.length > 0" class="css-conflict">
      {{ t('effect.customCssConflict', { props: customCssConflicts.join(', ') }) }}
    </p>

    <details v-if="generatedCss" class="generated-css">
      <summary>{{ t('effect.generatedCss') }}</summary>
      <pre>{{ generatedCss }}</pre>
      <button type="button" class="btn small" @click="copyGeneratedCss">
        {{ t('effect.copyCss') }}
      </button>
    </details>
  </InspectorSection>
</template>

<style scoped>
.section-note {
  margin-bottom: 8px;
  color: var(--muted);
  font-size: 0.73rem;
  line-height: 1.55;
}

.css-input {
  min-height: 104px;
  font-family: monospace;
  font-size: 0.78rem;
}

.css-preset-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin-top: 8px;
}

.css-preset-label {
  color: var(--muted);
  font-size: 0.73rem;
}

.preset-chip {
  padding: 3px 7px;
  font-size: 0.72rem;
}

.css-actions {
  display: flex;
  justify-content: flex-end;
  margin-top: 6px;
}

.css-error {
  margin-top: 8px;
  padding: 5px 8px;
  border-radius: 4px;
  background: var(--danger-soft, rgba(220, 50, 50, 0.12));
  color: var(--danger);
  font-size: 0.73rem;
  line-height: 1.5;
  word-break: break-word;
}

.css-warning {
  margin-top: 8px;
  padding: 5px 8px;
  border-radius: 4px;
  background: var(--warning-soft);
  color: var(--warning);
  font-size: 0.73rem;
  line-height: 1.5;
  word-break: break-word;
}

.css-conflict {
  margin-top: 8px;
  padding: 5px 8px;
  border-radius: 4px;
  background: var(--warning-soft);
  color: var(--warning);
  font-size: 0.73rem;
  line-height: 1.5;
  word-break: break-word;
}

.generated-css {
  margin-top: 10px;
  color: var(--muted);
  font-size: 0.75rem;
}

.generated-css summary {
  cursor: pointer;
}

.generated-css pre {
  margin: 6px 0;
  padding: 6px 8px;
  border: 1px solid var(--border);
  border-radius: 4px;
  background: var(--surface);
  color: var(--text-secondary);
  font-size: 0.72rem;
  white-space: pre-wrap;
  word-break: break-all;
}
</style>
