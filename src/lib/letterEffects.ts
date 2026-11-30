// 逐字效果：把文本拆成字素簇，为每个字计算独立的位移、旋转和颜色。
// 纯函数输出同一份数据给预览和导出，随机抖动依赖固定种子，避免每次渲染结果不同。

import { splitGraphemes } from './split'

export type LetterMotion = 'none' | 'wave' | 'arch' | 'jitter' | 'bounce'
export type LetterColorMode = 'none' | 'cycle' | 'gradient' | 'palette' | 'rainbow'
export type LetterColorScope = 'line' | 'text'
export type LetterSeedScope = 'text' | 'tag'

export const LETTER_MOTIONS: LetterMotion[] = ['none', 'wave', 'arch', 'jitter', 'bounce']
export const LETTER_COLOR_MODES: LetterColorMode[] = [
  'none',
  'cycle',
  'gradient',
  'palette',
  'rainbow'
]
export const LETTER_COLOR_SCOPES: LetterColorScope[] = ['line', 'text']
export const LETTER_SEED_SCOPES: LetterSeedScope[] = ['text', 'tag']

export const LETTER_PALETTE = [
  '#ff5f6dff',
  '#ffc371ff',
  '#47cf73ff',
  '#00aaffff',
  '#a855f7ff'
]

/** 调色板最多保存的颜色数，UI 与存档校验共用 */
export const LETTER_PALETTE_MAX = 8

/** 参数范围：UI 与存档校验共用，避免两边漂移 */
export const LETTER_LIMITS = {
  amplitude: { min: 0, max: 120 },
  wavelength: { min: 1, max: 20 },
  phase: { min: 0, max: 360 },
  rotate: { min: 0, max: 90 },
  scale: { min: 0, max: 60 },
  seed: { min: 1, max: 999999 },
  colorStep: { min: 0, max: 180 }
} as const

export interface LetterEffect {
  enabled: boolean
  motion: LetterMotion
  /** 单字最大位移，单位 px */
  amplitude: number
  /** 波浪每多少字完成一个周期 */
  wavelength: number
  /** 波浪 / 彩虹的相位，单位度 */
  phase: number
  /** 单字最大旋转，单位度 */
  rotate: number
  /** 单字最大放大比例，单位百分比：20 表示最大 1.2 倍 */
  scale: number
  /** 随机抖动的种子；同一 seed 下结果完全一致 */
  seed: number
  /** 随机种子作用范围：整段文本共用，还是每个分割词独立 */
  seedScope: LetterSeedScope
  colorMode: LetterColorMode
  /** 颜色按每行独立分布，还是跨整段文本连续分布 */
  colorScope: LetterColorScope
  colorA: string
  colorB: string
  /** 色相循环 / 彩虹模式下每个字之间的色相步进，单位度 */
  colorStep: number
  palette: string[]
  /** 仅预览使用：让相位持续流动；导出始终使用静态相位 */
  animate: boolean
}

export const DEFAULT_LETTER_EFFECT: LetterEffect = {
  enabled: false,
  motion: 'wave',
  amplitude: 12,
  wavelength: 4,
  phase: 0,
  rotate: 0,
  scale: 0,
  seed: 7,
  seedScope: 'text',
  colorMode: 'none',
  colorScope: 'line',
  colorA: '#ff5f6dff',
  colorB: '#00aaffff',
  colorStep: 24,
  palette: [...LETTER_PALETTE],
  animate: false
}

const HEX_COLOR = /^#([0-9a-f]{6})([0-9a-f]{2})?$/i

function clampNumber(value: unknown, min: number, max: number, fallback: number) {
  const n = Number(value)
  if (!Number.isFinite(n)) return fallback
  return Math.min(max, Math.max(min, n))
}

function pickEnum<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value)
    ? value as T
    : fallback
}

export function normalizeLetterColor(value: unknown, fallback: string) {
  if (typeof value !== 'string') return fallback
  const match = HEX_COLOR.exec(value.trim())
  if (!match) return fallback
  return `#${match[1].toLowerCase()}${(match[2] ?? 'ff').toLowerCase()}`
}

export function createLetterEffect(overrides: Partial<LetterEffect> = {}): LetterEffect {
  return sanitizeLetterEffect({ ...DEFAULT_LETTER_EFFECT, ...overrides })
}

