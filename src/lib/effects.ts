// 结构化文字效果：效果器只描述“要什么效果”，由 resolveEffects 统一合并成内联样式。
// 同一通道（text-shadow / filter / transform）按列表顺序拼接，避免后写的效果覆盖先写的效果。

import { mixHexColor, normalizeColor } from '@/lib/color'
import { computeFilterBounds } from '@/lib/css'
import { clampInteger, clampNumber, pickEnum } from '@/lib/validate'
import type { MessageKey } from '@/i18n/types'

export { mixHexColor }

export type GradientType = 'linear' | 'radial' | 'conic'
export type PatternType = 'stripes' | 'dots' | 'checker' | 'grid'
export type BlendMode =
  | 'normal'
  | 'multiply'
  | 'screen'
  | 'overlay'
  | 'darken'
  | 'lighten'
  | 'difference'
  | 'exclusion'
  | 'hue'
  | 'saturation'
  | 'color'
  | 'luminosity'

export type EffectKind =
  | 'shadow'
  | 'outline'
  | 'glow'
  | 'stroke'
  | 'blur'
  | 'perspective'
  | 'gradient'
  | 'pattern'
  | 'extrude'
  | 'dropShadow'
  | 'emboss'
  | 'multiStroke'
  | 'chromatic'
  | 'blend'
  | 'grade'

export interface EffectParams {
  // shadow / dropShadow / chromatic
  x: number
  y: number
  blur: number
  repeat: number
  // outline / stroke / multiStroke
  width: number
  // glow / blur
  radius: number
  layers: number
  // 共用颜色
  color: string
  // stroke / multiStroke
  hollow: boolean
  // perspective
  perspective: number
  rotateX: number
  rotateY: number
  rotateZ: number
  skewX: number
  scale: number
  flipX: boolean
  flipY: boolean
  // gradient / extrude / emboss / pattern / chromatic
  angle: number
  colorEnd: string
  // gradient
  gradientType: GradientType
  stopCount: number
  colorMid: string
  colorMid2: string
  colorMid3: string
  // pattern
  patternType: PatternType
  patternSize: number
  patternAngle: number
  // extrude / emboss
  depth: number
  // blend
  blendMode: BlendMode
  // grade
  brightness: number
  contrast: number
  saturate: number
  hue: number
  sepia: number
  grayscale: number
}

export interface TextEffect {
  id: string
  kind: EffectKind
  enabled: boolean
  params: EffectParams
}

export const GRADIENT_TYPES: GradientType[] = ['linear', 'radial', 'conic']
export const PATTERN_TYPES: PatternType[] = ['stripes', 'dots', 'checker', 'grid']

export const GRADIENT_LABEL_KEYS: Record<GradientType, MessageKey> = {
  linear: 'effect.gradientLinear',
  radial: 'effect.gradientRadial',
  conic: 'effect.gradientConic'
}

export const PATTERN_LABEL_KEYS: Record<PatternType, MessageKey> = {
  stripes: 'effect.patternStripes',
  dots: 'effect.patternDots',
  checker: 'effect.patternChecker',
  grid: 'effect.patternGrid'
}
export const BLEND_MODES: BlendMode[] = [
  'normal',
  'multiply',
  'screen',
  'overlay',
  'darken',
  'lighten',
  'difference',
  'exclusion',
  'hue',
  'saturation',
  'color',
  'luminosity'
]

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
  rotateZ: 0,
  skewX: 0,
  scale: 1,
  flipX: false,
  flipY: false,
  angle: 135,
  colorEnd: '#00aaffff',
  gradientType: 'linear',
  stopCount: 2,
  colorMid: '#ff5f6dff',
  colorMid2: '#ffc371ff',
  colorMid3: '#00ffffff',
  patternType: 'stripes',
  patternSize: 12,
  patternAngle: 45,
  depth: 12,
  blendMode: 'normal',
  brightness: 1,
  contrast: 1,
  saturate: 1,
  hue: 0,
  sepia: 0,
  grayscale: 0
}

export interface EffectDefinition {
  /** i18n key，EffectRack 的添加菜单和卡片标题共用 */
  labelKey: MessageKey
  /** 该效果的初始参数，覆盖 DEFAULT_PARAMS 后使用 */
  defaults: Partial<EffectParams>
  /** 是否使用主颜色 */
  hasColor: boolean
  /** 是否使用结束颜色（渐变、图案、立体等） */
  hasColorEnd: boolean
}

