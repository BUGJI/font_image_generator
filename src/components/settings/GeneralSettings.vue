<script setup lang="ts">
import RangeField from '@/components/fields/RangeField.vue'
import { useSettings } from '@/composables/useSettings'
import { useI18n, SUPPORTED_LOCALES, type Locale, type MessageKey } from '@/i18n'

const { t, locale } = useI18n()
const { themeMode, windowMemory, previewAutoplay, previewInterval } = useSettings()
const locales: Locale[] = SUPPORTED_LOCALES

const localeLabelKeys: Record<Locale, MessageKey> = {
  'zh-CN': 'lang.zh-CN',
  en: 'lang.en',
  ko: 'lang.ko'
}
</script>

<template>
  <div class="settings-panel">
    <h3>{{ t('settings.general') }}</h3>
    <div class="setting-group">
      <h4>{{ t('settings.group.interface') }}</h4>
      <div class="setting-row">
        <span class="setting-label">{{ t('settings.language') }}</span>
        <select v-model="locale" class="control" :aria-label="t('settings.language')">
          <option v-for="l in locales" :key="l" :value="l">{{ t(localeLabelKeys[l]) }}</option>
        </select>
      </div>
      <div class="setting-row">
        <span class="setting-label">{{ t('settings.theme') }}</span>
        <div class="radio-group" role="radiogroup" :aria-label="t('settings.theme')">
          <label class="radio"><input type="radio" value="system" v-model="themeMode"><span>{{ t('settings.theme.system') }}</span></label>
          <label class="radio"><input type="radio" value="light" v-model="themeMode"><span>{{ t('settings.theme.light') }}</span></label>
          <label class="radio"><input type="radio" value="dark" v-model="themeMode"><span>{{ t('settings.theme.dark') }}</span></label>
        </div>
      </div>
      <div class="setting-row">
        <span class="setting-label">{{ t('settings.windowMemory') }}</span>
        <label class="checkbox">
          <input v-model="windowMemory" type="checkbox">
          <span>{{ t('settings.windowMemory.desc') }}</span>
        </label>
      </div>
    </div>
    <div class="setting-group">
      <h4>{{ t('settings.group.preview') }}</h4>
      <div class="setting-row">
        <span class="setting-label">{{ t('settings.previewAutoplay') }}</span>
        <label class="checkbox">
          <input v-model="previewAutoplay" type="checkbox">
          <span>{{ t('settings.previewAutoplay.desc') }}</span>
        </label>
      </div>
      <div class="setting-row">
        <RangeField
          v-model="previewInterval"
          :label="t('settings.previewInterval')"
          :min="0.5"
          :max="10"
          :step="0.5"
          :wheel-step="0.5"
          :unit="t('settings.previewInterval.unit')"
          :disabled="!previewAutoplay"
        />
        <p v-if="!previewAutoplay" class="hint">
          {{ t('settings.previewInterval.disabled') }}
        </p>
      </div>
    </div>
  </div>
</template>