export type SplitMode = 'char' | 'word' | 'line'
export type DedupeMode = 'strict' | 'ignoreCase' | 'none'

export interface SplitOptions {
  ignorePunctuation?: boolean
}

export interface PartitionResult {
  newTags: string[]
  skipped: number
}

const PUNCTUATION = /\p{P}/gu
const segmenterCache = new Map<string, Intl.Segmenter>()

function getSegmenter(locale: string, granularity: 'grapheme' | 'word') {
  const key = `${locale}:${granularity}`
  const cached = segmenterCache.get(key)
  if (cached) return cached
  if (typeof Intl.Segmenter !== 'function') return null
  const segmenter = new Intl.Segmenter(locale || 'und', { granularity })
  segmenterCache.set(key, segmenter)
  return segmenter
}

function stripPunctuation(value: string) {
  return value.replace(PUNCTUATION, '').trim()
}

/** 按字素簇拆分并保留空白，供逐字渲染复用；组合字符、ZWJ emoji、旗帜都不会被拆坏 */
export function splitGraphemes(raw: string, locale: string) {
  const segmenter = getSegmenter(locale, 'grapheme')
  return segmenter
    ? Array.from(segmenter.segment(raw), item => item.segment)
    : Array.from(raw)
}

function splitChars(raw: string, locale: string) {
  return splitGraphemes(raw, locale).filter(char => !/\s/.test(char))
}

function splitWords(raw: string, locale: string) {
  const segmenter = getSegmenter(locale, 'word')
  if (segmenter) {
    return Array.from(segmenter.segment(raw))
      .filter(item => item.isWordLike)
      .map(item => item.segment)
  }
  return raw.split(/\s+/).filter(Boolean)
}

function splitLines(raw: string) {
  return raw.split(/\r?\n/)
}

export function splitText(
  raw: string,
  mode: SplitMode,
  locale: string,
  options: SplitOptions = {}
): string[] {
  if (!raw.trim()) return []

  let parts: string[]
  if (mode === 'char') parts = splitChars(raw, locale)
  else if (mode === 'word') parts = splitWords(raw, locale)
  else parts = splitLines(raw)

  if (options.ignorePunctuation) {
    parts = parts.map(stripPunctuation).filter(Boolean)
  }

  // 拆分只负责得到候选项；去重交给 partitionNewTexts，方便按模式开关
  return parts.map(part => part.trim()).filter(Boolean)
}

/** 去重比较用的 key；strict 保留原文，ignoreCase 忽略大小写。 */
export function textKey(value: string, mode: DedupeMode, locale = 'en') {
  const normalized = value.trim().normalize('NFC')
  return mode === 'ignoreCase' ? normalized.toLocaleLowerCase(locale || 'en') : normalized
}

/** 判断文本是否与列表中的某一项重复；ignoreIndex 用于编辑时排除当前项。 */
export function isDuplicateText(
  value: string,
  existing: string[],
  mode: DedupeMode,
  locale = 'en',
  ignoreIndex = -1
) {
  if (mode === 'none') return false
  const key = textKey(value, mode, locale)
  return existing.some(
    (item, index) => index !== ignoreIndex && textKey(item, mode, locale) === key
  )
}

/**
 * 把拆分结果过滤成可新增的文本：
 * - strict / ignoreCase：同时去掉输入内部重复和列表已有重复
 * - none：原样保留，允许重复
 */
export function partitionNewTexts(
  parts: string[],
  existing: string[],
  mode: DedupeMode,
  locale = 'en'
): PartitionResult {
  if (mode === 'none') return { newTags: [...parts], skipped: 0 }

  const seen = new Set(existing.map(item => textKey(item, mode, locale)))
  const newTags: string[] = []
  let skipped = 0

  for (const part of parts) {
    const key = textKey(part, mode, locale)
    if (seen.has(key)) {
      skipped++
      continue
    }
    seen.add(key)
    newTags.push(part)
  }

  return { newTags, skipped }
}
