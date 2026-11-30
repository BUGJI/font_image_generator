<script setup lang="ts">
import { useSettings } from '@/composables/useSettings'
import { useI18n } from '@/i18n'

const { t } = useI18n()
const { splitMode, ignorePunctuation, dedupeMode, preferAppLangForFontNames } = useSettings()
</script>

<template>
  <div class="settings-panel">
    <h3>{{ t('settings.tab.text') }}</h3>
    <div class="setting-group">
      <h4>{{ t('settings.group.text') }}</h4>
      <p class="hint group-hint">{{ t('settings.textSyncHint') }}</p>
      <div class="setting-row">
        <span class="setting-label">{{ t('settings.splitMode') }}</span>
        <select v-model="splitMode" class="control" :aria-label="t('settings.splitMode')">
          <option value="char">{{ t('splitter.modeChar') }}</option>
          <option value="word">{{ t('splitter.modeWord') }}</option>
          <option value="line">{{ t('splitter.modeLine') }}</option>
        </select>
      </div>
      <div class="setting-row">
        <span class="setting-label">{{ t('splitter.ignorePunctuation') }}</span>
        <label class="checkbox">
          <input v-model="ignorePunctuation" type="checkbox">
          <span>{{ t('settings.ignorePunctuation.desc') }}</span>
        </label>
      </div>
      <div class="setting-row">
        <span class="setting-label">{{ t('settings.dedupe') }}</span>
        <select v-model="dedupeMode" class="control" :aria-label="t('settings.dedupe')">
          <option value="strict">{{ t('settings.dedupe.strict') }}</option>
          <option value="ignoreCase">{{ t('settings.dedupe.ignoreCase') }}</option>
          <option value="none">{{ t('settings.dedupe.none') }}</option>
        </select>
        <p class="hint">{{ t('settings.dedupe.desc') }}</p>
      </div>
    </div>
    <div class="setting-group">
      <h4>{{ t('settings.group.fonts') }}</h4>
      <div class="setting-row">
        <span class="setting-label">{{ t('settings.fontNameLanguage') }}</span>
        <label class="checkbox">
          <input v-model="preferAppLangForFontNames" type="checkbox">
          <span>{{ t('settings.fontNameLanguage.desc') }}</span>
        </label>
      </div>
    </div>
  </div>
</template>