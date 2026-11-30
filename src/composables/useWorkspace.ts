import { onUnmounted } from 'vue'
import { readStorage, writeStorage } from '@/lib/storage'
import type { TextEffect } from '@/lib/effects'
import type { LetterEffect } from '@/lib/letterEffects'

const WORKSPACE_KEY = 'splitter.workspace.v3'
const LEGACY_WORKSPACE_KEYS = ['splitter.workspace.v2', 'splitter.workspace.v1']
const PERSIST_DELAY = 300

export interface StoredWorkspace {
  version?: number
  tags?: unknown
  options?: Record<string, unknown>
  customCss?: unknown
  effects?: unknown
  letterEffect?: unknown
  underline?: unknown
  strikethrough?: unknown
}

export interface WorkspaceSnapshot {
  tags: string[]
  options: Record<string, unknown>
  customCss: string
  effects: TextEffect[]
  letterEffect: LetterEffect
  underline: boolean
  strikethrough: boolean
}

function parseStoredWorkspace(raw: string | null): StoredWorkspace | null {
  if (!raw) return null
  try {
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? parsed as StoredWorkspace : null
  } catch {
    return null
  }
}

export function loadWorkspace(): StoredWorkspace | null {
  try {
    // v3 优先；升级时依次回退读取旧版本，写入统一走 v3
    for (const key of [WORKSPACE_KEY, ...LEGACY_WORKSPACE_KEYS]) {
      const stored = parseStoredWorkspace(readStorage(key))
      if (stored) return stored
    }
    return null
  } catch {
    return null
  }
}

export function useWorkspacePersistence(buildSnapshot: () => WorkspaceSnapshot) {
  let timer: ReturnType<typeof setTimeout> | null = null

  function save() {
    try {
      writeStorage(WORKSPACE_KEY, JSON.stringify({
        version: 3,
        ...buildSnapshot()
      }))
    } catch {
      /* 忽略存储配额或隐私模式错误 */
    }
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
    save()
  }

  onUnmounted(flush)

  return { schedule, flush }
}