/** 读取本地存档时做白名单与范围校验，坏数据不会带崩预览 */
export function sanitizeLetterEffect(value: unknown): LetterEffect {
  const raw = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>
  const palette = Array.isArray(raw.palette)
    ? raw.palette
      .slice(0, LETTER_PALETTE_MAX)
      .map(color => normalizeLetterColor(color, ''))
      .filter(Boolean)
    : []

  const limits = LETTER_LIMITS
  return {
    enabled: raw.enabled === true,
    motion: pickEnum(raw.motion, LETTER_MOTIONS, DEFAULT_LETTER_EFFECT.motion),
    amplitude: clampNumber(raw.amplitude, limits.amplitude.min, limits.amplitude.max, DEFAULT_LETTER_EFFECT.amplitude),
    wavelength: clampNumber(raw.wavelength, limits.wavelength.min, limits.wavelength.max, DEFAULT_LETTER_EFFECT.wavelength),
    phase: clampNumber(raw.phase, limits.phase.min, limits.phase.max, DEFAULT_LETTER_EFFECT.phase),
    rotate: clampNumber(raw.rotate, limits.rotate.min, limits.rotate.max, DEFAULT_LETTER_EFFECT.rotate),
    scale: clampNumber(raw.scale, limits.scale.min, limits.scale.max, DEFAULT_LETTER_EFFECT.scale),
    seed: Math.round(clampNumber(raw.seed, limits.seed.min, limits.seed.max, DEFAULT_LETTER_EFFECT.seed)),
    seedScope: pickEnum(raw.seedScope, LETTER_SEED_SCOPES, DEFAULT_LETTER_EFFECT.seedScope),
    colorMode: pickEnum(raw.colorMode, LETTER_COLOR_MODES, DEFAULT_LETTER_EFFECT.colorMode),
    colorScope: pickEnum(raw.colorScope, LETTER_COLOR_SCOPES, DEFAULT_LETTER_EFFECT.colorScope),
    colorA: normalizeLetterColor(raw.colorA, DEFAULT_LETTER_EFFECT.colorA),
    colorB: normalizeLetterColor(raw.colorB, DEFAULT_LETTER_EFFECT.colorB),
    colorStep: clampNumber(raw.colorStep, limits.colorStep.min, limits.colorStep.max, DEFAULT_LETTER_EFFECT.colorStep),
    palette: palette.length > 0 ? palette : [...LETTER_PALETTE],
    animate: raw.animate === true
  }
}

/** 是否真的会产生视觉变化；没有变化时保持整段文本渲染，保留连字和字偶距 */
export function isLetterEffectActive(effect: LetterEffect) {
  if (!effect.enabled) return false
  const hasMotion = effect.motion !== 'none'
    && (effect.amplitude > 0 || effect.rotate > 0 || effect.scale > 0)
  return hasMotion || effect.colorMode !== 'none'
}

/**
 * 位移 / 旋转会让文字超出纯文本度量，越界判断需要额外加上这部分。
 * 旋转按字号估算字框外扩，宁可多报也不要漏报。
 */
export function letterEffectExtraBounds(effect: LetterEffect, fontSize: number) {
  if (!isLetterEffectActive(effect)) return { x: 0, y: 0 }
  // 无动效时只做逐字上色，transform 完全不会产生，旋转 / 缩放参数不应参与越界判断
  if (effect.motion === 'none') return { x: 0, y: 0 }
  const rotateRad = effect.rotate * Math.PI / 180
  const rotateX = Math.abs(Math.sin(rotateRad)) * fontSize
  const rotateY = Math.abs(Math.sin(rotateRad)) * fontSize * 0.6
  // 逐字放大会从基线向四周外扩，按字形高度和半宽估算包围盒
  const scale = effect.scale / 100
  const scaleX = fontSize * scale * 0.4
  const scaleY = fontSize * scale * 0.8
  if (effect.motion === 'jitter') {
    return {
      x: effect.amplitude / 2 + rotateX + scaleX,
      y: effect.amplitude / 2 + rotateY + scaleY
    }
  }
  return {
    x: rotateX + scaleX,
    y: effect.amplitude + rotateY + scaleY
  }
}

export interface LetterChar {
  ch: string
  style: Record<string, string>
}

export type LetterToken =
  | { kind: 'word'; chars: LetterChar[] }
  | { kind: 'space'; ch: string }

export interface LetterLine {
  tokens: LetterToken[]
}

const SPACE = /^\s+$/u
// 拉丁 / 希腊 / 西里尔字母和数字按词分组，避免英文单词在中间断行；
// 中日韩等逐字断行的文字保持单字 token，交给浏览器自然换行。
const WORD_CHAR = /^[\p{Script=Latin}\p{Script=Greek}\p{Script=Cyrillic}\p{N}\p{P}]$/u

