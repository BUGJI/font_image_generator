// 结构化文字效果：效果器只描述“要什么效果”，由 resolveEffects 统一合并成内联样式。
// 同一通道（text-shadow / filter / transform）按列表顺序拼接，避免后写的效果覆盖先写的效果。

export type EffectKind = 'shadow' | 'outline' | 'glow' | 'stroke' | 'blur' | 'perspective'

export interface EffectParams {
  // shadow
  x: number
  y: number
  blur: number
  repeat: number
  // outline / stroke
  width: number
  // glow / blur
  radius: number
  layers: number
  // 共用颜色
  color: string
  // stroke
  hollow: boolean
  // perspective
  perspective: number
  rotateX: number
  rotateY: number
  skewX: number
}

export interface TextEffect {
  id: string
  kind: EffectKind
  enabled: boolean
  params: EffectParams
}

export const EFFECT_KINDS: EffectKind[] = [
  'shadow',
  'outline',
  'glow',
  'stroke',
  'blur',
  'perspective'
]

export const EFFECT_LABEL_KEYS: Record<EffectKind, string> = {
  shadow: 'effect.shadow',
  outline: 'effect.outline',
  glow: 'effect.glow',
  stroke: 'effect.stroke',
  blur: 'effect.blur',
  perspective: 'effect.perspective'
}

export const MAX_EFFECTS = 30

const DEFAULT_PARAMS: EffectParams = {
  x: 4,
  y: 4,
  blur: 8,
  repeat: 1,
  width: 2,
  radius: 16,
  layers: 1,
  color: '#000000ff',
  hollow: false,
  perspective: 300,
  rotateX: 0,
  rotateY: 0,
  skewX: 0
}

const KIND_DEFAULTS: Record<EffectKind, Partial<EffectParams>> = {
  shadow: { x: 4, y: 4, blur: 8, repeat: 1, color: '#00000080' },
  outline: { width: 2, color: '#000000ff' },
  glow: { radius: 20, layers: 1, color: '#00aaffff' },
  stroke: { width: 8, color: '#ffffffff', hollow: true },
  blur: { radius: 4 },
  perspective: { perspective: 300, rotateX: 50, rotateY: 15, skewX: -15 }
}

const HEX_COLOR = /^#([0-9a-f]{6})([0-9a-f]{2})?$/i

let effectSeq = 0

function nextEffectId() {
  effectSeq += 1
  return `effect-${Date.now().toString(36)}-${effectSeq.toString(36)}-${Math.random().toString(36).slice(2, 7)}`
}

function clampNumber(value: unknown, min: number, max: number, fallback: number) {
  const n = Number(value)
  if (!Number.isFinite(n)) return fallback
  return Math.min(max, Math.max(min, n))
}

function clampInteger(value: unknown, min: number, max: number, fallback: number) {
  return Math.round(clampNumber(value, min, max, fallback))
}

function normalizeColor(value: unknown, fallback: string) {
  if (typeof value !== 'string') return fallback
  const match = HEX_COLOR.exec(value.trim())
  if (!match) return fallback
  return `#${match[1].toLowerCase()}${(match[2] ?? 'ff').toLowerCase()}`
}

/** 数字进 CSS 前统一裁掉多余小数，避免 3.0000000000000004px 这类输出 */
function fmt(value: number) {
  return String(Math.round(value * 100) / 100)
}

export function createEffect(
  kind: EffectKind,
  overrides: Partial<EffectParams> = {}
): TextEffect {
  return {
    id: nextEffectId(),
    kind,
    enabled: true,
    params: { ...DEFAULT_PARAMS, ...KIND_DEFAULTS[kind], ...overrides }
  }
}

export function cloneEffect(effect: TextEffect): TextEffect {
  return {
    id: nextEffectId(),
    kind: effect.kind,
    enabled: effect.enabled,
    params: { ...effect.params }
  }
}

export interface EffectRecipe {
  key: string
  labelKey: string
  hintKey?: string
  effects: Array<{ kind: EffectKind; params?: Partial<EffectParams> }>
}

