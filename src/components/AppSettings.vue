<script setup lang="ts">
import { computed, nextTick, ref, watch, onMounted, onUnmounted } from 'vue'
import NumberField from '@/components/fields/NumberField.vue'
import RangeField from '@/components/fields/RangeField.vue'
import { resetSettings, useSettings } from '@/composables/useSettings'
import { confirmAction } from '@/composables/useConfirm'
import { showToast } from '@/composables/useToast'
import { buildFilename, formatTimestamp } from '@/lib/filename'
import { useI18n, SUPPORTED_LOCALES, type Locale } from '@/i18n'

const emit = defineEmits<{ close: [] }>()

const {
  themeMode,
  filenameFormat,
  windowMemory,
  rememberSaveLocation,
  preferAppLangForFontNames,
  dedupeMode,
  splitMode,
  ignorePunctuation,
  previewInterval,
  previewAutoplay,
  fileConflictMode,
  filenameTextMax,
  filenameNumberPad
} = useSettings()
const { t, locale, resetLocale } = useI18n()
const activeTab = ref<'general' | 'text' | 'saving' | 'about'>('general')
const appInfo = ref<AppInfo | null>(null)
const dialog = ref<HTMLElement | null>(null)
const contentEl = ref<HTMLElement | null>(null)
const tabButtons = ref<HTMLButtonElement[]>([])
let previousActive: HTMLElement | null = null

const locales: Locale[] = SUPPORTED_LOCALES

const exampleTimestamp = formatTimestamp()

const filenameExample = computed(() => buildFilename('Hello', 0, {
  format: filenameFormat.value,
  ext: 'png',
  timestamp: exampleTimestamp,
  maxTextLength: filenameTextMax.value,
  numberPad: filenameNumberPad.value
}))

const tabs = [
  { key: 'general' as const, labelKey: 'settings.general' },
  { key: 'text' as const, labelKey: 'settings.tab.text' },
  { key: 'saving' as const, labelKey: 'settings.tab.saving' },
  { key: 'about' as const, labelKey: 'settings.about' }
]

function applyFilenamePreset(fmt: string) {
  filenameFormat.value = fmt
}

watch(activeTab, () => {
  // 切换标签后回到顶部，避免沿用上一个页面的滚动位置
  contentEl.value?.scrollTo({ top: 0 })
})

function onTabKeydown(e: KeyboardEvent, index: number) {
  const count = tabs.length
  let next = index
  if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = (index + 1) % count
  else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = (index - 1 + count) % count
  else if (e.key === 'Home') next = 0
  else if (e.key === 'End') next = count - 1
  else return
  e.preventDefault()
  const tab = tabs[next]
  if (!tab) return
  activeTab.value = tab.key
  void nextTick(() => tabButtons.value[next]?.focus())
}

function focusableElements() {
  if (!dialog.value) return []
  return Array.from(dialog.value.querySelectorAll<HTMLElement>(
    'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])'
  )).filter(el => el.offsetParent !== null)
}

function onKeydown(e: KeyboardEvent) {
  // 恢复默认等操作会打开应用内确认框，此时 Escape / Tab 交给确认框处理
  if (document.querySelector('.confirm-overlay')) return
  if (e.key === 'Escape') {
    e.stopPropagation()
    emit('close')
    return
  }
  if (e.key !== 'Tab') return
  const elements = focusableElements()
  if (elements.length === 0) return
  const first = elements[0]
  const last = elements[elements.length - 1]
  const active = document.activeElement
  if (e.shiftKey && (active === first || !dialog.value?.contains(active))) {
    e.preventDefault()
    last.focus()
  } else if (!e.shiftKey && (active === last || !dialog.value?.contains(active))) {
    e.preventDefault()
    first.focus()
  }
}

onMounted(async () => {
  previousActive = document.activeElement as HTMLElement | null
  // 捕获阶段先于确认框的冒泡监听执行，确认框打开时可以完全让出键盘处理
  document.addEventListener('keydown', onKeydown, true)
  appInfo.value = (await window.electronAPI?.getAppInfo()) ?? null
  await nextTick()
  // 聚焦弹窗本身，读屏会先读到标题；按 Tab 再进入第一个控件
  dialog.value?.focus()
})

onUnmounted(() => {
  document.removeEventListener('keydown', onKeydown, true)
  previousActive?.focus()
})

function openDevTools() {
  window.electronAPI?.openDevTools()
}

async function resetAllSettings() {
  const confirmed = await confirmAction({
    title: t('settings.resetAll'),
    message: t('settings.resetAllConfirm'),
    tone: 'danger'
  })
  if (!confirmed) return
  resetSettings()
  resetLocale()
  showToast(t('settings.resetAllDone'), { tone: 'success' })
}
</script>

