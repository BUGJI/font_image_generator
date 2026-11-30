<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useI18n } from '@/i18n'

const { t } = useI18n()
const appInfo = ref<AppInfo | null>(null)

onMounted(async () => {
  appInfo.value = (await window.electronAPI?.getAppInfo()) ?? null
})

function openDevTools() {
  window.electronAPI?.openDevTools()
}
</script>

<template>
  <div class="settings-panel">
    <h3>{{ t('settings.about') }}</h3>
    <div class="about-info">
      <p class="app-name">{{ t('app.title') }}</p>
      <ul class="about-list">
        <li><span>{{ t('settings.about.appVersion') }}</span><b>{{ appInfo?.version ?? '-' }}</b></li>
        <li><span>Electron</span><b>{{ appInfo?.electron ?? '-' }}</b></li>
        <li><span>Chromium</span><b>{{ appInfo?.chrome ?? '-' }}</b></li>
        <li><span>Node.js</span><b>{{ appInfo?.node ?? '-' }}</b></li>
        <li><span>{{ t('settings.about.platform') }}</span><b>{{ appInfo?.platform ?? '-' }}</b></li>
      </ul>
    </div>
    <div class="setting-group">
      <h4>{{ t('settings.group.diagnostics') }}</h4>
      <div class="setting-row">
        <span class="setting-label">{{ t('settings.devtools') }}</span>
        <button class="btn" @click="openDevTools">{{ t('settings.devtools.open') }}</button>
      </div>
    </div>
  </div>
</template>