export const FALLBACK_FONT = 'sans-serif'

export function hexToRgba(hex: string) {
  const match = /^#?([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(String(hex).trim())
  if (!match) return 'rgba(0, 0, 0, 1)'
  const r = parseInt(match[1].slice(0, 2), 16)
  const g = parseInt(match[1].slice(2, 4), 16)
  const b = parseInt(match[1].slice(4, 6), 16)
  const a = match[2] ? parseInt(match[2], 16) / 255 : 1
  return `rgba(${r}, ${g}, ${b}, ${a})`
}

/** 把带透明度的颜色合成到白底，用于 JPEG 预览与导出保持一致 */
export function blendOnWhite(hex: string) {
  const match = /^#?([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(String(hex).trim())
  if (!match) return 'rgb(0, 0, 0)'
  const r = parseInt(match[1].slice(0, 2), 16)
  const g = parseInt(match[1].slice(2, 4), 16)
  const b = parseInt(match[1].slice(4, 6), 16)
  const a = match[2] ? parseInt(match[2], 16) / 255 : 1
  const blend = (c: number) => Math.round(c * a + 255 * (1 - a))
  return `rgb(${blend(r)}, ${blend(g)}, ${blend(b)})`
}

export function quoteFamily(name: string) {
  return `"${name.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`
}

// 通用字体族（sans-serif 等）不能加引号，否则会被当成一个不存在的具体字体名
export function fontFamilyExpr(name: string) {
  return name === FALLBACK_FONT ? FALLBACK_FONT : quoteFamily(name)
}

export function stripCssComments(css: string) {
  return css.replace(/\/\*[\s\S]*?\*\//g, '')
}

// 按顶层分号切分声明，避免 url(data:...;base64,...) 或引号内的分号被误切
export function splitCssDeclarations(css: string): string[] {
  const src = stripCssComments(css)
  const result: string[] = []
  let depth = 0
  let quote = ''
  let buf = ''
  for (const ch of src) {
    if (quote) {
      buf += ch
      if (ch === quote) quote = ''
      continue
    }
    if (ch === '"' || ch === "'") {
      quote = ch
      buf += ch
      continue
    }
    if (ch === '(') depth++
    else if (ch === ')' && depth > 0) depth--
    if (ch === ';' && depth === 0) {
      if (buf.trim()) result.push(buf)
      buf = ''
      continue
    }
    buf += ch
  }
  if (buf.trim()) result.push(buf)
  return result
}

export function parseRawCssDeclarations(css: string): Record<string, string> {
  const result: Record<string, string> = {}
  for (const decl of splitCssDeclarations(css)) {
    const idx = decl.indexOf(':')
    if (idx === -1) continue
    const prop = decl.slice(0, idx).trim()
    if (!prop) continue
    result[prop] = decl.slice(idx + 1).trim()
  }
  return result
}

export interface ParsedCss {
  fontSize?: number
  fontWeight?: string
  fontStyle?: string
  fontFamily?: string
  color?: string
  stroke?: { width: number; color: string }
  textShadow?: { offsetX: number; offsetY: number; blur: number }
}

export function parseCustomCss(css: string): ParsedCss {
  const result: ParsedCss = {}
  for (const decl of splitCssDeclarations(css)) {
    const idx = decl.indexOf(':')
    if (idx === -1) continue
    const prop = decl.slice(0, idx).trim().toLowerCase()
    const value = decl.slice(idx + 1).trim()
    if (prop === 'font-size') {
      const m = value.match(/([\d.]+)px/)
      if (m) result.fontSize = parseFloat(m[1])
    } else if (prop === 'font-weight') {
      result.fontWeight = value
    } else if (prop === 'font-style') {
      result.fontStyle = value
    } else if (prop === 'font-family') {
      result.fontFamily = value
    } else if (prop === 'color') {
      result.color = value
    } else if (prop === '-webkit-text-stroke' || prop === 'text-stroke') {
      const m = value.match(/([\d.]+)(?:px)?\s+(.+)/)
      if (m) result.stroke = { width: parseFloat(m[1]), color: m[2].trim() }
    } else if (prop === 'text-shadow') {
      const m = value.match(/^\s*(-?[\d.]+)(?:px)?\s+(-?[\d.]+)(?:px)?(?:\s+(-?[\d.]+)(?:px)?)?/)
      if (m) {
        result.textShadow = {
          offsetX: parseFloat(m[1]),
          offsetY: parseFloat(m[2]),
          blur: m[3] ? parseFloat(m[3]) : 0
        }
      }
    }
  }
  return result
}
