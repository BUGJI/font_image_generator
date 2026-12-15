import postcss from 'postcss'
import valueParser, { type FunctionNode, type Node as ValueNode } from 'postcss-value-parser'

export const FALLBACK_FONT = 'sans-serif'

// 颜色转换集中在 lib/color.ts，这里保留旧导出路径给现有调用方与测试使用
export { blendOnWhite, hexToRgba } from './color'

export function quoteFamily(name: string) {
  return `"${name.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`
}

// 通用字体族（sans-serif 等）不能加引号，否则会被当成一个不存在的具体字体名
export function fontFamilyExpr(name: string) {
  return name === FALLBACK_FONT ? FALLBACK_FONT : quoteFamily(name)
}

/** 保留注释移除的旧接口，实际解析统一交给 postcss */
export function stripCssComments(css: string) {
  try {
    return postcss.parse(`a{${css}}`).first?.toString().replace(/^a\{|\}$/g, '') ?? ''
  } catch {
    return css
  }
}

export interface CssDiagnostic {
  line: number
  column: number
  message: string
}

export interface CssDeclaration {
  prop: string
  value: string
  line: number
  column: number
}

export interface CssAnalysis {
  declarations: Record<string, string>
  list: CssDeclaration[]
  errors: CssDiagnostic[]
  warnings: CssDiagnostic[]
}

const WRAP_OFFSET_LINES = 1

function positioned(start: { line: number; column: number } | undefined): { line: number; column: number } {
  if (!start) return { line: 1, column: 1 }
  return {
    line: Math.max(1, start.line - WRAP_OFFSET_LINES),
    column: start.column
  }
}

/**
 * 用 postcss 解析自定义 CSS 声明列表。
 * 字符串转义、注释、嵌套函数、url()、分号与逗号都由成熟解析器处理；
 * 语法错误或非声明节点会返回带行列号的诊断信息，而不是静默丢弃。
 */
export function analyzeCustomCss(css: string): CssAnalysis {
  const declarations: Record<string, string> = {}
  const list: CssDeclaration[] = []
  const errors: CssDiagnostic[] = []
  const warnings: CssDiagnostic[] = []

  if (!css.trim()) return { declarations, list, errors, warnings }

  let root: postcss.Root
  try {
    // 包一层规则，让顶层声明列表成为合法的 CSS 文档；换行保持行号一致
    root = postcss.parse(`a{\n${css}\n}`, { from: undefined })
  } catch (err) {
    const syntax = err as { reason?: string; line?: number; column?: number }
    const line = Math.max(1, (syntax.line ?? WRAP_OFFSET_LINES + 1) - WRAP_OFFSET_LINES)
    errors.push({
      line,
      column: syntax.column ?? 1,
      message: syntax.reason ?? (err instanceof Error ? err.message : String(err))
    })
    return { declarations, list, errors, warnings }
  }

  const rule = root.first
  if (rule && 'nodes' in rule) {
    for (const node of rule.nodes ?? []) {
      if (node.type === 'comment') continue
      const pos = positioned(node.source?.start)
      if (node.type === 'decl') {
        const trimmed = node.value.trim()
        const value = node.important ? `${trimmed} !important` : trimmed
        declarations[node.prop.toLowerCase()] = value
        list.push({ prop: node.prop, value, ...pos })
        const filter = node.prop.toLowerCase() === 'filter' ? node.value : ''
        if (filter) {
          for (const name of unsupportedFilterFunctions(filter)) {
            warnings.push({
              ...pos,
              message: `filter: unsupported function "${name}"; bounds use a conservative fallback`
            })
          }
        }
      } else {
        // 自定义 CSS 只接受声明列表，规则 / at-rule 等结构不参与内联样式
        errors.push({
          ...pos,
          message: 'only declarations are supported; rules and at-rules are not allowed'
        })
      }
    }
  }

  return { declarations, list, errors, warnings }
}

export function splitCssDeclarations(css: string): string[] {
  return analyzeCustomCss(css).list.map(item => `${item.prop}: ${item.value}`)
}

