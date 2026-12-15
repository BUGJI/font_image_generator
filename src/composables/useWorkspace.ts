import { reactive, ref, onUnmounted } from 'vue'
import { readStorage, removeStorage, tryWriteStorage } from '@/lib/storage'
import {
  WORKSPACE_VERSION,
  parseStoredWorkspace,
  parseWorkspaceImport,
  serializeWorkspace,
  type StoredWorkspace,
  type WorkspaceErrorCode
} from '@/lib/workspace'
import type { TextEffect } from '@/lib/effects'
import type { LetterEffect } from '@/lib/letterEffects'

export type { StoredWorkspace } from '@/lib/workspace'

export const WORKSPACE_KEY = 'splitter.workspace.v3'
const LEGACY_WORKSPACE_KEYS = ['splitter.workspace.v2', 'splitter.workspace.v1']
const PERSIST_DELAY = 300

export interface WorkspaceSnapshot {
  tags: string[]
  options: Record<string, unknown>
  customCss: string
  effects: TextEffect[]
  letterEffect: LetterEffect
  underline: boolean
  strikethrough: boolean
}

export interface WorkspaceLoadIssue {
  key: string
  raw: string
  code: WorkspaceErrorCode
  error: string
}

/** 自动保存状态：供标题栏/设置页显示非阻断式提示 */
export const workspaceSaveState = reactive<{
  status: 'saved' | 'error'
  error: string
  lastSavedAt: number
}>({
  status: 'saved',
  error: '',
  lastSavedAt: 0
})

/** 启动时读取工作区遇到的问题（损坏 / 版本不兼容），供恢复入口使用 */
export const workspaceLoadIssue = ref<WorkspaceLoadIssue | null>(null)

let currentSnapshot: (() => WorkspaceSnapshot) | null = null
let currentFlush: (() => boolean) | null = null

export function loadWorkspaceDetailed(): { workspace: StoredWorkspace | null; issue: WorkspaceLoadIssue | null } {
  try {
    for (const key of [WORKSPACE_KEY, ...LEGACY_WORKSPACE_KEYS]) {
      const raw = readStorage(key)
      if (!raw) continue
      const result = parseStoredWorkspace(raw)
      if (!result) continue
      if (result.ok) {
        workspaceLoadIssue.value = null
        return { workspace: result.workspace, issue: null }
      }
      const issue: WorkspaceLoadIssue = { key, raw, code: result.code, error: result.error }
      workspaceLoadIssue.value = issue
      return { workspace: null, issue }
    }
    workspaceLoadIssue.value = null
    return { workspace: null, issue: null }
  } catch (err) {
    const issue: WorkspaceLoadIssue = {
      key: WORKSPACE_KEY,
      raw: '',
      code: 'invalid-schema',
      error: err instanceof Error ? err.message : String(err)
    }
    workspaceLoadIssue.value = issue
    return { workspace: null, issue }
  }
}

export function loadWorkspace(): StoredWorkspace | null {
  return loadWorkspaceDetailed().workspace
}

export function useWorkspacePersistence(buildSnapshot: () => WorkspaceSnapshot) {
  let timer: ReturnType<typeof setTimeout> | null = null
  currentSnapshot = buildSnapshot

  function save(): boolean {
    const result = tryWriteStorage(WORKSPACE_KEY, serializeWorkspace(buildSnapshot()))
    if (result.ok) {
      workspaceSaveState.status = 'saved'
      workspaceSaveState.error = ''
      workspaceSaveState.lastSavedAt = Date.now()
      return true
    }
    workspaceSaveState.status = 'error'
    workspaceSaveState.error = result.error
    return false
  }

  function schedule() {
    if (timer) clearTimeout(timer)
    timer = setTimeout(() => {
      timer = null
      save()
    }, PERSIST_DELAY)
  }

  function flush() {
    if (timer) {
      clearTimeout(timer)
      timer = null
    }
    return save()
  }

  currentFlush = flush
  onUnmounted(() => {
    flush()
    if (currentFlush === flush) currentFlush = null
  })

  return { schedule, flush }
}

/** 重试最近一次自动保存；成功则状态恢复为已保存 */
export function retryWorkspaceSave(): boolean {
  return currentFlush ? currentFlush() : false
}

function downloadText(content: string, filename: string) {
  const blob = new Blob([content], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export interface WorkspaceExportResult {
  ok: boolean
  canceled?: boolean
  path?: string
  error?: string
}

/** 导出当前工作区备份；raw=true 时导出损坏的原始存储文本用于人工恢复 */
export async function exportWorkspaceBackup(options: { raw?: boolean } = {}): Promise<WorkspaceExportResult> {
  const content = options.raw
    ? workspaceLoadIssue.value?.raw
    : currentSnapshot
      ? serializeWorkspace(currentSnapshot())
      : null
  if (!content) return { ok: false, error: 'workspace is not ready' }
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
  const name = options.raw ? `font-generate-workspace-raw-${stamp}.txt` : `font-generate-workspace-${stamp}.json`
  try {
    const save = window.electronAPI?.saveWorkspaceBackup
    if (save) {
      const result = await save(name, content)
      if (!result || result.canceled) return { ok: false, canceled: true }
      return { ok: true, path: result.path }
    }
    downloadText(content, name)
    return { ok: true }
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) }
  }
}

export interface WorkspaceImportResult {
  ok: boolean
  error?: string
  migratedFrom?: number
}

/** 导入备份文本：校验 schema version 与字段类型后写入本地存储（调用方负责重载页面） */
export function importWorkspaceFromText(text: string): WorkspaceImportResult {
  const parsed = parseWorkspaceImport(text)
  if (!parsed.ok) return { ok: false, error: `${parsed.code}: ${parsed.error}` }
  const written = tryWriteStorage(
    WORKSPACE_KEY,
    serializeWorkspace(parsed.workspace as WorkspaceSnapshot)
  )
  if (!written.ok) return { ok: false, error: written.error }
  removeStorage(LEGACY_WORKSPACE_KEYS[0])
  removeStorage(LEGACY_WORKSPACE_KEYS[1])
  workspaceLoadIssue.value = null
  return { ok: true, migratedFrom: parsed.migratedFrom }
}

/** 清除本地工作区数据（用于从损坏状态恢复） */
export function clearWorkspaceStorage() {
  removeStorage(WORKSPACE_KEY)
  for (const key of LEGACY_WORKSPACE_KEYS) removeStorage(key)
  workspaceLoadIssue.value = null
}

export { WORKSPACE_VERSION }
