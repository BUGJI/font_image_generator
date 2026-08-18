<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { useSettings } from '@/composables/useSettings'

const emit = defineEmits<{ close: [] }>()

const { themeMode, filenameFormat, windowMemory } = useSettings()
const activeTab = ref<'general' | 'dev' | 'about'>('general')
const appInfo = ref<AppInfo | null>(null)

const tabs = [
  { key: 'general' as const, label: '常规' },
  { key: 'dev' as const, label: '开发者模式' },
  { key: 'about' as const, label: '关于' }
]

function applyFilenamePreset(fmt: string) {
  filenameFormat.value = fmt
}

onMounted(async () => {
  appInfo.value = (await window.electronAPI?.getAppInfo()) ?? null
})

function openDevTools() {
  window.electronAPI?.openDevTools()
}
</script>

<template>
  <div class="settings-overlay" @click.self="emit('close')">
    <div class="settings-dialog">
      <header class="settings-header">
        <h2>设置</h2>
        <button class="icon-btn" title="关闭" @click="emit('close')">
          <svg viewBox="0 0 10 10" width="10" height="10" fill="none" stroke="currentColor" stroke-width="1">
            <line x1="0" y1="0" x2="10" y2="10"></line>
            <line x1="10" y1="0" x2="0" y2="10"></line>
          </svg>
        </button>
      </header>
      <div class="settings-body">
        <nav class="settings-tabs">
          <button
            v-for="tab in tabs"
            :key="tab.key"
            class="settings-tab"
            :class="{ active: activeTab === tab.key }"
            @click="activeTab = tab.key"
          >
            {{ tab.label }}
          </button>
        </nav>
        <div class="settings-content">
          <div v-if="activeTab === 'general'">
            <h3>常规</h3>
            <div class="setting-row">
              <span class="setting-label">默认主题</span>
              <div class="radio-group">
                <label class="radio"><input type="radio" value="dark" v-model="themeMode"><span>默认暗色</span></label>
                <label class="radio"><input type="radio" value="light" v-model="themeMode"><span>默认亮色</span></label>
                <label class="radio"><input type="radio" value="last" v-model="themeMode"><span>上次设置</span></label>
              </div>
            </div>
            <div class="setting-row">
              <span class="setting-label">文件名偏好</span>
              <input v-model="filenameFormat" class="control" placeholder="{timestamp}.{text}.{ext}">
              <p class="hint">可用占位符：<code>{timestamp}</code> 时间戳 · <code>{text}</code> 文字 · <code>{number}</code> 文字编号（8 位）· <code>{ext}</code> 扩展名</p>
              <div class="preset-buttons">
                <button class="btn small" @click="applyFilenamePreset('{timestamp}.{text}.{ext}')">预设 1：时间戳.文字.扩展名</button>
                <button class="btn small" @click="applyFilenamePreset('{timestamp}.{text}{number}.{ext}')">预设 2：时间戳.文字编号(8位).扩展名</button>
              </div>
            </div>
            <div class="setting-row">
              <span class="setting-label">窗口大小记忆</span>
              <label class="checkbox">
                <input v-model="windowMemory" type="checkbox">
                <span>启用后记忆窗口大小、最大化与全屏状态</span>
              </label>
            </div>
          </div>
          <div v-else-if="activeTab === 'dev'">
            <h3>开发者模式</h3>
            <div class="setting-row">
              <span class="setting-label">浏览器调试工具</span>
              <button class="btn" @click="openDevTools">启动浏览器调试工具</button>
            </div>
          </div>
          <div v-else>
            <h3>关于</h3>
            <div class="about-info">
              <p class="app-name">字体生成工具</p>
              <ul class="about-list">
                <li><span>应用版本</span><b>{{ appInfo?.version ?? '-' }}</b></li>
                <li><span>Electron</span><b>{{ appInfo?.electron ?? '-' }}</b></li>
                <li><span>Chromium</span><b>{{ appInfo?.chrome ?? '-' }}</b></li>
                <li><span>Node.js</span><b>{{ appInfo?.node ?? '-' }}</b></li>
                <li><span>平台</span><b>{{ appInfo?.platform ?? '-' }}</b></li>
              </ul>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.settings-overlay {
  position: fixed;
  inset: 0;
  z-index: 300;
  background: rgba(0, 0, 0, 0.45);
  display: flex;
  align-items: center;
  justify-content: center;
}

.settings-dialog {
  width: 560px;
  max-width: calc(100vw - 48px);
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 10px;
  box-shadow: 0 12px 40px rgba(0, 0, 0, 0.25);
  overflow: hidden;
}

.settings-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 14px 18px;
  border-bottom: 1px solid var(--border);
}

.settings-header h2 {
  font-size: 1rem;
  color: var(--text);
}

.icon-btn {
  width: 28px;
  height: 28px;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: var(--text-secondary);
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
}

.icon-btn:hover {
  background: var(--surface-2);
}

.settings-body {
  display: flex;
  min-height: 300px;
}

.settings-tabs {
  display: flex;
  flex-direction: column;
  width: 130px;
  padding: 12px 8px;
  gap: 2px;
  border-right: 1px solid var(--border);
  background: var(--surface-2);
}

.settings-tab {
  padding: 8px 12px;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: var(--text-secondary);
  cursor: pointer;
  text-align: left;
  font-size: 0.85rem;
}

.settings-tab:hover {
  background: var(--border);
  color: var(--text);
}

.settings-tab.active {
  background: var(--accent);
  color: var(--accent-contrast);
}

.settings-content {
  flex: 1;
  padding: 16px 18px;
  overflow-y: auto;
}

.settings-content h3 {
  font-size: 0.95rem;
  color: var(--accent);
  margin-bottom: 14px;
}

.setting-row {
  margin-bottom: 18px;
}

.setting-label {
  display: block;
  font-size: 0.85rem;
  color: var(--text-secondary);
  margin-bottom: 10px;
}

.control {
  width: 100%;
  padding: 6px 8px;
  border: 1px solid var(--border-strong);
  border-radius: 6px;
  font: inherit;
  color: var(--text);
  background: var(--surface);
}

.control::placeholder {
  color: var(--muted);
}

.hint {
  font-size: 0.75rem;
  color: var(--muted);
  margin-top: 6px;
  line-height: 1.7;
}

.hint code {
  background: var(--surface-2);
  border: 1px solid var(--border);
  border-radius: 4px;
  padding: 1px 5px;
  font-size: 0.72rem;
}

.preset-buttons {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 10px;
}

.checkbox {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 0.85rem;
  color: var(--text);
  cursor: pointer;
}

.checkbox input {
  accent-color: var(--accent);
}

.btn.small {
  padding: 4px 10px;
  font-size: 0.75rem;
}

.radio-group {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.radio {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 0.85rem;
  color: var(--text);
  cursor: pointer;
}

.radio input {
  accent-color: var(--accent);
}

.btn {
  padding: 6px 12px;
  font-size: 0.85rem;
  cursor: pointer;
  border: 1px solid var(--accent);
  background: transparent;
  color: var(--accent);
  border-radius: 6px;
}

.btn:hover {
  background: var(--accent);
  color: var(--accent-contrast);
}

.about-info .app-name {
  font-size: 1rem;
  color: var(--text);
  font-weight: 600;
  margin-bottom: 10px;
}

.about-list {
  list-style: none;
}

.about-list li {
  display: flex;
  justify-content: space-between;
  padding: 6px 0;
  font-size: 0.85rem;
  color: var(--text-secondary);
  border-bottom: 1px solid var(--border);
}

.about-list li b {
  color: var(--text);
  font-weight: 500;
}
</style>