// 每种效果的唯一元数据来源：新增效果时先在这里登记，
// EFFECT_KINDS / EFFECT_LABEL_KEYS / 创建默认值都会自动同步。
export const EFFECT_DEFINITIONS = {
  shadow: {
    labelKey: 'effect.shadow',
    defaults: { x: 4, y: 4, blur: 8, repeat: 1, color: '#00000080' },
    hasColor: true,
    hasColorEnd: false
  },
  outline: {
    labelKey: 'effect.outline',
    defaults: { width: 2, color: '#000000ff' },
    hasColor: true,
    hasColorEnd: false
  },
  glow: {
    labelKey: 'effect.glow',
    defaults: { radius: 20, layers: 1, color: '#00aaffff' },
    hasColor: true,
    hasColorEnd: false
  },
  stroke: {
    labelKey: 'effect.stroke',
    defaults: { width: 8, color: '#ffffffff', hollow: true },
    hasColor: true,
    hasColorEnd: false
  },
  blur: {
    labelKey: 'effect.blur',
    defaults: { radius: 4 },
    hasColor: false,
    hasColorEnd: false
  },
  perspective: {
    labelKey: 'effect.perspective',
    defaults: {
      perspective: 300,
      rotateX: 50,
      rotateY: 15,
      rotateZ: 0,
      skewX: -15,
      scale: 1,
      flipX: false,
      flipY: false
    },
    hasColor: false,
    hasColorEnd: false
  },
  gradient: {
    labelKey: 'effect.gradient',
    defaults: {
      gradientType: 'linear',
      stopCount: 2,
      angle: 135,
      color: '#ffffffff',
      colorMid: '#ff5f6dff',
      colorMid2: '#ffc371ff',
      colorMid3: '#00ffffff',
      colorEnd: '#00aaffff'
    },
    hasColor: true,
    hasColorEnd: true
  },
  pattern: {
    labelKey: 'effect.pattern',
    defaults: {
      patternType: 'stripes',
      patternSize: 12,
      patternAngle: 45,
      color: '#ffffffff',
      colorEnd: '#00000000'
    },
    hasColor: true,
    hasColorEnd: true
  },
  extrude: {
    labelKey: 'effect.extrude',
    defaults: { depth: 12, angle: 45, color: '#333333ff', colorEnd: '#333333ff' },
    hasColor: true,
    hasColorEnd: true
  },
  dropShadow: {
    labelKey: 'effect.dropShadow',
    defaults: { x: 0, y: 6, blur: 12, layers: 1, color: '#00000080' },
    hasColor: true,
    hasColorEnd: false
  },
  emboss: {
    labelKey: 'effect.emboss',
    defaults: { angle: 45, depth: 2, blur: 2, color: '#ffffffb3', colorEnd: '#00000080' },
    hasColor: true,
    hasColorEnd: true
  },
  multiStroke: {
    labelKey: 'effect.multiStroke',
    defaults: { layers: 2, width: 2, color: '#ffffffff', colorEnd: '#00aaffff', hollow: true },
    hasColor: true,
    hasColorEnd: true
  },
  chromatic: {
    labelKey: 'effect.chromatic',
    defaults: { x: 3, y: 0, blur: 0, color: '#ff0000ff', colorEnd: '#00ffffff' },
    hasColor: true,
    hasColorEnd: true
  },
  blend: {
    labelKey: 'effect.blend',
    defaults: { blendMode: 'multiply' },
    hasColor: false,
    hasColorEnd: false
  },
  grade: {
    labelKey: 'effect.grade',
    defaults: { brightness: 1, contrast: 1, saturate: 1, hue: 0, sepia: 0, grayscale: 0 },
    hasColor: false,
    hasColorEnd: false
  }
} satisfies Record<EffectKind, EffectDefinition>

export const EFFECT_KINDS = Object.keys(EFFECT_DEFINITIONS) as EffectKind[]

export const EFFECT_LABEL_KEYS = Object.fromEntries(
  EFFECT_KINDS.map(kind => [kind, EFFECT_DEFINITIONS[kind].labelKey])
) as Record<EffectKind, MessageKey>

export function effectHasColor(kind: EffectKind) {
  return EFFECT_DEFINITIONS[kind].hasColor
}

export function effectHasColorEnd(kind: EffectKind) {
  return EFFECT_DEFINITIONS[kind].hasColorEnd
}

let effectSeq = 0