// 旧版 CSS 预设改成“效果配方”，一次性插入可继续编辑的效果卡片
export const EFFECT_RECIPES: EffectRecipe[] = [
  {
    key: 'font-stroke',
    labelKey: 'preset.stroke',
    hintKey: 'preset.stroke.comment',
    effects: [{ kind: 'stroke', params: { width: 8, color: '#ffffffff', hollow: true } }]
  },
  {
    key: 'anaglyph',
    labelKey: 'preset.anaglyph',
    effects: [
      { kind: 'shadow', params: { x: 3, y: 0, blur: 0, color: '#ff0000ff', repeat: 1 } },
      { kind: 'shadow', params: { x: -3, y: 0, blur: 0, color: '#00ffffff', repeat: 1 } }
    ]
  },
  {
    key: '3d',
    labelKey: 'preset.3d',
    effects: [
      { kind: 'perspective', params: { perspective: 300, rotateX: 50, rotateY: 15, skewX: -15 } }
    ]
  },
  {
    key: 'blur',
    labelKey: 'preset.blur',
    effects: [{ kind: 'blur', params: { radius: 4 } }]
  },
  {
    key: 'glow',
    labelKey: 'preset.glow',
    effects: [{ kind: 'glow', params: { radius: 20, color: '#00aaffff', layers: 1 } }]
  },
  {
    key: 'shadow',
    labelKey: 'preset.shadow',
    effects: [
      { kind: 'shadow', params: { x: 4, y: 4, blur: 8, color: '#00000080', repeat: 1 } }
    ]
  },
  {
    key: 'outline',
    labelKey: 'preset.outline',
    effects: [{ kind: 'outline', params: { width: 2, color: '#000000ff' } }]
  },
  {
    key: 'neon',
    labelKey: 'preset.neon',
    hintKey: 'preset.neon.comment',
    effects: [
      { kind: 'glow', params: { radius: 4, color: '#ffffffff', layers: 1 } },
      { kind: 'glow', params: { radius: 12, color: '#00ffffff', layers: 1 } },
      { kind: 'glow', params: { radius: 24, color: '#00ffffff', layers: 1 } },
      { kind: 'glow', params: { radius: 48, color: '#00ffffff', layers: 1 } }
    ]
  },
  {
    key: 'long-shadow',
    labelKey: 'preset.longShadow',
    effects: [
      {
        kind: 'shadow',
        params: { x: 1, y: 1, blur: 0, color: '#555555ff', repeat: 6 }
      }
    ]
  },
  {
    key: 'emboss',
    labelKey: 'preset.emboss',
    hintKey: 'preset.emboss.comment',
    effects: [
      { kind: 'shadow', params: { x: -2, y: -2, blur: 3, color: '#ffffffb3', repeat: 1 } },
      { kind: 'shadow', params: { x: 2, y: 2, blur: 3, color: '#00000080', repeat: 1 } }
    ]
  }
]

export function recipeEffects(key: string): TextEffect[] {
  const recipe = EFFECT_RECIPES.find(item => item.key === key)
  if (!recipe) return []
  return recipe.effects.map(effect => createEffect(effect.kind, effect.params))
}

export interface EffectConflict {
  channel: 'text-stroke'
  /** 被覆盖的效果 id，用于在对应卡片上显示警告 */
  effectId: string
  /** 最终生效的效果 id */
  winnerId: string
}

export interface ResolvedEffects {
  textShadow: string
  filter: string
  transform: string
  color: string
  textStroke: string
  bounds: { x: number; y: number }
  hasGeometryTransform: boolean
  conflicts: EffectConflict[]
}

/**
 * 合并效果列表：
 * - 数组靠前 = 文本阴影绘制在上层（与 CSS text-shadow 的层叠顺序一致）
 * - filter / transform 也按数组顺序拼接
 * - color / -webkit-text-stroke 是单值通道，后出现的效果生效；重复的描边会记录冲突
 */
export function resolveEffects(effects: TextEffect[]): ResolvedEffects {
  const shadows: string[] = []
  const filters: string[] = []
  const transforms: string[] = []
  const conflicts: EffectConflict[] = []
  let color = ''
  let textStroke = ''
  const strokeIds: string[] = []
  let maxX = 0
  let maxY = 0
  let blurSum = 0
  let hasGeometryTransform = false

  for (const effect of effects) {
    if (!effect.enabled) continue
    const p = effect.params

    switch (effect.kind) {
      case 'shadow': {
        const repeat = clampInteger(p.repeat, 1, 20, 1)
        for (let i = 1; i <= repeat; i++) {
          shadows.push(`${fmt(p.x * i)}px ${fmt(p.y * i)}px ${fmt(p.blur)}px ${p.color}`)
        }
        maxX = Math.max(maxX, Math.abs(p.x) * repeat + p.blur)
        maxY = Math.max(maxY, Math.abs(p.y) * repeat + p.blur)
        break
      }
      case 'outline': {
        const width = Math.max(0, p.width)
        if (width > 0) {
          const dirs = [
            [-1, -1], [0, -1], [1, -1],
            [-1, 0], [1, 0],
            [-1, 1], [0, 1], [1, 1]
          ]
          for (const [dx, dy] of dirs) {
            shadows.push(`${fmt(dx * width)}px ${fmt(dy * width)}px 0 ${p.color}`)
          }
          maxX = Math.max(maxX, width)
          maxY = Math.max(maxY, width)
        }
        break
      }
      case 'glow': {
        const radius = Math.max(0, p.radius)
        const layers = clampInteger(p.layers, 1, 6, 1)
        for (let i = 1; i <= layers; i++) {
          shadows.push(`0 0 ${fmt(radius * i / layers)}px ${p.color}`)
        }
        maxX = Math.max(maxX, radius)
        maxY = Math.max(maxY, radius)
        break
      }
      case 'stroke': {
        strokeIds.push(effect.id)
        textStroke = `${fmt(Math.max(0, p.width))}px ${p.color}`
        // 描边是单值通道：最后一个描边决定填充色，避免前一个镂空残留
        color = p.hollow ? 'transparent' : ''
        maxX = Math.max(maxX, p.width)
        maxY = Math.max(maxY, p.width)
        break
      }
      case 'blur': {
        const radius = Math.max(0, p.radius)
        if (radius > 0) {
          filters.push(`blur(${fmt(radius)}px)`)
          // filter 是整体后处理，阴影外扩之后还要再加模糊半径
          blurSum += radius
        }
        break
      }
      case 'perspective': {
        if (p.rotateX || p.rotateY || p.skewX) {
          const parts: string[] = []
          if (p.perspective > 0) parts.push(`perspective(${fmt(p.perspective)}px)`)
          if (p.rotateX) parts.push(`rotateX(${fmt(p.rotateX)}deg)`)
          if (p.rotateY) parts.push(`rotateY(${fmt(p.rotateY)}deg)`)
          if (p.skewX) parts.push(`skewX(${fmt(p.skewX)}deg)`)
          transforms.push(parts.join(' '))
          hasGeometryTransform = true
        }
        break
      }
    }
  }

  // 文字描边是单值通道：最后一个生效，其余卡片标记为被覆盖
  if (strokeIds.length > 1) {
    const winnerId = strokeIds[strokeIds.length - 1]
    for (const effectId of strokeIds.slice(0, -1)) {
      conflicts.push({ channel: 'text-stroke', effectId, winnerId })
    }
  }

  return {
    textShadow: shadows.join(', '),
    filter: filters.join(' '),
    transform: transforms.join(' '),
    color,
    textStroke,
    bounds: { x: maxX + blurSum, y: maxY + blurSum },
    hasGeometryTransform,
    conflicts
  }
}

