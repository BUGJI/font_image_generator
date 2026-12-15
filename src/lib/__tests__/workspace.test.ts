import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  PROJECT_FORMAT,
  PROJECT_FORMAT_VERSION,
  WORKSPACE_VERSION,
  parseStoredWorkspace,
  parseWorkspaceImport,
  serializeProjectFile,
  serializeWorkspace,
  validateWorkspace
} from '../workspace'
import type { FontReference } from '../fontReference'

function fixture(name: string): string {
  return readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8')
}

const fontRef: FontReference = {
  id: 'C:\\Windows\\Fonts\\NotoSansSC-Regular.ttf#0',
  familyName: 'Noto Sans SC',
  styleName: 'Regular',
  fullName: 'Noto Sans SC',
  fileName: 'NotoSansSC-Regular.ttf',
  faceIndex: 0
}

const snapshot = {
  tags: ['A', 'B'],
  options: { width: 512, height: 512 },
  customCss: 'color: red;',
  effects: [],
  letterEffect: { mode: 'none' },
  underline: false,
  strikethrough: true,
  font: fontRef
}

describe('workspace schema', () => {
  it('serializes and validates current version including font reference', () => {
    const text = serializeWorkspace(snapshot)
    const parsed = parseWorkspaceImport(text)
    expect(parsed.ok).toBe(true)
    if (parsed.ok) {
      expect(parsed.workspace.version).toBe(WORKSPACE_VERSION)
      expect(parsed.workspace.tags).toEqual(['A', 'B'])
      expect(parsed.workspace.customCss).toBe('color: red;')
      expect(parsed.workspace.font).toEqual(fontRef)
      expect(parsed.source).toBe('legacy')
    }
  })

  it('migrates legacy stored workspace without version and accepts v1/v2/v3', () => {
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

  it('migrates fixed v1/v2/v3 fixtures with field-level checks', () => {
    const v1 = parseWorkspaceImport(fixture('workspace-v1.json'))
    expect(v1.ok).toBe(true)
    if (v1.ok) {
      expect(v1.migratedFrom).toBe(1)
      expect(v1.source).toBe('legacy')
      expect(v1.workspace.version).toBe(WORKSPACE_VERSION)
      expect(v1.workspace.tags).toEqual(['Legacy V1'])
      expect(v1.workspace.options).toMatchObject({ width: 320, height: 240, scale: 0.5 })
      expect(v1.workspace.customCss).toBe('letter-spacing: 2px;')
      expect(v1.workspace.effects).toHaveLength(1)
      expect(v1.workspace.letterEffect).toMatchObject({ enabled: true, motion: 'wave', seed: 42 })
      expect(v1.workspace.underline).toBe(true)
      expect(v1.workspace.strikethrough).toBe(false)
      expect(v1.workspace.font).toBeUndefined()
    }

    const v2 = parseWorkspaceImport(fixture('workspace-v2.json'))
    expect(v2.ok).toBe(true)
    if (v2.ok) {
      expect(v2.migratedFrom).toBe(2)
      expect(v2.workspace.version).toBe(WORKSPACE_VERSION)
      expect(v2.workspace.tags).toEqual(['Legacy V2'])
      expect(v2.workspace.options).toMatchObject({ width: 512, height: 384, format: 'image/webp' })
      expect(v2.workspace.strikethrough).toBe(true)
    }

    const v3 = parseWorkspaceImport(fixture('workspace-v3.json'))
    expect(v3.ok).toBe(true)
    if (v3.ok) {
      expect(v3.migratedFrom).toBe(3)
      expect(v3.workspace.version).toBe(WORKSPACE_VERSION)
      expect(v3.workspace.tags).toEqual(['Legacy V3', 'Second'])
      expect(v3.workspace.font).toBeUndefined()
    }
  })

  it('serializes a project envelope and parses metadata/resources without embedding fonts', () => {
    const text = serializeProjectFile(snapshot, {
      appVersion: '1.0.9',
      exportedAt: '2026-12-15T10:00:00.000Z'
    })
    const raw = JSON.parse(text)
    expect(raw.format).toBe(PROJECT_FORMAT)
    expect(raw.formatVersion).toBe(PROJECT_FORMAT_VERSION)
    expect(raw.schemaVersion).toBe(WORKSPACE_VERSION)
    expect(raw.metadata).toEqual({
      name: '',
      appVersion: '1.0.9',
      exportedAt: '2026-12-15T10:00:00.000Z'
    })
    expect(raw.resources.fonts).toEqual([
      {
        ...fontRef,
        embedded: false,
        sha256: null
      }
    ])
    expect(text).not.toContain('data:font')
    expect(text).not.toContain('base64')

    const parsed = parseWorkspaceImport(text)
    expect(parsed.ok).toBe(true)
    if (parsed.ok) {
      expect(parsed.source).toBe('project')
      expect(parsed.workspace.font).toEqual(fontRef)
      expect(parsed.metadata?.appVersion).toBe('1.0.9')
      expect(parsed.resources?.fonts[0]).toMatchObject({ embedded: false, sha256: null })
      expect(parsed.migratedFrom).toBeUndefined()
    }
  })

  it('migrates an older project envelope schema and keeps metadata', () => {
    const parsed = parseWorkspaceImport(fixture('project-v1-schema3.json'))
    expect(parsed.ok).toBe(true)
    if (parsed.ok) {
      expect(parsed.source).toBe('project')
      expect(parsed.migratedFrom).toBe(3)
      expect(parsed.workspace.version).toBe(WORKSPACE_VERSION)
      expect(parsed.workspace.tags).toEqual(['Old Project'])
      expect(parsed.workspace.customCss).toBe('color: #abcdef;')
      expect(parsed.workspace.underline).toBe(true)
      expect(parsed.metadata).toEqual({
        name: 'Old project',
        appVersion: '1.0.8',
        exportedAt: '2026-11-30T00:00:00.000Z'
      })
    }
  })

  it('reports invalid JSON, missing version and unsupported future versions', () => {
    const badJson = parseWorkspaceImport('{oops')
    expect(badJson.ok).toBe(false)
    if (!badJson.ok) {
      expect(badJson.code).toBe('invalid-json')
      expect(badJson.issues[0]?.code).toBe('invalid-json')
    }

    const missing = parseWorkspaceImport(JSON.stringify({ tags: [] }))
    expect(missing.ok).toBe(false)
    if (!missing.ok) expect(missing.code).toBe('missing-version')

    const future = parseWorkspaceImport(JSON.stringify({ version: 99, tags: [] }))
    expect(future.ok).toBe(false)
    if (!future.ok) expect(future.code).toBe('unsupported-version')

    const futureSchema = parseWorkspaceImport(JSON.stringify({
      format: PROJECT_FORMAT,
      formatVersion: 1,
      schemaVersion: 99,
      workspace: { tags: [] }
    }))
    expect(futureSchema.ok).toBe(false)
    if (!futureSchema.ok) {
      expect(futureSchema.code).toBe('unsupported-version')
      expect(futureSchema.issues[0]?.path).toBe('workspace.version')
    }

    const futureFormat = parseWorkspaceImport(JSON.stringify({
      format: PROJECT_FORMAT,
      formatVersion: 99,
      schemaVersion: 4,
      workspace: { tags: [] }
    }))
    expect(futureFormat.ok).toBe(false)
    if (!futureFormat.ok) {
      expect(futureFormat.code).toBe('unsupported-format-version')
      expect(futureFormat.issues[0]?.path).toBe('formatVersion')
    }

    const wrongFormat = parseWorkspaceImport(JSON.stringify({ format: 'other-tool', version: 4 }))
    expect(wrongFormat.ok).toBe(false)
    if (!wrongFormat.ok) expect(wrongFormat.issues[0]?.path).toBe('format')
  })

  it('reports every malformed field with its path', () => {
    const bad = validateWorkspace({
      version: 4,
      tags: [1, 2],
      options: [],
      customCss: 42,
      effects: 'nope',
      letterEffect: [],
      underline: 'yes',
      strikethrough: 1,
      font: { styleName: 123 }
    })
    expect(bad.ok).toBe(false)
    if (!bad.ok) {
      expect(bad.code).toBe('invalid-schema')
      expect(bad.issues.map(item => item.path)).toEqual([
        'tags',
        'options',
        'customCss',
        'effects',
        'letterEffect',
        'underline',
        'strikethrough',
        'font'
      ])
    }

    const badProject = parseWorkspaceImport(JSON.stringify({
      format: PROJECT_FORMAT,
      formatVersion: 1,
      schemaVersion: 4,
      metadata: { name: 123 },
      workspace: { tags: ['ok'] },
      resources: { fonts: [{ faceIndex: -1 }] }
    }))
    expect(badProject.ok).toBe(false)
    if (!badProject.ok) {
      expect(badProject.issues.map(item => item.path)).toEqual([
        'metadata.name',
        'resources.fonts[0].faceIndex'
      ])
    }

    const notObject = validateWorkspace([])
    expect(notObject.ok).toBe(false)
  })

  it('parseStoredWorkspace returns null for empty storage', () => {
    expect(parseStoredWorkspace(null)).toBeNull()
    expect(parseStoredWorkspace('')).toBeNull()
  })
})
