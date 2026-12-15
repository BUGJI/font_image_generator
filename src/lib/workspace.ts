// 工作区 / 项目文件的版本校验、序列化、迁移与导入解析（纯函数，便于单测）。
// 本地自动保存使用 workspace JSON；导出给其他机器使用带元数据和资源清单的 project 信封。

import {
  normalizeFontReference,
  type FontReference
} from './fontReference'

export const WORKSPACE_VERSION = 4
export const SUPPORTED_WORKSPACE_VERSIONS = [1, 2, 3, 4] as const

export const PROJECT_FORMAT = 'font-generate-project'
export const PROJECT_FORMAT_VERSION = 1
export const SUPPORTED_PROJECT_FORMAT_VERSIONS = [1] as const

export interface StoredWorkspace {
  version?: number
  tags?: unknown
  options?: Record<string, unknown>
  customCss?: unknown
  effects?: unknown
  letterEffect?: unknown
  underline?: unknown
  strikethrough?: unknown
  font?: FontReference
}

export interface WorkspaceSnapshotLike {
  tags: string[]
  options: Record<string, unknown>
  customCss: string
  effects: unknown
  letterEffect: unknown
  underline: boolean
  strikethrough: boolean
  font?: FontReference | null
}

export interface ProjectMetadata {
  name: string
  appVersion: string
  exportedAt: string
}

export interface ProjectFontResource {
  id: string
  familyName: string
  styleName: string
  fullName: string
  fileName: string
  faceIndex: number
  /** 当前版本只导出版权安全的字体引用，不打包字体字节 */
  embedded: false
  sha256: string | null
}

export interface ProjectResources {
  fonts: ProjectFontResource[]
}

export type WorkspaceErrorCode =
  | 'invalid-json'
  | 'invalid-schema'
  | 'unsupported-version'
  | 'unsupported-format-version'
  | 'missing-version'

export interface WorkspaceIssue {
  code: WorkspaceErrorCode
  path?: string
  message: string
}

export interface WorkspaceValidationSuccess {
  ok: true
  workspace: StoredWorkspace
  migratedFrom?: number
  metadata?: ProjectMetadata
  resources?: ProjectResources
  source?: 'project' | 'legacy'
}

export interface WorkspaceValidationFailure {
  ok: false
  code: WorkspaceErrorCode
  error: string
  issues: WorkspaceIssue[]
}

export type WorkspaceValidation = WorkspaceValidationSuccess | WorkspaceValidationFailure

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function issue(code: WorkspaceErrorCode, path: string | undefined, message: string): WorkspaceIssue {
  return path ? { code, path, message } : { code, message }
}

function fail(code: WorkspaceErrorCode, message: string, issues?: WorkspaceIssue[]): WorkspaceValidationFailure {
  const list = issues && issues.length > 0 ? issues : [issue(code, undefined, message)]
  return { ok: false, code, error: message, issues: list }
}

type WorkspaceRecord = Record<string, unknown>

// 每个迁移步骤只负责把上一版变成下一版，避免在字段校验里暗改版本号。
// v1/v2/v3 目前共享同一套字段结构；后续若字段语义变化，在对应步骤里补齐转换即可。
const WORKSPACE_MIGRATIONS: Record<number, (input: WorkspaceRecord) => WorkspaceRecord> = {
  1: input => ({ ...input, version: 2 }),
  2: input => ({ ...input, version: 3 }),
  3: input => ({ ...input, version: 4 })
}

function migrateToCurrent(input: WorkspaceRecord, fromVersion: number): WorkspaceRecord {
  let current = { ...input }
  for (let version = fromVersion; version < WORKSPACE_VERSION; version++) {
    const step = WORKSPACE_MIGRATIONS[version]
    if (step) current = step(current)
    current.version = version + 1
  }
  return { ...current, version: WORKSPACE_VERSION }
}

