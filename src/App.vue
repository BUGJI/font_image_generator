<script setup lang="ts">
import { ref, watch, onMounted, onUnmounted } from 'vue'
import AppSettings from '@/components/AppSettings.vue'
import ToastHost from '@/components/ToastHost.vue'
import Splitter from '@/views/Splitter.vue'
import { useSettings, type ThemeMode } from '@/composables/useSettings'
import {
  exportWorkspaceBackup,
  retryWorkspaceSave,
  workspaceSaveState
} from '@/composables/useWorkspace'
import { dismissToast, showToast } from '@/composables/useToast'
import { writeStorage } from '@/lib/storage'
import { useI18n } from '@/i18n'
import ConfirmHost from '@/components/ConfirmHost.vue'

const { t } = useI18n()

const isDark = ref(false)
const isMaximized = ref(false)
const settingsOpen = ref(false)
let offMaximized: (() => void) | undefined

const { themeMode, windowMemory } = useSettings()
const systemTheme = window.matchMedia('(prefers-color-scheme: dark)')

watch(windowMemory, v => {
  window.electronAPI?.setWindowMemoryEnabled(v)
})

// 设置里切换主题后立即生效，不需要重启
watch(themeMode, mode => applyThemeMode(mode))

function applyTheme(dark: boolean) {
  isDark.value = dark
  document.documentElement.classList.toggle('dark', dark)
  writeStorage('theme', dark ? 'dark' : 'light')
}

function applyThemeMode(mode: ThemeMode) {
  if (mode === 'dark') {
    applyTheme(true)
    return
  }
  if (mode === 'light') {
    applyTheme(false)
    return
  }
  applyTheme(systemTheme.matches)
}

function toggleTheme() {
  const next = !isDark.value
  applyTheme(next)
  // 标题栏切换就是一次明确选择，不再把设置里的主题偏好静默改成「上次设置」
  themeMode.value = next ? 'dark' : 'light'
}

function onSystemThemeChange(event: MediaQueryListEvent) {
  if (themeMode.value === 'system') applyTheme(event.matches)
}

function openSettings() {
  // 打开模态层时收起旧 toast，避免它盖在弹窗上
  dismissToast()
  settingsOpen.value = true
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

function retryAutosave() {
  if (retryWorkspaceSave()) {
    showToast(t('status.workspaceSaveRecovered'), { tone: 'success' })
  } else {
    showToast(t('status.workspaceSaveFailed', { error: workspaceSaveState.error }), { tone: 'error' })
  }
}

async function backupWorkspace() {
  const result = await exportWorkspaceBackup()
  if (result.ok) {
    showToast(t('status.workspaceExportDone', { path: result.path ?? '' }), { tone: 'success' })
  } else if (!result.canceled) {
    showToast(t('status.workspaceExportFailed'), { tone: 'error' })
  }
}

onMounted(() => {
  window.electronAPI?.setWindowMemoryEnabled(windowMemory.value)

  applyThemeMode(themeMode.value)
  systemTheme.addEventListener('change', onSystemThemeChange)

  offMaximized = window.electronAPI?.onMaximizedChange(max => (isMaximized.value = max))
})

onUnmounted(() => {
  systemTheme.removeEventListener('change', onSystemThemeChange)
  offMaximized?.()
})
</script>

<template>
  <div class="app">
    <header class="app-header">
      <div class="app-brand">
        <svg class="app-logo" viewBox="0 0 1024 1024" aria-hidden="true">
          <g transform="translate(512 512) scale(1.12) translate(-512 -512)">
            <path fill="currentColor" d="M342 297 H682 V407 H452 V460 H622 V570 H452 V727 H342 Z" />
          </g>
        </svg>
        <span class="app-title">{{ t('app.title') }}</span>
      </div>
      <div class="titlebar-controls">
        <div
          v-if="workspaceSaveState.status === 'error'"
          class="autosave-warning"
          role="status"
          :title="workspaceSaveState.error"
        >
          <span class="autosave-warning-text">{{ t('titlebar.autosaveFailed') }}</span>
          <button type="button" class="autosave-action" @click="retryAutosave">
            {{ t('titlebar.retry') }}
          </button>
          <button type="button" class="autosave-action" @click="backupWorkspace">
            {{ t('titlebar.exportBackup') }}
          </button>
        </div>
        <button class="tb-btn" :title="t('titlebar.settings')" :aria-label="t('titlebar.settings')" @click="openSettings">
          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <circle cx="12" cy="12" r="3"></circle>
            <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.01a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h.01a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.01a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"></path>
          </svg>
        </button>
        <button class="tb-btn" :title="t('titlebar.toggleThemeHint')" :aria-label="t('titlebar.toggleTheme')" :aria-pressed="isDark" @click="toggleTheme">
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
        <button class="tb-btn" :title="t('titlebar.minimize')" :aria-label="t('titlebar.minimize')" @click="minimize">
          <svg viewBox="0 0 10 10" width="10" height="10" fill="none" stroke="currentColor" stroke-width="1">
            <line x1="0" y1="5" x2="10" y2="5"></line>
          </svg>
        </button>
        <button class="tb-btn" :title="isMaximized ? t('titlebar.restore') : t('titlebar.maximize')" :aria-label="isMaximized ? t('titlebar.restore') : t('titlebar.maximize')" @click="toggleMaximize">
          <svg v-if="!isMaximized" viewBox="0 0 10 10" width="10" height="10" fill="none" stroke="currentColor" stroke-width="1">
            <rect x="0.5" y="0.5" width="9" height="9"></rect>
          </svg>
          <svg v-else viewBox="0 0 10 10" width="10" height="10" fill="none" stroke="currentColor" stroke-width="1">
            <rect x="0.5" y="2.5" width="7" height="7"></rect>
            <path d="M2.5 2.5 V0.5 H9.5 V7.5 H7.5"></path>
          </svg>
        </button>
        <button class="tb-btn close" :title="t('titlebar.close')" :aria-label="t('titlebar.close')" @click="closeWindow">
          <svg viewBox="0 0 10 10" width="10" height="10" fill="none" stroke="currentColor" stroke-width="1">
            <line x1="0" y1="0" x2="10" y2="10"></line>
            <line x1="10" y1="0" x2="0" y2="10"></line>
          </svg>
        </button>
      </div>
    </header>
    <main class="app-main">
      <Splitter />
    </main>

    <AppSettings v-if="settingsOpen" @close="settingsOpen = false" />
    <ConfirmHost />
    <ToastHost />
  </div>
</template>

<style scoped>
.app {
  height: 100dvh;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.app-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  height: var(--header-height);
  padding-left: 14px;
  background: var(--surface);
  border-bottom: 1px solid var(--border);
  -webkit-app-region: drag;
  user-select: none;
  flex: none;
}

.app-brand {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.app-logo {
  width: 17px;
  height: 17px;
  flex: none;
  color: var(--accent);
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

.autosave-warning {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 0 10px;
  color: var(--danger);
  font-size: 0.76rem;
  -webkit-app-region: no-drag;
}

.autosave-warning-text {
  max-width: 200px;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.autosave-action {
  padding: 3px 8px;
  border: 1px solid var(--danger);
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--danger);
  font-size: 0.72rem;
  cursor: pointer;
}

.autosave-action:hover {
  background: var(--danger);
  color: var(--danger-contrast);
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
  min-height: 0;
  padding: 0;
  overflow: hidden;
}
</style>
