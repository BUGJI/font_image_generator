<script setup lang="ts">
import { computed } from 'vue'
import NumberField from '@/components/fields/NumberField.vue'
import { useSettings } from '@/composables/useSettings'
import { buildFilename, formatTimestamp } from '@/lib/filename'
import { useI18n } from '@/i18n'

const { t } = useI18n()
const {
  filenameFormat,
  filenameTextMax,
  filenameNumberPad,
  fileConflictMode,
  rememberSaveLocation
} = useSettings()

const exampleTimestamp = formatTimestamp()
const filenameExample = computed(() => buildFilename('Hello', 0, {
  format: filenameFormat.value,
  ext: 'png',
  timestamp: exampleTimestamp,
  maxTextLength: filenameTextMax.value,
  numberPad: filenameNumberPad.value
}))

function applyFilenamePreset(fmt: string) {
  filenameFormat.value = fmt
}
</script>

<template>
  <div class="settings-panel">
    <h3>{{ t('settings.tab.saving') }}</h3>
    <div class="setting-group">
      <h4>{{ t('settings.group.naming') }}</h4>
      <div class="setting-row">
        <span class="setting-label">{{ t('settings.filename') }}</span>
        <input v-model="filenameFormat" class="control" :aria-label="t('settings.filename')" :placeholder="t('settings.filename.placeholder')">
        <p class="hint">{{ t('settings.filename.hint', { ts: '{timestamp}', txt: '{text}', num: '{number}', ext: '{ext}' }) }}</p>
        <p class="filename-example">
          <span>{{ t('settings.filename.example') }}</span>
          <code :title="filenameExample">{{ filenameExample }}</code>
        </p>
        <div class="preset-buttons">
          <button class="btn small" @click="applyFilenamePreset('{timestamp}.{text}.{ext}')">{{ t('settings.filename.preset1') }}</button>
          <button class="btn small" @click="applyFilenamePreset('{timestamp}.{text}{number}.{ext}')">{{ t('settings.filename.preset2') }}</button>
        </div>
      </div>
      <div class="setting-row">
        <NumberField
          v-model="filenameTextMax"
          :label="t('settings.filenameTextMax')"
          :min="10"
          :max="120"
          integer
        />
        <p class="hint">{{ t('settings.filenameTextMax.desc') }}</p>
      </div>
      <div class="setting-row">
        <NumberField
          v-model="filenameNumberPad"
          :label="t('settings.filenameNumberPad')"
          :min="1"
          :max="8"
          integer
        />
        <p class="hint">{{ t('settings.filenameNumberPad.desc') }}</p>
      </div>
    </div>
    <div class="setting-group">
      <h4>{{ t('settings.group.writing') }}</h4>
      <div class="setting-row">
        <span class="setting-label">{{ t('settings.fileConflict') }}</span>
        <select v-model="fileConflictMode" class="control" :aria-label="t('settings.fileConflict')">
          <option value="rename">{{ t('settings.fileConflict.rename') }}</option>
          <option value="overwrite">{{ t('settings.fileConflict.overwrite') }}</option>
          <option value="skip">{{ t('settings.fileConflict.skip') }}</option>
        </select>
        <p class="hint">{{ t('settings.fileConflict.desc') }}</p>
      </div>
      <div class="setting-row">
        <span class="setting-label">{{ t('settings.saveLocation') }}</span>
        <label class="checkbox">
          <input v-model="rememberSaveLocation" type="checkbox">
          <span>{{ t('settings.saveLocation.desc') }}</span>
        </label>
      </div>
    </div>
  </div>
</template>