/** 校验并规范化工作区对象；旧版本（v1/v2/v3/无 version）按迁移链升级到当前结构 */
export function validateWorkspace(value: unknown, options: { requireVersion?: boolean } = {}): WorkspaceValidation {
  if (!isPlainObject(value)) {
    return fail('invalid-schema', 'workspace must be a JSON object')
  }
  const rawVersion = value.version
  let fromVersion: number
  let migratedFrom: number | undefined
  if (rawVersion === undefined) {
    if (options.requireVersion) {
      return fail('missing-version', 'workspace version is missing')
    }
    fromVersion = 1
    migratedFrom = 1
  } else {
    if (typeof rawVersion !== 'number' || !Number.isInteger(rawVersion) || rawVersion < 1) {
      return fail('invalid-schema', 'workspace version must be a positive integer', [
        issue('invalid-schema', 'version', 'workspace version must be a positive integer')
      ])
    }
    if (!(SUPPORTED_WORKSPACE_VERSIONS as readonly number[]).includes(rawVersion)) {
      return fail('unsupported-version', `unsupported workspace version: ${rawVersion}`, [
        issue('unsupported-version', 'version', `unsupported workspace version: ${rawVersion}`)
      ])
    }
    fromVersion = rawVersion
    if (rawVersion !== WORKSPACE_VERSION) migratedFrom = rawVersion
  }

  const migrated = fromVersion === WORKSPACE_VERSION
    ? { ...value, version: WORKSPACE_VERSION }
    : migrateToCurrent(value, fromVersion)

  const issues: WorkspaceIssue[] = []
  const add = (path: string, message: string, code: WorkspaceErrorCode = 'invalid-schema') => {
    issues.push(issue(code, path, message))
  }

  if (migrated.tags !== undefined) {
    if (!Array.isArray(migrated.tags) || migrated.tags.some(tag => typeof tag !== 'string')) {
      add('tags', 'workspace tags must be an array of strings')
    }
  }
  if (migrated.options !== undefined && !isPlainObject(migrated.options)) {
    add('options', 'workspace options must be an object')
  }
  if (migrated.customCss !== undefined && typeof migrated.customCss !== 'string') {
    add('customCss', 'workspace customCss must be a string')
  }
  if (migrated.effects !== undefined && !Array.isArray(migrated.effects)) {
    add('effects', 'workspace effects must be an array')
  }
  if (migrated.letterEffect !== undefined && !isPlainObject(migrated.letterEffect)) {
    add('letterEffect', 'workspace letterEffect must be an object')
  }
  if (migrated.underline !== undefined && typeof migrated.underline !== 'boolean') {
    add('underline', 'workspace underline must be a boolean')
  }
  if (migrated.strikethrough !== undefined && typeof migrated.strikethrough !== 'boolean') {
    add('strikethrough', 'workspace strikethrough must be a boolean')
  }
  if (migrated.font !== undefined && migrated.font !== null) {
    const font = normalizeFontReference(migrated.font)
    if (!font) {
      add('font', 'workspace font must be a valid font reference')
    } else {
      migrated.font = font
    }
  } else if (migrated.font === null) {
    delete migrated.font
  }

  if (issues.length > 0) {
    const first = issues[0]
    return fail(first.code, first.message, issues)
  }

  return {
    ok: true,
    workspace: migrated as StoredWorkspace,
    migratedFrom
  }
}

function readStringField(
  source: Record<string, unknown>,
  key: string,
  path: string,
  issues: WorkspaceIssue[],
  maxLength = 200
): string {
  const value = source[key]
  if (value === undefined || value === null) return ''
  if (typeof value !== 'string') {
    issues.push(issue('invalid-schema', `${path}.${key}`, `project ${path}.${key} must be a string`))
    return ''
  }
  return value.slice(0, maxLength)
}

function parseMetadata(value: unknown, issues: WorkspaceIssue[]): ProjectMetadata {
  const metadata: ProjectMetadata = { name: '', appVersion: '', exportedAt: '' }
  if (value === undefined) return metadata
  if (!isPlainObject(value)) {
    issues.push(issue('invalid-schema', 'metadata', 'project metadata must be an object'))
    return metadata
  }
  metadata.name = readStringField(value, 'name', 'metadata', issues)
  metadata.appVersion = readStringField(value, 'appVersion', 'metadata', issues, 100)
  metadata.exportedAt = readStringField(value, 'exportedAt', 'metadata', issues, 100)
  return metadata
}