function fmt(value: number) {
  return String(Math.round(value * 100) / 100)
}

interface Rgba {
  r: number
  g: number
  b: number
  a: number
}

function parseColor(value: string): Rgba {
  const match = HEX_COLOR.exec(value.trim())
  if (!match) return { r: 0, g: 0, b: 0, a: 1 }
  return {
    r: parseInt(match[1].slice(0, 2), 16),
    g: parseInt(match[1].slice(2, 4), 16),
    b: parseInt(match[1].slice(4, 6), 16),
    a: match[2] ? parseInt(match[2], 16) / 255 : 1
  }
}

function rgbaCss(color: Rgba) {
  const round = (value: number) => Math.round(value * 1000) / 1000
  return `rgba(${Math.round(color.r)}, ${Math.round(color.g)}, ${Math.round(color.b)}, ${round(color.a)})`
}

function mixColor(from: Rgba, to: Rgba, t: number) {
  const k = Math.min(1, Math.max(0, t))
  return {
    r: from.r + (to.r - from.r) * k,
    g: from.g + (to.g - from.g) * k,
    b: from.b + (to.b - from.b) * k,
    a: from.a + (to.a - from.a) * k
  }
}

function rgbToHsl(color: Rgba) {
  const r = color.r / 255
  const g = color.g / 255
  const b = color.b / 255
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const l = (max + min) / 2
  let h = 0
  let s = 0

  if (max !== min) {
    const d = max - min
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
    if (max === r) h = (g - b) / d + (g < b ? 6 : 0)
    else if (max === g) h = (b - r) / d + 2
    else h = (r - g) / d + 4
    h /= 6
  }

  return { h: h * 360, s: s * 100, l: l * 100, a: color.a }
}

function hslCss(h: number, s: number, l: number, a: number) {
  const hue = ((h % 360) + 360) % 360
  const round = (value: number) => Math.round(value * 10) / 10
  const alpha = Math.round(a * 1000) / 1000
  return `hsla(${round(hue)}, ${round(s)}%, ${round(l)}%, ${alpha})`
}

/** FNV-1a：把分割词的标识折成 32 位盐值，用于派生每个 tag 独立的种子 */
function hashString(value: string) {
  let hash = 0x811c9dc5
  for (let i = 0; i < value.length; i++) {
    hash ^= value.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193)
  }
  return hash >>> 0
}

function mixSeed(seed: number, salt: number) {
  let x = seed ^ Math.imul(salt, 0x9e3779b1)
  x ^= x >>> 16
  x = Math.imul(x, 0x7feb352d)
  x ^= x >>> 15
  x = Math.imul(x, 0x846ca68b)
  x ^= x >>> 16
  return x >>> 0
}

/** 确定性伪随机：同一 seed + index + salt 永远得到同一个 [0, 1) 值 */
function hash01(seed: number, index: number, salt: number) {
  let x = Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b)
  x ^= Math.imul(index + 1, 0xc2b2ae35)
  x ^= Math.imul(salt + 1, 0x27d4eb2f)
  x ^= x >>> 16
  x = Math.imul(x, 0x7feb352d)
  x ^= x >>> 15
  x = Math.imul(x, 0x846ca68b)
  x ^= x >>> 16
  return (x >>> 0) / 4294967296
}

interface LetterColorContext {
  a: Rgba
  b: Rgba
  hslA: ReturnType<typeof rgbToHsl>
}

/** 解析一次颜色即可供整段文本复用，避免每个字、每一帧都重复解析 */
function prepareColorContext(effect: LetterEffect): LetterColorContext {
  const a = parseColor(effect.colorA)
  return { a, b: parseColor(effect.colorB), hslA: rgbToHsl(a) }
}