/** 把解析结果拼成可直接写入自定义 CSS 的声明，效果器与预设按钮共用 */
export function resolvedEffectsToCss(resolved: ResolvedEffects): string {
  const lines: string[] = []
  if (resolved.textShadow) lines.push(`text-shadow: ${resolved.textShadow};`)
  if (resolved.filter) lines.push(`filter: ${resolved.filter};`)
  if (resolved.textStroke) lines.push(`-webkit-text-stroke: ${resolved.textStroke};`)
  if (resolved.color) lines.push(`color: ${resolved.color};`)
  if (resolved.transform) lines.push(`transform: ${resolved.transform};`)
  return lines.join('\n')
}

/** 效果配方对应的 CSS 片段，供“点击预设插入自定义 CSS”使用 */
export function recipeCss(key: string): string {
  const recipe = EFFECT_RECIPES.find(item => item.key === key)
  if (!recipe) return ''
  return resolvedEffectsToCss(resolveEffects(recipeEffects(key)))
}

/** 读取本地存档时做白名单与范围校验，坏数据不会带崩预览 */
export function sanitizeEffects(value: unknown): TextEffect[] {
  if (!Array.isArray(value)) return []
  const result: TextEffect[] = []
  const usedIds = new Set<string>()

  for (const item of value.slice(0, MAX_EFFECTS)) {
    if (!item || typeof item !== 'object') continue
    const raw = item as Partial<TextEffect>
    if (!EFFECT_KINDS.includes(raw.kind as EffectKind)) continue

    const kind = raw.kind as EffectKind
    const effect = createEffect(kind)
    if (typeof raw.id === 'string' && raw.id.trim() && !usedIds.has(raw.id)) {
      effect.id = raw.id.slice(0, 64)
    }
    usedIds.add(effect.id)
    if (typeof raw.enabled === 'boolean') effect.enabled = raw.enabled

    const params = (raw.params && typeof raw.params === 'object'
      ? raw.params
      : {}) as Record<string, unknown>
    const fallback = effect.params

    effect.params = {
      x: clampNumber(params.x, -500, 500, fallback.x),
      y: clampNumber(params.y, -500, 500, fallback.y),
      blur: clampNumber(params.blur, 0, 500, fallback.blur),
      repeat: clampInteger(params.repeat, 1, 20, fallback.repeat),
      width: clampNumber(params.width, 0, 100, fallback.width),
      radius: clampNumber(params.radius, 0, 200, fallback.radius),
      layers: clampInteger(params.layers, 1, 6, fallback.layers),
      color: normalizeColor(params.color, fallback.color),
      hollow: typeof params.hollow === 'boolean' ? params.hollow : fallback.hollow,
      perspective: clampNumber(params.perspective, 0, 2000, fallback.perspective),
      rotateX: clampNumber(params.rotateX, -180, 180, fallback.rotateX),
      rotateY: clampNumber(params.rotateY, -180, 180, fallback.rotateY),
      skewX: clampNumber(params.skewX, -180, 180, fallback.skewX)
    }
    result.push(effect)
  }

  return result
}
