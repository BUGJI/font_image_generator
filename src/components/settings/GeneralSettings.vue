<script setup lang="ts">
import { ref } from 'vue'
import RangeField from '@/components/fields/RangeField.vue'
import { useSettings } from '@/composables/useSettings'
import { confirmAction } from '@/composables/useConfirm'
import { showToast } from '@/composables/useToast'
import {
  WORKSPACE_VERSION,
  clearWorkspaceStorage,
  exportWorkspaceBackup,
  importWorkspaceFromText,
  previewWorkspaceImport
} from '@/composables/useWorkspace'
import { useI18n, SUPPORTED_LOCALES, type Locale, type MessageKey } from '@/i18n'
import { MAX_TOTAL_PIXELS } from '@/lib/budget'

const { t, locale } = useI18n()
const budgetMegapixels = Math.round(MAX_TOTAL_PIXELS / 1024 / 1024)
const fileInput = ref<HTMLInputElement | null>(null)

async function backupWorkspace() {
  const result = await exportWorkspaceBackup()
  if (result.ok) {
    showToast(t('status.workspaceExportDone', { path: result.path ?? '' }), { tone: 'success' })
  } else if (!result.canceled) {
    showToast(t('status.workspaceExportFailed'), { tone: 'error' })
  }
}

function chooseWorkspaceFile() {
  fileInput.value?.click()
}

function formatImportIssues(
  issues?: { path?: string; message: string }[],
  fallback?: string
): string {
  if (!issues || issues.length === 0) return fallback ?? ''
  return issues
    .slice(0, 3)
    .map(item => (item.path ? `${item.path}: ${item.message}` : item.message))
    .join('; ')
}

async function onWorkspaceFileChange(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  let text: string
  try {
    text = await file.text()
  } catch {
    showToast(t('settings.workspaceImportFailed'), { tone: 'error' })
    return
  }
  const preview = previewWorkspaceImport(text)
  if (!preview.ok) {
    const details = formatImportIssues(preview.issues, preview.error)
    showToast(t('settings.workspaceImportFailedDetail', { details }), { tone: 'error', duration: 10000 })
    return
  }
  const details: string[] = [t('settings.workspaceImportConfirm')]
  if (preview.migratedFrom) {
    details.push(t('settings.workspaceImportMigrate', {
      from: preview.migratedFrom,
      to: WORKSPACE_VERSION
    }))
  }
  if (preview.hasFont && preview.fontLabel) {
    details.push(t('settings.workspaceImportFont', { name: preview.fontLabel }))
  }
  const confirmed = await confirmAction({
    title: t('settings.importWorkspace'),
    message: details.join(' '),
    tone: 'danger'
  })
  if (!confirmed) return
  const result = importWorkspaceFromText(text)
  if (!result.ok) {
    const detail = formatImportIssues(result.issues, result.error)
    showToast(t('settings.workspaceImportFailedDetail', { details: detail }), { tone: 'error', duration: 10000 })
    return
  }
  showToast(t('settings.workspaceImportDone'), { tone: 'success' })
  setTimeout(() => location.reload(), 300)
}

async function resetStoredWorkspace() {
  const confirmed = await confirmAction({
    title: t('settings.resetWorkspace'),
    message: t('settings.resetWorkspaceConfirm'),
    tone: 'danger'
  })
  if (!confirmed) return
  clearWorkspaceStorage()
  location.reload()
}
const { themeMode, windowMemory, previewAutoplay, previewInterval, ignorePixelBudget } = useSettings()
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
    <div class="setting-group">
      <h4>{{ t('settings.group.performance') }}</h4>
      <div class="setting-row">
        <span class="setting-label">{{ t('settings.ignorePixelBudget') }}</span>
        <label class="checkbox">
          <input v-model="ignorePixelBudget" type="checkbox">
          <span>{{ t('settings.ignorePixelBudget.desc') }}</span>
        </label>
        <p class="hint" :class="{ warning: ignorePixelBudget }">
          {{ t('settings.ignorePixelBudget.hint', { megapixels: budgetMegapixels }) }}
        </p>
      </div>
    </div>
    <div class="setting-group">
      <h4>{{ t('settings.group.workspace') }}</h4>
      <div class="setting-row">
        <span class="setting-label">{{ t('settings.workspace') }}</span>
        <div class="preset-buttons">
          <button type="button" class="btn small" @click="backupWorkspace">
            {{ t('settings.exportWorkspace') }}
          </button>
          <button type="button" class="btn small" @click="chooseWorkspaceFile">
            {{ t('settings.importWorkspace') }}
          </button>
          <button type="button" class="btn small" @click="resetStoredWorkspace">
            {{ t('settings.resetWorkspace') }}
          </button>
          <input
            ref="fileInput"
            type="file"
            accept="application/json,.json"
            class="visually-hidden"
            tabindex="-1"
            @change="onWorkspaceFileChange"
          >
        </div>
        <p class="hint">{{ t('settings.workspace.desc') }}</p>
      </div>
    </div>
  </div>
</template>