<script setup lang="ts">
import { RouterView } from 'vue-router'
import { ref, watch, onMounted, onUnmounted } from 'vue'
import AppSettings from '@/components/AppSettings.vue'
import { useSettings } from '@/composables/useSettings'
import { useI18n } from '@/i18n'

const { t } = useI18n()

const isDark = ref(false)
const isMaximized = ref(false)
const settingsOpen = ref(false)
let offMaximized: (() => void) | undefined

const { themeMode, windowMemory } = useSettings()

watch(windowMemory, v => {
  window.electronAPI?.setWindowMemoryEnabled(v)
})

function applyTheme(dark: boolean) {
  isDark.value = dark
  document.documentElement.classList.toggle('dark', dark)
  localStorage.setItem('theme', dark ? 'dark' : 'light')
}

function toggleTheme() {
  applyTheme(!isDark.value)
}

function minimize() {
  window.electronAPI?.minimizeWindow()
}

function toggleMaximize() {
  window.electronAPI?.toggleMaximizeWindow()
}

function closeWindow() {
  window.electronAPI?.closeWindow()
}

onMounted(() => {
  window.electronAPI?.setWindowMemoryEnabled(windowMemory.value)

  if (themeMode.value === 'dark') applyTheme(true)
  else if (themeMode.value === 'light') applyTheme(false)
  else {
    const saved = localStorage.getItem('theme')
    if (saved === 'dark') applyTheme(true)
    else if (saved === 'light') applyTheme(false)
    else applyTheme(window.matchMedia('(prefers-color-scheme: dark)').matches)
  }

  offMaximized = window.electronAPI?.onMaximizedChange(max => (isMaximized.value = max))
})

onUnmounted(() => {
  offMaximized?.()
})
</script>

<template>
  <div class="app">
    <header class="app-header" @dblclick="toggleMaximize">
      <span class="app-title">{{ t('app.title') }}</span>
      <div class="titlebar-controls">
        <button class="tb-btn" :title="t('titlebar.settings')" @click="settingsOpen = true">
          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <circle cx="12" cy="12" r="3"></circle>
            <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.01a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h.01a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.01a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"></path>
          </svg>
        </button>
        <button class="tb-btn" :title="t('titlebar.toggleTheme')" @click="toggleTheme">
          <svg v-if="!isDark" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
            <circle cx="12" cy="12" r="4"></circle>
            <line x1="12" y1="2" x2="12" y2="4"></line>
            <line x1="12" y1="20" x2="12" y2="22"></line>
            <line x1="4.9" y1="4.9" x2="6.3" y2="6.3"></line>
            <line x1="17.7" y1="17.7" x2="19.1" y2="19.1"></line>
            <line x1="2" y1="12" x2="4" y2="12"></line>
            <line x1="20" y1="12" x2="22" y2="12"></line>
            <line x1="4.9" y1="19.1" x2="6.3" y2="17.7"></line>
            <line x1="17.7" y1="6.3" x2="19.1" y2="4.9"></line>
          </svg>
          <svg v-else viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path>
          </svg>
        </button>
        <button class="tb-btn" :title="t('titlebar.minimize')" @click="minimize">
          <svg viewBox="0 0 10 10" width="10" height="10" fill="none" stroke="currentColor" stroke-width="1">
            <line x1="0" y1="5" x2="10" y2="5"></line>
          </svg>
        </button>
        <button class="tb-btn" :title="isMaximized ? t('titlebar.restore') : t('titlebar.maximize')" @click="toggleMaximize">
          <svg v-if="!isMaximized" viewBox="0 0 10 10" width="10" height="10" fill="none" stroke="currentColor" stroke-width="1">
            <rect x="0.5" y="0.5" width="9" height="9"></rect>
          </svg>
          <svg v-else viewBox="0 0 10 10" width="10" height="10" fill="none" stroke="currentColor" stroke-width="1">
            <rect x="0.5" y="2.5" width="7" height="7"></rect>
            <path d="M2.5 2.5 V0.5 H9.5 V7.5 H7.5"></path>
          </svg>
        </button>
        <button class="tb-btn close" :title="t('titlebar.close')" @click="closeWindow">
          <svg viewBox="0 0 10 10" width="10" height="10" fill="none" stroke="currentColor" stroke-width="1">
            <line x1="0" y1="0" x2="10" y2="10"></line>
            <line x1="10" y1="0" x2="0" y2="10"></line>
          </svg>
        </button>
      </div>
    </header>
    <main class="app-main">
      <RouterView />
    </main>

    <AppSettings v-if="settingsOpen" @close="settingsOpen = false" />
  </div>
</template>

<style scoped>
.app {
  height: 100vh;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.app-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  height: 42px;
  padding-left: 14px;
  background: var(--surface);
  border-bottom: 1px solid var(--border);
  -webkit-app-region: drag;
  user-select: none;
  flex: none;
}

.app-title {
  font-size: 0.9rem;
  color: var(--text);
}

.titlebar-controls {
  display: flex;
  align-self: stretch;
  -webkit-app-region: no-drag;
}

.tb-btn {
  width: 46px;
  height: 100%;
  border: none;
  background: transparent;
  color: var(--text-secondary);
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
}

.tb-btn:hover {
  background: rgba(0, 0, 0, 0.08);
}

:global(:root.dark) .tb-btn:hover {
  background: rgba(255, 255, 255, 0.12);
}

.tb-btn.close:hover {
  background: #e81123;
  color: #fff;
}

.app-main {
  flex: 1;
  padding: 20px;
  overflow: auto;
}

@media (max-width: 800px) {
  .app-main {
    padding: 12px;
  }
}
</style>
