import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { writeStorage, tryWriteStorage } from '../storage'
import type { WorkspaceSnapshot } from '../../composables/useWorkspace'
import type { FontReference } from '../fontReference'

const store = new Map<string, string>()
let failWrite: string | null = null

const localStorageMock = {
  getItem: (key: string) => (store.has(key) ? store.get(key)! : null),
  setItem: (key: string, value: string) => {
    if (failWrite !== null) {
      const message = failWrite
      failWrite = null
      throw new Error(message)
    }
    store.set(key, String(value))
  },
  removeItem: (key: string) => {
    store.delete(key)
  },
  clear: () => {
    store.clear()
  }
}

const sampleFont: FontReference = {
  id: 'C:\\Windows\\Fonts\\NotoSansSC-Regular.ttf#0',
  familyName: 'Noto Sans SC',
  styleName: 'Regular',
  fullName: 'Noto Sans SC',
  fileName: 'NotoSansSC-Regular.ttf',
  faceIndex: 0
}

function snapshot(tags = ['A', 'B'], font: FontReference | null = null): WorkspaceSnapshot {
  return {
    tags,
    options: { width: 512, height: 512 },
    customCss: 'color: red;',
    effects: [],
    letterEffect: {} as WorkspaceSnapshot['letterEffect'],
    underline: false,
    strikethrough: true,
    font
  }
}

interface SavedBackup {
  name: string
  content: string
}

function stubElectronBackup(onSave?: (name: string, content: string) => Promise<{ canceled: boolean; path?: string }>) {
  const saved: SavedBackup[] = []
  const saveWorkspaceBackup = vi.fn(async (name: string, content: string) => {
    saved.push({ name, content })
    if (onSave) return await onSave(name, content)
    return { canceled: false, path: `C:/backups/${name}` }
  })
  vi.stubGlobal('window', { electronAPI: { saveWorkspaceBackup } })
  return { saved, saveWorkspaceBackup }
}