function parseResources(value: unknown, issues: WorkspaceIssue[]): ProjectResources {
  const resources: ProjectResources = { fonts: [] }
  if (value === undefined) return resources
  if (!isPlainObject(value)) {
    issues.push(issue('invalid-schema', 'resources', 'project resources must be an object'))
    return resources
  }
  if (value.fonts === undefined) return resources
  if (!Array.isArray(value.fonts)) {
    issues.push(issue('invalid-schema', 'resources.fonts', 'project resources.fonts must be an array'))
    return resources
  }
  value.fonts.forEach((entry, index) => {
    const path = `resources.fonts[${index}]`
    if (!isPlainObject(entry)) {
      issues.push(issue('invalid-schema', path, 'font resource must be an object'))
      return
    }
    const faceIndexRaw = entry.faceIndex
    if (
      faceIndexRaw !== undefined &&
      (typeof faceIndexRaw !== 'number' || !Number.isInteger(faceIndexRaw) || faceIndexRaw < 0)
    ) {
      issues.push(issue('invalid-schema', `${path}.faceIndex`, 'font resource faceIndex must be a non-negative integer'))
    }
    if (entry.embedded !== undefined && typeof entry.embedded !== 'boolean') {
      issues.push(issue('invalid-schema', `${path}.embedded`, 'font resource embedded must be a boolean'))
    }
    if (entry.sha256 !== undefined && entry.sha256 !== null && typeof entry.sha256 !== 'string') {
      issues.push(issue('invalid-schema', `${path}.sha256`, 'font resource sha256 must be a string or null'))
    }
    resources.fonts.push({
      id: readStringField(entry, 'id', path, issues, 512),
      familyName: readStringField(entry, 'familyName', path, issues),
      styleName: readStringField(entry, 'styleName', path, issues),
      fullName: readStringField(entry, 'fullName', path, issues),
      fileName: readStringField(entry, 'fileName', path, issues, 260),
      faceIndex: typeof faceIndexRaw === 'number' && Number.isInteger(faceIndexRaw) && faceIndexRaw >= 0
        ? faceIndexRaw
        : 0,
      embedded: false,
      sha256: typeof entry.sha256 === 'string' ? entry.sha256 : null
    })
  })
  return resources
}

function prefixIssues(issues: WorkspaceIssue[], prefix: string): WorkspaceIssue[] {
  return issues.map(item => ({
    ...item,
    path: item.path ? `${prefix}.${item.path}` : prefix
  }))
}

function validateProjectFile(value: WorkspaceRecord): WorkspaceValidation {
  const rawFormatVersion = value.formatVersion
  if (
    typeof rawFormatVersion !== 'number' ||
    !Number.isInteger(rawFormatVersion) ||
    rawFormatVersion < 1
  ) {
    return fail('invalid-schema', 'project formatVersion must be a positive integer', [
      issue('invalid-schema', 'formatVersion', 'project formatVersion must be a positive integer')
    ])
  }
  if (!(SUPPORTED_PROJECT_FORMAT_VERSIONS as readonly number[]).includes(rawFormatVersion)) {
    return fail(
      'unsupported-format-version',
      `unsupported project format version: ${rawFormatVersion}`,
      [issue('unsupported-format-version', 'formatVersion', `unsupported project format version: ${rawFormatVersion}`)]
    )
  }
  if (value.schemaVersion === undefined) {
    return fail('missing-version', 'project schemaVersion is missing', [
      issue('missing-version', 'schemaVersion', 'project schemaVersion is missing')
    ])
  }
  if (!isPlainObject(value.workspace)) {
    return fail('invalid-schema', 'project workspace must be an object', [
      issue('invalid-schema', 'workspace', 'project workspace must be an object')
    ])
  }

  const nested = validateWorkspace(
    { ...value.workspace, version: value.schemaVersion },
    { requireVersion: true }
  )
  if (!nested.ok) {
    return fail(nested.code, nested.error, prefixIssues(nested.issues, 'workspace'))
  }

  const issues: WorkspaceIssue[] = []
  const metadata = parseMetadata(value.metadata, issues)
  const resources = parseResources(value.resources, issues)
  if (issues.length > 0) {
    const first = issues[0]
    return fail(first.code, first.message, issues)
  }

  return {
    ok: true,
    workspace: nested.workspace,
    migratedFrom: nested.migratedFrom,
    metadata,
    resources,
    source: 'project'
  }
}