function nextEffectId() {
  effectSeq += 1
  return `effect-${Date.now().toString(36)}-${effectSeq.toString(36)}-${Math.random().toString(36).slice(2, 7)}`
}

/** 数字进 CSS 前统一裁掉多余小数，避免 3.0000000000000004px 这类输出 */
function fmt(value: number) {
  return String(Math.round(value * 100) / 100)
}

/** 多色标渐变：按 stopCount 取 2–5 个颜色，位置均匀分布 */
function gradientStopList(p: EffectParams) {
  const count = clampInteger(p.stopCount, 2, 5, 2)
  const fallback = normalizeColor(p.color, '#ffffffff')
  const middle = [p.colorMid, p.colorMid2, p.colorMid3]
  const colors = [p.color, ...middle.slice(0, count - 2), p.colorEnd]
  return colors.map((color, index) => {
    const value = normalizeColor(color, fallback)
    const position = (index / (count - 1)) * 100
    return `${value} ${fmt(position)}%`
  }).join(', ')
}

/** 图案填充：返回 background-image 和可选的 background-size */
function resolvePattern(p: EffectParams): { image: string; size: string } {
  const type = pickEnum(p.patternType, PATTERN_TYPES, 'stripes')
  const size = clampNumber(p.patternSize, 2, 200, 12)
  const angle = clampNumber(p.patternAngle, 0, 360, 45)
  const first = normalizeColor(p.color, '#ffffffff')
  const second = normalizeColor(p.colorEnd, '#00000000')
  const line = Math.max(1, size * 0.18)

  switch (type) {
    case 'dots':
      return {
        image: `radial-gradient(circle at center, ${first} ${fmt(size * 0.22)}px, ${second} ${fmt(size * 0.24)}px)`,
        size: `${fmt(size)}px ${fmt(size)}px`
      }
    case 'checker':
      return {
        image: `conic-gradient(${first} 25%, ${second} 0 50%, ${first} 0 75%, ${second} 0)`,
        size: `${fmt(size)}px ${fmt(size)}px`
      }
    case 'grid':
      return {
        image: [
          `linear-gradient(${second}, ${second})`,
          `repeating-linear-gradient(${fmt(angle)}deg, ${first} 0 ${fmt(line)}px, transparent ${fmt(line)}px ${fmt(size)}px)`,
          `repeating-linear-gradient(${fmt(angle + 90)}deg, ${first} 0 ${fmt(line)}px, transparent ${fmt(line)}px ${fmt(size)}px)`
        ].join(', '),
        size: ''
      }
    case 'stripes':
    default:
      return {
        image: `repeating-linear-gradient(${fmt(angle)}deg, ${first} 0 ${fmt(size / 2)}px, ${second} ${fmt(size / 2)}px ${fmt(size)}px)`,
        size: ''
      }
  }
}

export function createEffect(
  kind: EffectKind,
  overrides: Partial<EffectParams> = {}
): TextEffect {
  return {
    id: nextEffectId(),
    kind,
    enabled: true,
    params: { ...DEFAULT_PARAMS, ...EFFECT_DEFINITIONS[kind].defaults, ...overrides }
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
  labelKey: MessageKey
  hintKey?: MessageKey
  effects: Array<{ kind: EffectKind; params?: Partial<EffectParams> }>
}

// 预设配方：统一描述一组效果参数，供“高级 CSS → 预设”生成可插入的 CSS 片段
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
  },
  {
    key: 'gold-3d',
    labelKey: 'preset.gold3d',
    hintKey: 'preset.gold3d.comment',
    effects: [
      { kind: 'gradient', params: { angle: 160, color: '#fff3b0ff', colorEnd: '#c98a00ff' } },
      { kind: 'extrude', params: { depth: 18, angle: 45, color: '#8a5b00ff', colorEnd: '#4a2f00ff' } }
    ]
  },
  {
    key: 'gradient-outline',
    labelKey: 'preset.gradientOutline',
    hintKey: 'preset.gradientOutline.comment',
    effects: [
      { kind: 'gradient', params: { angle: 135, color: '#ff5f6dff', colorEnd: '#ffc371ff' } },
      { kind: 'stroke', params: { width: 6, color: '#ffffffff', hollow: false } }
    ]
  }
]

export function recipeEffects(key: string): TextEffect[] {
  const recipe = EFFECT_RECIPES.find(item => item.key === key)
  if (!recipe) return []
  return recipe.effects.map(effect => createEffect(effect.kind, effect.params))
}

