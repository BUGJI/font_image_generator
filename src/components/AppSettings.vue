<script setup lang="ts">
import { nextTick, ref, watch, onMounted, onUnmounted } from 'vue'
import AboutSettings from '@/components/settings/AboutSettings.vue'
import GeneralSettings from '@/components/settings/GeneralSettings.vue'
import SavingSettings from '@/components/settings/SavingSettings.vue'
import TextSettings from '@/components/settings/TextSettings.vue'
import { resetSettings } from '@/composables/useSettings'
import { confirmAction } from '@/composables/useConfirm'
import { showToast } from '@/composables/useToast'
import { useI18n, type MessageKey } from '@/i18n'

const emit = defineEmits<{ close: [] }>()

const { t, resetLocale } = useI18n()
const activeTab = ref<'general' | 'text' | 'saving' | 'about'>('general')
const dialog = ref<HTMLElement | null>(null)
const contentEl = ref<HTMLElement | null>(null)
const tabButtons = ref<HTMLButtonElement[]>([])
let previousActive: HTMLElement | null = null

const tabs: Array<{
  key: 'general' | 'text' | 'saving' | 'about'
  labelKey: MessageKey
}> = [
  { key: 'general', labelKey: 'settings.general' },
  { key: 'text', labelKey: 'settings.tab.text' },
  { key: 'saving', labelKey: 'settings.tab.saving' },
  { key: 'about', labelKey: 'settings.about' }
]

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
  await nextTick()
  // 聚焦弹窗本身，读屏会先读到标题；按 Tab 再进入第一个控件
  dialog.value?.focus()
})

onUnmounted(() => {
  document.removeEventListener('keydown', onKeydown, true)
  previousActive?.focus()
})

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
          <GeneralSettings v-if="activeTab === 'general'" />
          <TextSettings v-else-if="activeTab === 'text'" />
          <SavingSettings v-else-if="activeTab === 'saving'" />
          <AboutSettings v-else />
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

<style src="./settings/settings-panel.css"></style>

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

</style>
