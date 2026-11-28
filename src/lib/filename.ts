import { sanitizeFileName, strLen, truncateStr } from '../../shared/filename'

export { strLen, truncateStr }

export const DEFAULT_FILENAME_FORMAT = '{timestamp}.{text}.{ext}'

// 文件名长度限制：总长度上限 + 每个占位符规则的最大长度
export const MAX_FILENAME_TOTAL = 150
// 默认的文件名文字片段上限，用户可在设置中调整为 10–120
export const MAX_TEXT_LEN = 60
export const MAX_EXT_LEN = 10

export interface BuildFilenameOptions {
  /** 文件名模板，例如 {timestamp}.{text}.{ext} */
  format: string
  /** 不带点的扩展名，例如 png */
  ext: string
  /** 同一批导出共用同一个时间戳 */
  timestamp?: string
  /** 文件名中文字片段的最大长度 */
  maxTextLength?: number
  /** {number} 占位符的补零位数 */
  numberPad?: number
}

function normalizeTextLimit(value: number | undefined) {
  if (value === undefined || !Number.isFinite(value)) return MAX_TEXT_LEN
  return Math.min(MAX_FILENAME_TOTAL, Math.max(1, Math.round(value)))
}

function normalizeNumberPad(value: number | undefined) {
  if (value === undefined || !Number.isFinite(value)) return 8
  return Math.min(8, Math.max(1, Math.round(value)))
}

export function padNumber(n: number, width = 8) {
  return String(n).padStart(normalizeNumberPad(width), '0')
}

export function pad8(n: number) {
  return padNumber(n, 8)
}

export function formatTimestamp(d = new Date()) {
  const p = (x: number) => String(x).padStart(2, '0')
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`
}

export function buildFilename(tag: string, index: number, options: BuildFilenameOptions) {
  const format = options.format || DEFAULT_FILENAME_FORMAT
  const timestamp = options.timestamp ?? formatTimestamp()
  const extPart = truncateStr(options.ext.replace(/^\./, ''), MAX_EXT_LEN)
  const textLimit = normalizeTextLimit(options.maxTextLength)
  const numberPad = normalizeNumberPad(options.numberPad)
  const textPart = truncateStr(sanitizeFileName(tag), textLimit)
  const hasExt = format.includes('{ext}')

  // 一次性替换占位符，避免文本内容里的 {number}/{ext} 被二次替换
  const build = (textValue: string) =>
    format.replace(/\{(timestamp|text|number|ext)\}/g, (_match, key: string) => {
      if (key === 'timestamp') return timestamp
      if (key === 'text') return textValue
      if (key === 'number') return padNumber(index + 1, numberPad)
      return extPart
    }) + (hasExt ? '' : `.${extPart}`)

  let name = sanitizeFileName(build(textPart))
  if (strLen(name) > MAX_FILENAME_TOTAL) {
    const overflow = strLen(name) - MAX_FILENAME_TOTAL
    const shorterText = truncateStr(textPart, strLen(textPart) - overflow)
    name = sanitizeFileName(build(shorterText))
  }
  return sanitizeFileName(name, MAX_FILENAME_TOTAL)
}