<template>
  <div class="settings-overlay" @click.self="emit('close')">
    <div
      ref="dialog"
      class="settings-dialog"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-title"
      tabindex="-1"
    >
      <header class="settings-header">
        <h2 id="settings-title">{{ t('settings.title') }}</h2>
        <button class="icon-btn" :title="t('settings.close')" @click="emit('close')">
          <svg viewBox="0 0 10 10" width="10" height="10" fill="none" stroke="currentColor" stroke-width="1">
            <line x1="0" y1="0" x2="10" y2="10"></line>
            <line x1="10" y1="0" x2="0" y2="10"></line>
          </svg>
        </button>
      </header>
      <div class="settings-body">
        <nav class="settings-tabs" role="tablist" :aria-label="t('settings.title')">
          <button
            v-for="(tab, index) in tabs"
            :id="`settings-tab-${tab.key}`"
            :key="tab.key"
            ref="tabButtons"
            class="settings-tab"
            role="tab"
            :aria-selected="activeTab === tab.key"
            aria-controls="settings-panel"
            :tabindex="activeTab === tab.key ? 0 : -1"
            :class="{ active: activeTab === tab.key }"
            @click="activeTab = tab.key"
            @keydown="onTabKeydown($event, index)"
          >
            {{ t(tab.labelKey) }}
          </button>
        </nav>
        <div
          ref="contentEl"
          id="settings-panel"
          class="settings-content"
          role="tabpanel"
          :aria-labelledby="`settings-tab-${activeTab}`"
        >
          <div v-if="activeTab === 'general'">
            <h3>{{ t('settings.general') }}</h3>
            <div class="setting-group">
              <h4>{{ t('settings.group.interface') }}</h4>
              <div class="setting-row">
                <span class="setting-label">{{ t('settings.language') }}</span>
                <select v-model="locale" class="control" :aria-label="t('settings.language')">
                  <option v-for="l in locales" :key="l" :value="l">{{ t(`lang.${l}`) }}</option>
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
          <div v-else-if="activeTab === 'text'">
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
          <div v-else-if="activeTab === 'saving'">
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
          <div v-else>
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
        </div>
      </div>
      <footer class="settings-footer">
        <button type="button" class="btn ghost" @click="resetAllSettings">
          {{ t('settings.resetAll') }}
        </button>
        <button type="button" class="btn primary" @click="emit('close')">
          {{ t('settings.done') }}
        </button>
      </footer>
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
  display: flex;
  flex-direction: column;
  width: min(720px, 90vw);
  height: min(560px, 85vh);
  max-height: 90vh;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-lg);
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
  flex: 1;
  min-height: 0;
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
  min-width: 0;
  padding: 16px 18px;
  overflow-y: auto;
}

.settings-footer {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 18px;
  border-top: 1px solid var(--border);
}

@media (max-width: 640px) {
  .settings-body {
    flex-direction: column;
  }

  .settings-tabs {
    flex-direction: row;
    width: auto;
    overflow-x: auto;
    border-right: none;
    border-bottom: 1px solid var(--border);
  }

  .settings-tab {
    white-space: nowrap;
  }
}

.settings-content h3 {
  font-size: 0.95rem;
  color: var(--accent);
  margin-bottom: 14px;
}

.setting-row {
  margin-bottom: 18px;
}

.setting-group {
  margin-bottom: 22px;
}

.setting-group h4 {
  font-size: 0.78rem;
  font-weight: 600;
  color: var(--muted);
  text-transform: uppercase;
  letter-spacing: 0.06em;
  margin: 0 0 12px;
  padding-bottom: 4px;
  border-bottom: 1px solid var(--border);
}

.setting-group h4:not(:first-child) {
  margin-top: 4px;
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

.group-hint {
  margin: 0 0 14px;
}

.filename-example {
  display: flex;
  align-items: baseline;
  gap: 6px;
  margin-top: 6px;
  color: var(--muted);
  font-size: 0.75rem;
}

.filename-example code {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  color: var(--text-secondary);
  font-family: monospace;
  font-size: 0.74rem;
}

.about-info + .setting-group {
  margin-top: 22px;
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

.btn.ghost {
  border-color: var(--border-strong);
  color: var(--text-secondary);
}

.btn.ghost:hover {
  background: var(--surface-2);
  color: var(--text);
}

.btn.primary {
  background: var(--accent);
  color: var(--accent-contrast);
}

.btn.primary:hover {
  background: var(--accent);
  color: var(--accent-contrast);
  filter: brightness(1.08);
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