export type EffectConflictChannel = 'text-stroke' | 'fill' | 'blend'

export interface EffectConflict {
  channel: EffectConflictChannel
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
  backgroundImage: string
  backgroundSize: string
  mixBlendMode: string
  bounds: { x: number; y: number }
  hasGeometryTransform: boolean
  conflicts: EffectConflict[]
}

/**
 * 合并效果列表：
 * - 数组靠前 = 文本阴影绘制在上层（与 CSS text-shadow 的层叠顺序一致）
 * - filter / transform 也按数组顺序拼接
 * - color / -webkit-text-stroke / background-image 是单值通道，后出现的效果生效；重复时记录冲突
 */
export function resolveEffects(effects: TextEffect[]): ResolvedEffects {
  const shadows: string[] = []
  const filters: string[] = []
  const transforms: string[] = []
  const conflicts: EffectConflict[] = []
  let color = ''
  let textStroke = ''
  let backgroundImage = ''
  let backgroundSize = ''
  let mixBlendMode = ''
  const strokeIds: string[] = []
  const fillIds: string[] = []
  const blendIds: string[] = []
  let maxX = 0
  let maxY = 0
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
        }
        break
      }
      case 'perspective': {
        const scale = clampNumber(p.scale, 0.1, 5, 1)
        const hasTransform = p.rotateX || p.rotateY || p.rotateZ || p.skewX
          || Math.abs(scale - 1) > 1e-4 || p.flipX || p.flipY
        if (hasTransform) {
          const parts: string[] = []
          if (p.perspective > 0) parts.push(`perspective(${fmt(p.perspective)}px)`)
          if (p.rotateX) parts.push(`rotateX(${fmt(p.rotateX)}deg)`)
          if (p.rotateY) parts.push(`rotateY(${fmt(p.rotateY)}deg)`)
          if (p.rotateZ) parts.push(`rotateZ(${fmt(p.rotateZ)}deg)`)
          if (p.skewX) parts.push(`skewX(${fmt(p.skewX)}deg)`)
          if (Math.abs(scale - 1) > 1e-4) parts.push(`scale(${fmt(scale)})`)
          if (p.flipX) parts.push('scaleX(-1)')
          if (p.flipY) parts.push('scaleY(-1)')
          transforms.push(parts.join(' '))
          hasGeometryTransform = true
        }
        break
      }
      case 'gradient': {
        fillIds.push(effect.id)
        const type = pickEnum(p.gradientType, GRADIENT_TYPES, 'linear')
        const angle = clampNumber(p.angle, 0, 360, 135)
        const stops = gradientStopList(p)
        if (type === 'radial') {
          backgroundImage = `radial-gradient(circle at center, ${stops})`
        } else if (type === 'conic') {
          backgroundImage = `conic-gradient(from ${fmt(angle)}deg, ${stops})`
        } else {
          backgroundImage = `linear-gradient(${fmt(angle)}deg, ${stops})`
        }
        backgroundSize = ''
        break
      }
      case 'pattern': {
        fillIds.push(effect.id)
        const pattern = resolvePattern(p)
        backgroundImage = pattern.image
        backgroundSize = pattern.size
        break
      }
      case 'extrude': {
        const depth = clampInteger(p.depth, 1, 120, 12)
        const angle = clampNumber(p.angle, 0, 360, 45)
        const rad = angle * Math.PI / 180
        const dx = Math.cos(rad)
        const dy = Math.sin(rad)
        const start = normalizeColor(p.color, '#333333ff')
        const end = normalizeColor(p.colorEnd, start)
        let previous = ''
        for (let i = 1; i <= depth; i++) {
          // 按整数像素去重：深挤出时相邻层经常落在同一个像素上
          const ox = Math.round(dx * i)
          const oy = Math.round(dy * i)
          const key = `${ox},${oy}`
          if (key === previous) continue
          previous = key
          shadows.push(`${ox}px ${oy}px 0 ${mixHexColor(start, end, i / depth)}`)
        }
        maxX = Math.max(maxX, Math.abs(dx) * depth)
        maxY = Math.max(maxY, Math.abs(dy) * depth)
        break
      }
      case 'dropShadow': {
        const x = clampNumber(p.x, -500, 500, 0)
        const y = clampNumber(p.y, -500, 500, 6)
        const blur = clampNumber(p.blur, 0, 500, 12)
        const layers = clampInteger(p.layers, 1, 6, 1)
        for (let i = 0; i < layers; i++) {
          filters.push(`drop-shadow(${fmt(x)}px ${fmt(y)}px ${fmt(blur)}px ${p.color})`)
        }
        // drop-shadow 的累积外扩统一在最后按 filter 链顺序计算
        break
      }
      case 'emboss': {
        const angle = clampNumber(p.angle, 0, 360, 45) * Math.PI / 180
        const distance = clampInteger(p.depth, 1, 120, 2)
        const blur = clampNumber(p.blur, 0, 100, 2)
        const dx = Math.cos(angle) * distance
        const dy = Math.sin(angle) * distance
        const highlight = normalizeColor(p.color, '#ffffffb3')
        const shadow = normalizeColor(p.colorEnd, '#00000080')
        // 高光在受光侧，暗部在背光侧；列表顺序不透明时高光盖住暗部
        shadows.push(`${fmt(-dx)}px ${fmt(-dy)}px ${fmt(blur)}px ${highlight}`)
        shadows.push(`${fmt(dx)}px ${fmt(dy)}px ${fmt(blur)}px ${shadow}`)
        maxX = Math.max(maxX, Math.abs(dx) + blur)
        maxY = Math.max(maxY, Math.abs(dy) + blur)
        break
      }
      case 'multiStroke': {
        const layers = clampInteger(p.layers, 1, 4, 2)
        const width = clampNumber(p.width, 1, 30, 2)
        const inner = normalizeColor(p.color, '#ffffffff')
        const outer = normalizeColor(p.colorEnd, inner)
        const dirs = [
          [-1, -1], [0, -1], [1, -1],
          [-1, 0], [1, 0],
          [-1, 1], [0, 1], [1, 1]
        ]
        // 内层先写、外层后写：内层在上，外层只露出最外圈
        for (let i = 1; i <= layers; i++) {
          const radius = width * i
          const layerColor = mixHexColor(inner, outer, layers > 1 ? (i - 1) / (layers - 1) : 0)
          for (const [dx, dy] of dirs) {
            shadows.push(`${fmt(dx * radius)}px ${fmt(dy * radius)}px 0 ${layerColor}`)
          }
        }
        color = p.hollow ? 'transparent' : ''
        maxX = Math.max(maxX, width * layers)
        maxY = Math.max(maxY, width * layers)
        break
      }
      case 'chromatic': {
        const x = clampNumber(p.x, -100, 100, 3)
        const y = clampNumber(p.y, -100, 100, 0)
        const blur = clampNumber(p.blur, 0, 100, 0)
        const left = normalizeColor(p.color, '#ff0000ff')
        const right = normalizeColor(p.colorEnd, '#00ffffff')
        shadows.push(`${fmt(-x)}px ${fmt(-y)}px ${fmt(blur)}px ${left}`)
        shadows.push(`${fmt(x)}px ${fmt(y)}px ${fmt(blur)}px ${right}`)
        maxX = Math.max(maxX, Math.abs(x) + blur)
        maxY = Math.max(maxY, Math.abs(y) + blur)
        break
      }
      case 'blend': {
        const mode = pickEnum(p.blendMode, BLEND_MODES, 'normal')
        if (mode !== 'normal') {
          blendIds.push(effect.id)
          mixBlendMode = mode
        }
        break
      }
      case 'grade': {
        const brightness = clampNumber(p.brightness, 0, 3, 1)
        const contrast = clampNumber(p.contrast, 0, 3, 1)
        const saturate = clampNumber(p.saturate, 0, 3, 1)
        const hue = clampNumber(p.hue, -180, 180, 0)
        const sepia = clampNumber(p.sepia, 0, 1, 0)
        const grayscale = clampNumber(p.grayscale, 0, 1, 0)
        if (Math.abs(brightness - 1) > 1e-4) filters.push(`brightness(${fmt(brightness)})`)
        if (Math.abs(contrast - 1) > 1e-4) filters.push(`contrast(${fmt(contrast)})`)
        if (Math.abs(saturate - 1) > 1e-4) filters.push(`saturate(${fmt(saturate)})`)
        if (Math.abs(hue) > 1e-4) filters.push(`hue-rotate(${fmt(hue)}deg)`)
        if (sepia > 0) filters.push(`sepia(${fmt(sepia)})`)
        if (grayscale > 0) filters.push(`grayscale(${fmt(grayscale)})`)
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

  // 渐变 / 图案填充共用 background-image 单值通道，后出现的覆盖前面的
  if (fillIds.length > 1) {
    const winnerId = fillIds[fillIds.length - 1]
    for (const effectId of fillIds.slice(0, -1)) {
      conflicts.push({ channel: 'fill', effectId, winnerId })
    }
  }

  // 混合模式同样是单值通道，最后一个非 normal 的模式生效
  if (blendIds.length > 1) {
    const winnerId = blendIds[blendIds.length - 1]
    for (const effectId of blendIds.slice(0, -1)) {
      conflicts.push({ channel: 'blend', effectId, winnerId })
    }
  }

  // 渐变 / 图案填充一旦存在就是最终填充：强制透明，让背景裁切到文字轮廓上
  if (backgroundImage) color = 'transparent'

  // filter 链按数组顺序依次作用：后续 drop-shadow / blur 会在前一步结果上继续外扩
  const filter = filters.join(' ')
  const filterBounds = computeFilterBounds(filter)
  const filterX = Math.max(filterBounds.left, filterBounds.right)
  const filterY = Math.max(filterBounds.top, filterBounds.bottom)

  return {
    textShadow: shadows.join(', '),
    filter,
    transform: transforms.join(' '),
    color,
    textStroke,
    backgroundImage,
    backgroundSize,
    mixBlendMode,
    bounds: { x: maxX + filterX, y: maxY + filterY },
    hasGeometryTransform,
    conflicts
  }
}