export function parseRawCssDeclarations(css: string): Record<string, string> {
  return analyzeCustomCss(css).declarations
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

const LENGTH_RE = /^([+-]?(?:\d+\.?\d*|\.\d+))(px)?$/i

function parseLengthNode(node: ValueNode): number | null {
  if (node.type !== 'word') return null
  const match = node.value.match(LENGTH_RE)
  if (!match) return null
  const value = parseFloat(match[1])
  return Number.isFinite(value) ? value : null
}

function meaningfulNodes(nodes: ValueNode[]): ValueNode[] {
  return nodes.filter(node => node.type !== 'space' && node.type !== 'comment' && node.type !== 'div')
}

function splitCommaNodes(value: string): ValueNode[][] {
  const parsed = valueParser(value)
  const groups: ValueNode[][] = [[]]
  for (const node of parsed.nodes) {
    if (node.type === 'div' && node.value === ',') {
      groups.push([])
    } else {
      groups[groups.length - 1].push(node)
    }
  }
  return groups
}

function topLevelFunctions(value: string): FunctionNode[] {
  const result: FunctionNode[] = []
  for (const node of valueParser(value).nodes) {
    if (node.type === 'function') result.push(node)
  }
  return result
}

function parseShadowNodes(nodes: ValueNode[]): TextShadow | null {
  const lengths: number[] = []
  for (const node of meaningfulNodes(nodes)) {
    const value = parseLengthNode(node)
    if (value === null) continue
    lengths.push(value)
    if (lengths.length === 3) break
  }
  if (lengths.length < 2) return null
  return {
    offsetX: lengths[0],
    offsetY: lengths[1],
    blur: lengths[2] ?? 0
  }
}

// 只解析「偏移量在前」的写法，形如 1px 2px 3px / 1px 2px 3px #000
export function parseTextShadow(value: string): TextShadow | null {
  return parseShadowNodes(splitCommaNodes(value)[0] ?? [])
}

export function parseShadowList(value: string): TextShadow[] {
  return splitCommaNodes(value)
    .map(parseShadowNodes)
    .filter((shadow): shadow is TextShadow => shadow !== null)
}

function parseDropShadowFunction(fn: FunctionNode): { x: number; y: number; blur: number } | null {
  const lengths: number[] = []
  for (const node of meaningfulNodes(fn.nodes)) {
    const value = parseLengthNode(node)
    if (value === null) continue
    lengths.push(value)
    if (lengths.length === 3) break
  }
  if (lengths.length < 2) return null
  return { x: lengths[0], y: lengths[1], blur: lengths[2] ?? 0 }
}

/** filter 中的 blur() 半径总和（旧接口，保留给调用方） */
export function parseFilterBlurRadius(value: string): number {
  let total = 0
  for (const fn of topLevelFunctions(value)) {
    if (fn.value.toLowerCase() !== 'blur') continue
    const radius = parseLengthNode(meaningfulNodes(fn.nodes)[0] ?? { type: 'space', value: '' })
    if (radius !== null) total += radius
  }
  return total
}

/** filter 中的 drop-shadow() 列表（旧接口；边界计算请使用 computeFilterExtraBounds） */
export function parseFilterDropShadow(value: string): Array<{ x: number; y: number; blur: number }> {
  const result: Array<{ x: number; y: number; blur: number }> = []
  for (const fn of topLevelFunctions(value)) {
    if (fn.value.toLowerCase() !== 'drop-shadow') continue
    const shadow = parseDropShadowFunction(fn)
    if (shadow) result.push(shadow)
  }
  return result
}

/**
 * 无法可靠估算外扩范围的 filter 函数按固定保守值处理。
 * url() 等引用型滤镜可能随元素尺寸缩放，没有解析器就无法得出精确边界。
 */
export const UNKNOWN_FILTER_FALLBACK_PX = 128

const NON_EXPANDING_FILTERS = new Set([
  'brightness',
  'contrast',
  'saturate',
  'hue-rotate',
  'sepia',
  'grayscale',
  'invert',
  'opacity'
])

export interface FilterBounds {
  left: number
  right: number
  top: number
  bottom: number
  unsupported: string[]
}

/**
 * CSS blur radius corresponds to a visible Gaussian spill of roughly 2x the
 * radius in Chromium/Skia (sigma ~= radius / 2, visible extent ~= 4 sigma).
 * The browser pixel probe test guards this against regressions.
 */
export const FILTER_BLUR_VISUAL_FACTOR = 2

/**
 * 按 CSS filter 链顺序累计外扩边界。
 * blur(r) 向四周扩展 r；drop-shadow(x, y, blur) 作用在前一步结果（包括之前的阴影）上，
 * 因此后一个阴影会继续基于前一个阴影的外扩继续扩张。
 * 这里按四边分别计算：阴影只会向偏移方向 + 模糊半径方向扩张。
 */
export function computeFilterBounds(filter: string): FilterBounds {
  let left = 0
  let right = 0
  let top = 0
  let bottom = 0
  const unsupported: string[] = []

  for (const fn of topLevelFunctions(filter)) {
    const name = fn.value.toLowerCase()
    if (NON_EXPANDING_FILTERS.has(name)) continue
    if (name === 'blur') {
      const radius = parseLengthNode(meaningfulNodes(fn.nodes)[0] ?? { type: 'space', value: '' }) ?? 0
      const spread = Math.abs(radius) * FILTER_BLUR_VISUAL_FACTOR
      left += spread
      right += spread
      top += spread
      bottom += spread
      continue
    }
    if (name === 'drop-shadow') {
      const shadow = parseDropShadowFunction(fn)
      if (!shadow) continue
      const blur = Math.abs(shadow.blur) * FILTER_BLUR_VISUAL_FACTOR
      // 原图仍在，阴影扩展的部分与当前边界取并集
      left += Math.max(0, blur - shadow.x)
      right += Math.max(0, blur + shadow.x)
      top += Math.max(0, blur - shadow.y)
      bottom += Math.max(0, blur + shadow.y)
      continue
    }
    // 未知函数：保守外扩并记录，调用方可在界面上提示
    unsupported.push(fn.value)
    left += UNKNOWN_FILTER_FALLBACK_PX
    right += UNKNOWN_FILTER_FALLBACK_PX
    top += UNKNOWN_FILTER_FALLBACK_PX
    bottom += UNKNOWN_FILTER_FALLBACK_PX
  }

  return { left, right, top, bottom, unsupported }
}

function unsupportedFilterFunctions(filter: string): string[] {
  return computeFilterBounds(filter).unsupported
}

export interface TextExtraBoundsResult {
  x: number
  y: number
  unsupportedFilters: string[]
}

/** 与 computeTextExtraBounds 相同，但额外返回无法精确估算的自定义滤镜函数 */
export function analyzeTextExtraBounds(style: Record<string, string>): TextExtraBoundsResult {
  let left = 0
  let right = 0
  let top = 0
  let bottom = 0

  const shadow = style['text-shadow']
  if (shadow && shadow.trim() !== 'none') {
    let x = 0
    let y = 0
    for (const item of parseShadowList(shadow)) {
      x = Math.max(x, Math.abs(item.offsetX) + item.blur)
      y = Math.max(y, Math.abs(item.offsetY) + item.blur)
    }
    left = Math.max(left, x)
    right = Math.max(right, x)
    top = Math.max(top, y)
    bottom = Math.max(bottom, y)
  }

  const stroke = style['-webkit-text-stroke'] || style['text-stroke']
  if (stroke) {
    const match = stroke.match(/([\d.]+)/)
    if (match) {
      const width = parseFloat(match[1])
      if (Number.isFinite(width)) {
        left = Math.max(left, width)
        right = Math.max(right, width)
        top = Math.max(top, width)
        bottom = Math.max(bottom, width)
      }
    }
  }

  const filterBounds = computeFilterBounds(style.filter || '')
  left += filterBounds.left
  right += filterBounds.right
  top += filterBounds.top
  bottom += filterBounds.bottom

  return {
    x: Math.max(left, right),
    y: Math.max(top, bottom),
    unsupportedFilters: filterBounds.unsupported
  }
}

/** 从最终内联样式反推越界范围，效果器与自定义 CSS 共用同一套逻辑 */
export function computeTextExtraBounds(style: Record<string, string>) {
  const { x, y } = analyzeTextExtraBounds(style)
  return { x, y }
}

export function parseCustomCss(css: string): ParsedCss {
  return parseCssDeclarations(analyzeCustomCss(css).declarations)
}

/** 从已解析的声明表提取渲染相关字段，避免对同一份 CSS 重复 parse */
export function parseCssDeclarations(declarations: Record<string, string>): ParsedCss {
  const result: ParsedCss = {}
  for (const [prop, value] of Object.entries(declarations)) {
    if (prop === 'font-size') {
      const first = meaningfulNodes(valueParser(value).nodes)[0]
      const size = first ? parseLengthNode(first) : null
      if (size !== null) result.fontSize = size
    } else if (prop === 'font-weight') {
      result.fontWeight = value
    } else if (prop === 'font-style') {
      result.fontStyle = value
    } else if (prop === 'font-family') {
      result.fontFamily = value
    } else if (prop === 'color') {
      result.color = value
    } else if (prop === '-webkit-text-stroke' || prop === 'text-stroke') {
      const parsed = valueParser(value)
      const nodes = meaningfulNodes(parsed.nodes)
      const width = nodes[0] ? parseLengthNode(nodes[0]) : null
      if (width !== null && nodes.length > 1) {
        const color = valueParser.stringify(nodes.slice(1)).trim()
        if (color) result.stroke = { width, color }
      }
    } else if (prop === 'text-shadow') {
      const shadows = parseShadowList(value)
      if (shadows.length > 0) result.textShadows = shadows
    }
  }
  return result
}