function charStyle(
  effect: LetterEffect,
  position: number,
  total: number,
  colorPosition: number,
  colorTotal: number,
  colors: LetterColorContext
): Record<string, string> {
  const style: Record<string, string> = {}
  const amplitude = effect.amplitude
  const rotate = effect.rotate
  const scale = effect.scale / 100
  let x = 0
  let y = 0
  let rotation = 0
  let pulse = 0

  if (effect.motion === 'wave') {
    // 用可见字符位置推进相位，空格不会造成波浪跳相
    const wave = (Math.PI * 2 * position) / Math.max(1, effect.wavelength) + effect.phase * Math.PI / 180
    pulse = (Math.sin(wave) + 1) / 2
    y = -amplitude * Math.sin(wave)
    rotation = rotate * Math.cos(wave)
  } else if (effect.motion === 'arch') {
    // 归一化到 -1 … 1，中间最高、两端落回基线
    const t = total > 1 ? (position / (total - 1)) * 2 - 1 : 0
    pulse = 1 - t * t
    y = -amplitude * pulse
    rotation = rotate * t
  } else if (effect.motion === 'jitter') {
    x = (hash01(effect.seed, position, 11) - 0.5) * amplitude
    y = (hash01(effect.seed, position, 23) - 0.5) * amplitude
    rotation = (hash01(effect.seed, position, 37) - 0.5) * 2 * rotate
    pulse = hash01(effect.seed, position, 51)
  } else if (effect.motion === 'bounce') {
    const wave = (Math.PI * position) / Math.max(1, effect.wavelength) + effect.phase * Math.PI / 180
    pulse = Math.abs(Math.sin(wave))
    y = -amplitude * pulse
  }

  const scaleFactor = 1 + scale * pulse
  const transform: string[] = []
  if (Math.abs(x) > 0.01 || Math.abs(y) > 0.01) {
    transform.push(`translate(${fmt(x)}px, ${fmt(y)}px)`)
  }
  if (Math.abs(rotation) > 0.01) transform.push(`rotate(${fmt(rotation)}deg)`)
  if (Math.abs(scaleFactor - 1) > 0.001) transform.push(`scale(${fmt(scaleFactor)})`)
  if (transform.length > 0) style.transform = transform.join(' ')

  const t = colorTotal > 1 ? colorPosition / (colorTotal - 1) : 0
  switch (effect.colorMode) {
    case 'cycle': {
      const hsl = colors.hslA
      style.color = hslCss(hsl.h + effect.colorStep * colorPosition, hsl.s, hsl.l, hsl.a)
      break
    }
    case 'gradient':
      style.color = rgbaCss(mixColor(colors.a, colors.b, t))
      break
    case 'palette': {
      const color = effect.palette[colorPosition % effect.palette.length]
      style.color = color ?? effect.colorA
      break
    }
    case 'rainbow': {
      // 色相、饱和度由算法生成，起始颜色只贡献透明度
      style.color = hslCss(effect.colorStep * colorPosition + effect.phase, 85, 62, colors.hslA.a)
      break
    }
  }

  return style
}

function countVisible(graphemes: string[]) {
  let total = 0
  for (const ch of graphemes) if (!SPACE.test(ch)) total += 1
  return total
}

function resolveLine(
  graphemes: string[],
  effect: LetterEffect,
  colors: LetterColorContext,
  globalStart: number,
  globalTotal: number
): { line: LetterLine; visibleCount: number } {
  const total = countVisible(graphemes)

  const tokens: LetterToken[] = []
  let word: LetterChar[] = []
  let position = 0

  const flushWord = () => {
    if (word.length === 0) return
    tokens.push({ kind: 'word', chars: word })
    word = []
  }

  graphemes.forEach(ch => {
    if (SPACE.test(ch)) {
      flushWord()
      tokens.push({ kind: 'space', ch })
      return
    }
    const colorPosition = effect.colorScope === 'text' ? globalStart + position : position
    const colorTotal = effect.colorScope === 'text' ? globalTotal : total
    const char: LetterChar = {
      ch,
      style: charStyle(effect, position, total, colorPosition, colorTotal, colors)
    }
    if (WORD_CHAR.test(ch)) {
      word.push(char)
    } else {
      flushWord()
      tokens.push({ kind: 'word', chars: [char] })
    }
    position += 1
  })
  flushWord()

  return { line: { tokens }, visibleCount: total }
}

/**
 * 把整段文本解析成按行、按词的逐字结构；空格保留为独立 token 供换行。
 * tagKey 用于「每个分割词独立」的随机范围：同一个 tagKey 得到稳定结果，
 * 不同分割词（尤其是单字 tag）不会再共用 position 0 的同一组随机值。
 */
export function resolveLetterLines(
  text: string,
  effect: LetterEffect,
  tagKey?: string
): LetterLine[] {
  const scoped = effect.seedScope === 'tag'
    ? { ...effect, seed: mixSeed(effect.seed, hashString(tagKey ?? text)) }
    : effect
  const colors = prepareColorContext(scoped)
  const segments = text.split(/\r?\n/).map(line => splitGraphemes(line, 'und'))
  const globalTotal = segments.reduce((sum, graphemes) => sum + countVisible(graphemes), 0)
  let globalStart = 0
  return segments.map(graphemes => {
    const resolved = resolveLine(graphemes, scoped, colors, globalStart, globalTotal)
    globalStart += resolved.visibleCount
    return resolved.line
  })
}
