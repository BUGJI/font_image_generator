import { onUnmounted } from 'vue'

const WORKSPACE_KEY = 'splitter.workspace.v2'
const LEGACY_WORKSPACE_KEY = 'splitter.workspace.v1'
const PERSIST_DELAY = 300

export interface StoredWorkspace {
  version?: number
  tags?: unknown
  options?: Record<string, unknown>
  customCss?: unknown
  underline?: unknown
  strikethrough?: unknown
}

export interface WorkspaceSnapshot {
  tags: string[]
  options: Record<string, unknown>
  customCss: string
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
    // v2 优先；首次升级时读取 v1 并迁移，写入仍走 v2
    return parseStoredWorkspace(localStorage.getItem(WORKSPACE_KEY))
      ?? parseStoredWorkspace(localStorage.getItem(LEGACY_WORKSPACE_KEY))
  } catch {
    return null
  }
}

export function useWorkspacePersistence(buildSnapshot: () => WorkspaceSnapshot) {
  let timer: ReturnType<typeof setTimeout> | null = null

  function save() {
    try {
      localStorage.setItem(WORKSPACE_KEY, JSON.stringify({
        version: 2,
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
