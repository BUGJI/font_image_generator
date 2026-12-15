import { describe, expect, it } from 'vitest'
import {
  WORKSPACE_VERSION,
  parseStoredWorkspace,
  parseWorkspaceImport,
  serializeWorkspace,
  validateWorkspace
} from '../workspace'

const snapshot = {
  tags: ['A', 'B'],
  options: { width: 512, height: 512 },
  customCss: 'color: red;',
  effects: [],
  letterEffect: { mode: 'none' },
  underline: false,
  strikethrough: true
}

describe('workspace schema', () => {
  it('serializes and validates current version', () => {
    const text = serializeWorkspace(snapshot)
    const parsed = parseWorkspaceImport(text)
    expect(parsed.ok).toBe(true)
    if (parsed.ok) {
      expect(parsed.workspace.version).toBe(WORKSPACE_VERSION)
      expect(parsed.workspace.tags).toEqual(['A', 'B'])
      expect(parsed.workspace.customCss).toBe('color: red;')
    }
  })

  it('migrates legacy stored workspace without version and accepts v1/v2', () => {
    const legacy = parseStoredWorkspace(JSON.stringify({ tags: ['x'] }))
    expect(legacy?.ok).toBe(true)
    if (legacy?.ok) {
      expect(legacy.workspace.version).toBe(WORKSPACE_VERSION)
      expect(legacy.migratedFrom).toBe(1)
    }
    const v2 = validateWorkspace({ version: 2, tags: [] })
    expect(v2.ok).toBe(true)
    if (v2.ok) expect(v2.migratedFrom).toBe(2)
  })

  it('reports invalid JSON, missing version on import and unsupported future versions', () => {
    const badJson = parseWorkspaceImport('{oops')
    expect(badJson.ok).toBe(false)
    if (!badJson.ok) expect(badJson.code).toBe('invalid-json')

    const missing = parseWorkspaceImport(JSON.stringify({ tags: [] }))
    expect(missing.ok).toBe(false)
    if (!missing.ok) expect(missing.code).toBe('missing-version')

    const future = parseWorkspaceImport(JSON.stringify({ version: 99, tags: [] }))
    expect(future.ok).toBe(false)
    if (!future.ok) expect(future.code).toBe('unsupported-version')
  })

  it('rejects malformed field types', () => {
    const badTags = validateWorkspace({ version: 3, tags: [1, 2] })
    expect(badTags.ok).toBe(false)
    if (!badTags.ok) expect(badTags.code).toBe('invalid-schema')

    const badOptions = validateWorkspace({ version: 3, options: [] })
    expect(badOptions.ok).toBe(false)

    const badEffects = validateWorkspace({ version: 3, effects: 'nope' })
    expect(badEffects.ok).toBe(false)

    const notObject = validateWorkspace([])
    expect(notObject.ok).toBe(false)
  })

  it('parseStoredWorkspace returns null for empty storage', () => {
    expect(parseStoredWorkspace(null)).toBeNull()
    expect(parseStoredWorkspace('')).toBeNull()
  })
})
