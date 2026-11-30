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

// 按顶层分隔符切分，避免 url(data:...;base64,...)、rgb(...) 或引号内的分隔符被误切
function splitTopLevel(input: string, separator: string): string[] {
  const result: string[] = []
  let depth = 0
  let quote = ''
  let buf = ''
  for (const ch of input) {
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
    if (ch === separator && depth === 0) {
      result.push(buf)
      buf = ''
      continue
    }
    buf += ch
  }
  result.push(buf)
  return result
}

// 按顶层分号切分声明
export function splitCssDeclarations(css: string): string[] {
  return splitTopLevel(stripCssComments(css), ';').filter(decl => decl.trim())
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

export interface TextShadow {
  offsetX: number
  offsetY: number
  blur: number
}

export interface ParsedCss {
  fontSize?: number
  fontWeight?: string
  fontStyle?: string
  fontFamily?: string
  color?: string
  stroke?: { width: number; color: string }
  textShadows?: TextShadow[]
}

// 只解析「偏移量在前」的写法，形如 1px 2px 3px / 1px 2px 3px #000
export function parseTextShadow(value: string): TextShadow | null {
  const m = value.trim().match(/^(-?[\d.]+)(?:px)?\s+(-?[\d.]+)(?:px)?(?:\s+(-?[\d.]+)(?:px)?)?/)
  if (!m) return null
  return {
    offsetX: parseFloat(m[1]),
    offsetY: parseFloat(m[2]),
    blur: m[3] ? parseFloat(m[3]) : 0
  }
}

export function parseShadowList(value: string): TextShadow[] {
  return splitTopLevel(value, ',')
    .map(parseTextShadow)
    .filter((shadow): shadow is TextShadow => shadow !== null)
}

// filter 中的 blur() 会外扩整个元素的渲染结果，叠加在阴影外扩之上
export function parseFilterBlurRadius(value: string): number {
  let total = 0
  for (const match of String(value).matchAll(/blur\(\s*([\d.]+)(?:px)?\s*\)/g)) {
    const n = parseFloat(match[1])
    if (Number.isFinite(n)) total += n
  }
  return total
}

/** filter 中的 drop-shadow() 也会按偏移 + 模糊外扩 */
export function parseFilterDropShadow(value: string): Array<{ x: number; y: number; blur: number }> {
  const result: Array<{ x: number; y: number; blur: number }> = []
  const pattern = /drop-shadow\(\s*(-?[\d.]+)(?:px)?\s+(-?[\d.]+)(?:px)?(?:\s+([\d.]+)(?:px)?)?/g
  for (const match of String(value).matchAll(pattern)) {
    const x = parseFloat(match[1])
    const y = parseFloat(match[2])
    const blur = match[3] ? parseFloat(match[3]) : 0
    if (Number.isFinite(x) && Number.isFinite(y)) {
      result.push({ x, y, blur: Number.isFinite(blur) ? blur : 0 })
    }
  }
  return result
}

/** 从最终内联样式反推越界范围，效果器与自定义 CSS 共用同一套逻辑 */
export function computeTextExtraBounds(style: Record<string, string>) {
  let x = 0
  let y = 0

  const shadow = style['text-shadow']
  if (shadow && shadow.trim() !== 'none') {
    for (const item of parseShadowList(shadow)) {
      x = Math.max(x, Math.abs(item.offsetX) + item.blur)
      y = Math.max(y, Math.abs(item.offsetY) + item.blur)
    }
  }

  const stroke = style['-webkit-text-stroke'] || style['text-stroke']
  if (stroke) {
    const match = stroke.match(/([\d.]+)/)
    if (match) {
      const width = parseFloat(match[1])
      if (Number.isFinite(width)) {
        x = Math.max(x, width)
        y = Math.max(y, width)
      }
    }
  }

  for (const shadow of parseFilterDropShadow(style.filter || '')) {
    x = Math.max(x, Math.abs(shadow.x) + shadow.blur)
    y = Math.max(y, Math.abs(shadow.y) + shadow.blur)
  }

  const blur = parseFilterBlurRadius(style.filter || '')
  return { x: x + blur, y: y + blur }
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
      const shadows = parseShadowList(value)
      if (shadows.length > 0) result.textShadows = shadows
    }
  }
  return result
}
