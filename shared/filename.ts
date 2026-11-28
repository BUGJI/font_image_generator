// 文件名清洗规则由渲染进程和主进程共用，避免两边实现漂移

export const INVALID_FILENAME_CHARS = /[<>:"/\\|?*\u0000-\u001f]/g
export const RESERVED_FILENAME = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i

export function truncateStr(value: string, max: number) {
  if (max <= 0) return ''
  const chars = Array.from(value)
  return chars.length > max ? chars.slice(0, max).join('') : value
}

export function strLen(value: string) {
  return Array.from(value).length
}

/**
 * 清理为安全的文件名：去掉非法字符、首尾空白/点、Windows 保留名，
 * 超长时截断但始终保留扩展名。
 */
export function sanitizeFileName(raw: string, maxLength = 180) {
  let name = String(raw)
    .replace(/[\r\n\t]+/g, ' ')
    .replace(INVALID_FILENAME_CHARS, '_')
    .trim()
  name = name.replace(/[. ]+$/g, '')
  if (!name) name = 'image'
  if (RESERVED_FILENAME.test(name)) name = `_${name}`
  if (strLen(name) > maxLength) {
    const dot = name.lastIndexOf('.')
    const ext = dot > 0 && name.length - dot <= 12 ? name.slice(dot) : ''
    const base = ext ? name.slice(0, dot) : name
    name = truncateStr(base, Math.max(1, maxLength - strLen(ext))) + ext
  }
  return name
}