/** 解析本地存储里的工作区字符串（允许旧版无 version 数据） */
export function parseStoredWorkspace(raw: string | null): WorkspaceValidation | null {
  if (!raw) return null
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch (err) {
    const message = err instanceof Error ? err.message : 'invalid JSON'
    return fail('invalid-json', message, [issue('invalid-json', undefined, message)])
  }
  return validateWorkspace(parsed)
}

/**
 * 导入文件解析：支持新项目信封（format=font-generate-project）与旧版工作区备份。
 * 旧版备份要求明确带受支持的 workspace version。
 */
export function parseWorkspaceImport(text: string): WorkspaceValidation {
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch (err) {
    const message = err instanceof Error ? err.message : 'invalid JSON'
    return fail('invalid-json', message, [issue('invalid-json', undefined, message)])
  }

  if (isPlainObject(parsed) && parsed.format !== undefined) {
    if (parsed.format !== PROJECT_FORMAT) {
      const message = `unsupported project format: ${String(parsed.format)}`
      return fail('invalid-schema', message, [
        issue('invalid-schema', 'format', message)
      ])
    }
    return validateProjectFile(parsed)
  }

  const result = validateWorkspace(parsed, { requireVersion: true })
  if (result.ok) return { ...result, source: 'legacy' }
  return result
}

function projectFontResource(font: FontReference): ProjectFontResource {
  return {
    id: font.id,
    familyName: font.familyName,
    styleName: font.styleName,
    fullName: font.fullName,
    fileName: font.fileName,
    faceIndex: font.faceIndex,
    embedded: false,
    sha256: null
  }
}

/** 自动保存到 localStorage 的工作区文本 */
export function serializeWorkspace(snapshot: WorkspaceSnapshotLike): string {
  const font = normalizeFontReference(snapshot.font)
  return JSON.stringify({
    version: WORKSPACE_VERSION,
    tags: snapshot.tags,
    options: snapshot.options,
    customCss: snapshot.customCss,
    effects: snapshot.effects,
    letterEffect: snapshot.letterEffect,
    underline: snapshot.underline,
    strikethrough: snapshot.strikethrough,
    ...(font ? { font } : {})
  })
}

/** 导出给其他机器 / 分享的项目文件文本：带元数据、schema 版本与资源清单 */
export function serializeProjectFile(
  snapshot: WorkspaceSnapshotLike,
  options: { appVersion?: string; exportedAt?: string; name?: string } = {}
): string {
  const font = normalizeFontReference(snapshot.font)
  const project = {
    format: PROJECT_FORMAT,
    formatVersion: PROJECT_FORMAT_VERSION,
    schemaVersion: WORKSPACE_VERSION,
    metadata: {
      name: options.name ?? '',
      appVersion: options.appVersion ?? '',
      exportedAt: options.exportedAt ?? new Date().toISOString()
    },
    workspace: {
      tags: snapshot.tags,
      options: snapshot.options,
      customCss: snapshot.customCss,
      effects: snapshot.effects,
      letterEffect: snapshot.letterEffect,
      underline: snapshot.underline,
      strikethrough: snapshot.strikethrough,
      ...(font ? { font } : {})
    },
    resources: {
      fonts: font ? [projectFontResource(font)] : []
    }
  }
  return `${JSON.stringify(project, null, 2)}\n`
}
