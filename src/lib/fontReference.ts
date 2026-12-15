// 项目文件里的字体引用：只保存跨机器可识别的元数据，不保存字体文件内容。
// id 仅是导出机器上的 path#faceIndex 提示，跨机器恢复主要依赖 familyName / styleName。

import type { SystemFontInfo } from '../../electron/shared/ipc'

const FIELD_LIMIT = 512

export interface FontReference {
  /** 原始字体面 id（path#faceIndex），仅作本机精确匹配提示 */
  id: string
  familyName: string
  styleName: string
  /** 字体显示名 / 完整名称 */
  fullName: string
  /** 字体文件名（不含目录），用于展示与本地辅助匹配 */
  fileName: string
  faceIndex: number
}

function cleanString(value: unknown, max = FIELD_LIMIT): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : ''
}

function baseName(path: string): string {
  const normalized = path.replace(/\\/g, '/')
  const index = normalized.lastIndexOf('/')
  return index >= 0 ? normalized.slice(index + 1) : normalized
}

/** 把存档 / 外部导入里的 unknown 字体引用规范成安全对象；无法识别时返回 null */
export function normalizeFontReference(value: unknown): FontReference | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const raw = value as Record<string, unknown>
  const id = cleanString(raw.id)
  const familyName = cleanString(raw.familyName)
  const styleName = cleanString(raw.styleName, 200)
  const fullName = cleanString(raw.fullName)
  const fileName = cleanString(raw.fileName, 260)
  const rawFaceIndex = raw.faceIndex
  const faceIndex = typeof rawFaceIndex === 'number' &&
    Number.isInteger(rawFaceIndex) &&
    rawFaceIndex >= 0
    ? rawFaceIndex
    : 0
  if (!familyName && !fullName) return null
  const family = familyName || fullName
  const displayName = fullName || familyName
  return {
    id,
    familyName: family,
    styleName,
    fullName: displayName,
    fileName,
    faceIndex
  }
}

export function createFontReference(font: SystemFontInfo): FontReference {
  return {
    id: font.id,
    familyName: font.familyName || font.name,
    styleName: font.styleName ?? '',
    fullName: font.name || font.familyName,
    fileName: baseName(font.path),
    faceIndex: font.faceIndex
  }
}

export function fontReferenceLabel(reference: FontReference): string {
  return reference.styleName
    ? `${reference.fullName} (${reference.styleName})`
    : reference.fullName
}

function normalizeKey(value: string): string {
  return value.trim().toLocaleLowerCase()
}

function matchesName(
  font: SystemFontInfo,
  family: string,
  fullName: string
): boolean {
  const fontFamily = normalizeKey(font.familyName || font.name)
  const fontFullName = normalizeKey(font.name)
  return (
    (family !== '' && fontFamily === family) ||
    (fullName !== '' && (fontFullName === fullName || fontFamily === fullName))
  )
}

function pickFace(
  reference: FontReference,
  candidates: readonly SystemFontInfo[]
): SystemFontInfo {
  return candidates.find(font => font.faceIndex === reference.faceIndex) ?? candidates[0]
}

/**
 * 在当前机器扫描到的字体里寻找匹配项：
 * 1. id 精确匹配（同一台机器）
 * 2. familyName / fullName + styleName 匹配（跨机器、TTC 多 face）
 * 3. styleName 可能随扫描语言本地化：用 fileName + faceIndex 定位同一字体面
 * 4. 仍无法精确定位时，只在候选唯一（或只有一个样式）时回退，避免选错字重
 */
export function matchFontReference(
  reference: FontReference | null | undefined,
  fonts: readonly SystemFontInfo[]
): SystemFontInfo | null {
  if (!reference) return null
  if (reference.id) {
    const exact = fonts.find(font => font.id === reference.id)
    if (exact) return exact
  }

  const family = normalizeKey(reference.familyName)
  const fullName = normalizeKey(reference.fullName)
  const style = normalizeKey(reference.styleName)
  const named = fonts.filter(font => matchesName(font, family, fullName))
  const exactMatches = style === ''
    ? named
    : named.filter(font => normalizeKey(font.styleName ?? '') === style)
  if (exactMatches.length > 0) return pickFace(reference, exactMatches)

  const fileName = normalizeKey(reference.fileName)
  if (fileName) {
    const sameFile = fonts.filter(font => normalizeKey(baseName(font.path)) === fileName)
    const sameFace = sameFile.filter(font => font.faceIndex === reference.faceIndex)
    if (sameFace.length === 1) return sameFace[0]
    if (sameFile.length === 1) return sameFile[0]
  }

  if (named.length === 1) return named[0]
  const styles = new Set(named.map(font => normalizeKey(font.styleName ?? '')))
  if (named.length > 0 && styles.size === 1) return pickFace(reference, named)
  return null
}