beforeEach(() => {
  store.clear()
  failWrite = null
  vi.stubGlobal('localStorage', localStorageMock)
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('storage failures', () => {
  it('returns the quota error instead of silently ignoring it', () => {
    failWrite = 'QuotaExceededError: storage full'
    expect(tryWriteStorage('k', 'v')).toEqual({
      ok: false,
      error: 'QuotaExceededError: storage full'
    })
    expect(store.has('k')).toBe(false)
  })

  it('keeps writeStorage non-throwing for non-critical settings', () => {
    failWrite = 'private mode'
    expect(() => writeStorage('k', 'v')).not.toThrow()
  })
})

describe('workspace persistence and recovery', () => {
  it('shows save failure state and recovers after a successful retry', async () => {
    const {
      useWorkspacePersistence,
      retryWorkspaceSave,
      workspaceSaveState,
      WORKSPACE_KEY
    } = await import('../../composables/useWorkspace')
    const persistence = useWorkspacePersistence(() => snapshot())

    failWrite = 'QuotaExceededError'
    expect(persistence.flush()).toBe(false)
    expect(workspaceSaveState.status).toBe('error')
    expect(workspaceSaveState.error).toBe('QuotaExceededError')
    expect(store.has(WORKSPACE_KEY)).toBe(false)

    expect(retryWorkspaceSave()).toBe(true)
    expect(workspaceSaveState.status).toBe('saved')
    expect(workspaceSaveState.error).toBe('')
    expect(workspaceSaveState.lastSavedAt).toBeGreaterThan(0)
    const saved = JSON.parse(store.get(WORKSPACE_KEY)!)
    expect(saved.version).toBe(4)
    expect(saved.tags).toEqual(['A', 'B'])
  })

  it('exports a project file with font reference metadata that imports on another machine', async () => {
    const {
      useWorkspacePersistence,
      exportWorkspaceBackup,
      previewWorkspaceImport,
      importWorkspaceFromText,
      loadWorkspaceDetailed,
      WORKSPACE_KEY
    } = await import('../../composables/useWorkspace')
    const persistence = useWorkspacePersistence(() => snapshot(['One', 'Two'], sampleFont))
    persistence.flush()
    const { saved } = stubElectronBackup()

    const result = await exportWorkspaceBackup()
    expect(result).toEqual({
      ok: true,
      path: expect.stringContaining('font-generate-workspace-')
    })
    expect(saved).toHaveLength(1)
    expect(saved[0].name.endsWith('.json')).toBe(true)
    const project = JSON.parse(saved[0].content)
    expect(project.format).toBe('font-generate-project')
    expect(project.schemaVersion).toBe(4)
    expect(project.workspace.font).toEqual(sampleFont)
    expect(project.resources.fonts).toHaveLength(1)
    expect(project.resources.fonts[0]).toMatchObject({
      familyName: 'Noto Sans SC',
      embedded: false,
      sha256: null
    })
    expect(saved[0].content).not.toContain('base64')

    store.clear()
    const preview = previewWorkspaceImport(saved[0].content)
    expect(preview).toMatchObject({
      ok: true,
      source: 'project',
      hasFont: true,
      fontLabel: 'Noto Sans SC (Regular)'
    })
    const imported = importWorkspaceFromText(saved[0].content)
    expect(imported).toEqual({ ok: true, migratedFrom: undefined })
    expect(store.has(WORKSPACE_KEY)).toBe(true)
    const loaded = loadWorkspaceDetailed()
    expect(loaded.issue).toBeNull()
    expect(loaded.workspace?.tags).toEqual(['One', 'Two'])
    expect(loaded.workspace?.customCss).toBe('color: red;')
    expect(loaded.workspace?.font).toEqual(sampleFont)
  })

  it('accepts legacy v3 backup files and reports migration before import', async () => {
    const {
      previewWorkspaceImport,
      importWorkspaceFromText,
      loadWorkspaceDetailed
    } = await import('../../composables/useWorkspace')
    const legacyBackup = JSON.stringify({ version: 3, tags: ['Legacy Backup'], underline: true })
    const preview = previewWorkspaceImport(legacyBackup)
    expect(preview).toMatchObject({ ok: true, source: 'legacy', migratedFrom: 3 })
    expect(importWorkspaceFromText(legacyBackup)).toEqual({ ok: true, migratedFrom: 3 })
    const loaded = loadWorkspaceDetailed()
    expect(loaded.issue).toBeNull()
    expect(loaded.workspace?.version).toBe(4)
    expect(loaded.workspace?.tags).toEqual(['Legacy Backup'])
    expect(loaded.workspace?.font).toBeUndefined()
  })

  it('rejects invalid or unsupported imports without overwriting the current workspace', async () => {
    const { importWorkspaceFromText, previewWorkspaceImport, WORKSPACE_KEY } =
      await import('../../composables/useWorkspace')
    store.set(WORKSPACE_KEY, '{"version":4,"tags":["Keep"]}')

    expect(importWorkspaceFromText('{broken').ok).toBe(false)
    expect(importWorkspaceFromText(JSON.stringify({ version: 99, tags: [] })).ok).toBe(false)
    expect(store.get(WORKSPACE_KEY)).toBe('{"version":4,"tags":["Keep"]}')

    const invalid = previewWorkspaceImport(JSON.stringify({
      format: 'font-generate-project',
      formatVersion: 1,
      schemaVersion: 4,
      workspace: { tags: [1] }
    }))
    expect(invalid.ok).toBe(false)
    expect(invalid.issues?.map(item => item.path)).toContain('workspace.tags')
  })

  it('migrates legacy stored data and reports corrupted storage with raw export', async () => {
    const {
      loadWorkspaceDetailed,
      exportWorkspaceBackup,
      clearWorkspaceStorage,
      WORKSPACE_KEY,
      workspaceLoadIssue
    } = await import('../../composables/useWorkspace')
    store.set('splitter.workspace.v2', JSON.stringify({ version: 2, tags: ['legacy'] }))
    const legacy = loadWorkspaceDetailed()
    expect(legacy.issue).toBeNull()
    expect(legacy.workspace?.tags).toEqual(['legacy'])
    expect(legacy.workspace?.version).toBe(4)

    clearWorkspaceStorage()
    store.set(WORKSPACE_KEY, '{bad json')
    const corrupted = loadWorkspaceDetailed()
    expect(corrupted.workspace).toBeNull()
    expect(corrupted.issue?.code).toBe('invalid-json')
    expect(corrupted.issue?.raw).toBe('{bad json')
    expect(workspaceLoadIssue.value?.key).toBe(WORKSPACE_KEY)

    const { saved } = stubElectronBackup()
    const rawExport = await exportWorkspaceBackup({ raw: true })
    expect(rawExport.ok).toBe(true)
    expect(saved[0].name.endsWith('.txt')).toBe(true)
    expect(saved[0].content).toBe('{bad json')

    clearWorkspaceStorage()
    expect(workspaceLoadIssue.value).toBeNull()
    expect(store.size).toBe(0)
  })
})
