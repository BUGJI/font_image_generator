// 工作区数据的版本校验、序列化与导入解析（纯函数，便于单测）。

export const WORKSPACE_VERSION = 3
export const SUPPORTED_WORKSPACE_VERSIONS = [1, 2, 3] as const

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

export interface WorkspaceSnapshotLike {
  tags: string[]
  options: Record<string, unknown>
  customCss: string
  effects: unknown
  letterEffect: unknown
  underline: boolean
  strikethrough: boolean
}

export type WorkspaceErrorCode =
  | 'invalid-json'
  | 'invalid-schema'
  | 'unsupported-version'
  | 'missing-version'

export type WorkspaceValidation =
  | { ok: true; workspace: StoredWorkspace; migratedFrom?: number }
  | { ok: false; code: WorkspaceErrorCode; error: string }

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

/** 校验并规范化工作区对象；旧版本（v1/v2/无 version）按当前结构迁移 */
export function validateWorkspace(value: unknown, options: { requireVersion?: boolean } = {}): WorkspaceValidation {
  if (!isPlainObject(value)) {
    return { ok: false, code: 'invalid-schema', error: 'workspace must be a JSON object' }
  }
  const rawVersion = value.version
  let migratedFrom: number | undefined
  if (rawVersion === undefined) {
    if (options.requireVersion) {
      return { ok: false, code: 'missing-version', error: 'workspace version is missing' }
    }
    migratedFrom = 1
  } else {
    if (typeof rawVersion !== 'number' || !Number.isInteger(rawVersion) || rawVersion < 1) {
      return { ok: false, code: 'invalid-schema', error: 'workspace version must be a positive integer' }
    }
    if (!(SUPPORTED_WORKSPACE_VERSIONS as readonly number[]).includes(rawVersion)) {
      return {
        ok: false,
        code: 'unsupported-version',
        error: `unsupported workspace version: ${rawVersion}`
      }
    }
    if (rawVersion !== WORKSPACE_VERSION) migratedFrom = rawVersion
  }

  if (value.tags !== undefined) {
    if (!Array.isArray(value.tags) || value.tags.some(tag => typeof tag !== 'string')) {
      return { ok: false, code: 'invalid-schema', error: 'workspace tags must be an array of strings' }
    }
  }
  if (value.options !== undefined && !isPlainObject(value.options)) {
    return { ok: false, code: 'invalid-schema', error: 'workspace options must be an object' }
  }
  if (value.customCss !== undefined && typeof value.customCss !== 'string') {
    return { ok: false, code: 'invalid-schema', error: 'workspace customCss must be a string' }
  }
  if (value.effects !== undefined && !Array.isArray(value.effects)) {
    return { ok: false, code: 'invalid-schema', error: 'workspace effects must be an array' }
  }
  if (value.letterEffect !== undefined && !isPlainObject(value.letterEffect)) {
    return { ok: false, code: 'invalid-schema', error: 'workspace letterEffect must be an object' }
  }
  if (value.underline !== undefined && typeof value.underline !== 'boolean') {
    return { ok: false, code: 'invalid-schema', error: 'workspace underline must be a boolean' }
  }
  if (value.strikethrough !== undefined && typeof value.strikethrough !== 'boolean') {
    return { ok: false, code: 'invalid-schema', error: 'workspace strikethrough must be a boolean' }
  }

  return {
    ok: true,
    workspace: { ...(value as StoredWorkspace), version: WORKSPACE_VERSION },
    migratedFrom
  }
}

/** 解析本地存储里的工作区字符串（允许旧版无 version 数据） */
export function parseStoredWorkspace(raw: string | null): WorkspaceValidation | null {
  if (!raw) return null
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch (err) {
    return {
      ok: false,
      code: 'invalid-json',
      error: err instanceof Error ? err.message : 'invalid JSON'
    }
  }
  return validateWorkspace(parsed)
}

/** 导入文件时要求明确带受支持的 schema version */
export function parseWorkspaceImport(text: string): WorkspaceValidation {
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch (err) {
    return {
      ok: false,
      code: 'invalid-json',
      error: err instanceof Error ? err.message : 'invalid JSON'
    }
  }
  return validateWorkspace(parsed, { requireVersion: true })
}

export function serializeWorkspace(snapshot: WorkspaceSnapshotLike): string {
  return JSON.stringify({
    version: WORKSPACE_VERSION,
    tags: snapshot.tags,
    options: snapshot.options,
    customCss: snapshot.customCss,
    effects: snapshot.effects,
    letterEffect: snapshot.letterEffect,
    underline: snapshot.underline,
    strikethrough: snapshot.strikethrough
  })
}