/** 把解析结果拼成可直接写入自定义 CSS 的声明 */
export function resolvedEffectsToCss(resolved: ResolvedEffects): string {
  const lines: string[] = []
  if (resolved.textShadow) lines.push(`text-shadow: ${resolved.textShadow};`)
  if (resolved.filter) lines.push(`filter: ${resolved.filter};`)
  if (resolved.textStroke) lines.push(`-webkit-text-stroke: ${resolved.textStroke};`)
  if (resolved.backgroundImage) {
    lines.push(`background-image: ${resolved.backgroundImage};`)
    if (resolved.backgroundSize) lines.push(`background-size: ${resolved.backgroundSize};`)
    lines.push('-webkit-background-clip: text;')
    lines.push('background-clip: text;')
  }
  if (resolved.mixBlendMode) lines.push(`mix-blend-mode: ${resolved.mixBlendMode};`)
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
      rotateZ: clampNumber(params.rotateZ, -180, 180, fallback.rotateZ),
      skewX: clampNumber(params.skewX, -180, 180, fallback.skewX),
      scale: clampNumber(params.scale, 0.1, 5, fallback.scale),
      flipX: typeof params.flipX === 'boolean' ? params.flipX : fallback.flipX,
      flipY: typeof params.flipY === 'boolean' ? params.flipY : fallback.flipY,
      angle: clampNumber(params.angle, 0, 360, fallback.angle),
      colorEnd: normalizeColor(params.colorEnd, fallback.colorEnd),
      gradientType: pickEnum(params.gradientType, GRADIENT_TYPES, fallback.gradientType),
      stopCount: clampInteger(params.stopCount, 2, 5, fallback.stopCount),
      colorMid: normalizeColor(params.colorMid, fallback.colorMid),
      colorMid2: normalizeColor(params.colorMid2, fallback.colorMid2),
      colorMid3: normalizeColor(params.colorMid3, fallback.colorMid3),
      patternType: pickEnum(params.patternType, PATTERN_TYPES, fallback.patternType),
      patternSize: clampNumber(params.patternSize, 2, 200, fallback.patternSize),
      patternAngle: clampNumber(params.patternAngle, 0, 360, fallback.patternAngle),
      depth: clampInteger(params.depth, 1, 120, fallback.depth),
      blendMode: pickEnum(params.blendMode, BLEND_MODES, fallback.blendMode),
      brightness: clampNumber(params.brightness, 0, 3, fallback.brightness),
      contrast: clampNumber(params.contrast, 0, 3, fallback.contrast),
      saturate: clampNumber(params.saturate, 0, 3, fallback.saturate),
      hue: clampNumber(params.hue, -180, 180, fallback.hue),
      sepia: clampNumber(params.sepia, 0, 1, fallback.sepia),
      grayscale: clampNumber(params.grayscale, 0, 1, fallback.grayscale)
    }
    result.push(effect)
  }

  return result
}
