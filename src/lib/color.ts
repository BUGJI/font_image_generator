// 颜色解析与转换集中在这里：CSS 输出、效果器校验和取色器共用。
// 约定：支持 #rrggbb 与 #rrggbbaa 两种写法，内部统一用小写八位十六进制。

const HEX_COLOR = /^#?([0-9a-f]{6})([0-9a-f]{2})?$/i
const HEX_INPUT = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i

export interface RgbaColor {
  r: number
  g: number
  b: number
  a: number
}

export function parseHexColor(value: unknown): RgbaColor | null {
  if (typeof value !== 'string') return null
  const match = HEX_COLOR.exec(value.trim())
  if (!match) return null
  return {
    r: parseInt(match[1].slice(0, 2), 16),
    g: parseInt(match[1].slice(2, 4), 16),
    b: parseInt(match[1].slice(4, 6), 16),
    a: match[2] ? parseInt(match[2], 16) : 255
  }
}

function channelToHex(value: number) {
  return Math.round(Math.min(255, Math.max(0, value))).toString(16).padStart(2, '0')
}

/** 规范成 #rrggbbaa；无法识别时返回 fallback */
export function normalizeColor(value: unknown, fallback: string) {
  const color = parseHexColor(value)
  if (!color) return fallback
  return `#${channelToHex(color.r)}${channelToHex(color.g)}${channelToHex(color.b)}${channelToHex(color.a)}`
}

/** 在两个带 alpha 的十六进制颜色之间插值，用于立体挤出的层间渐隐 */
export function mixHexColor(from: string, to: string, t: number) {
  const a = parseHexColor(from)
  const b = parseHexColor(to)
  if (!a || !b) return from
  const k = Math.min(1, Math.max(0, t))
  return `#${channelToHex(a.r + (b.r - a.r) * k)}${channelToHex(a.g + (b.g - a.g) * k)}${channelToHex(a.b + (b.b - a.b) * k)}${channelToHex(a.a + (b.a - a.a) * k)}`
}

export function hexToRgba(hex: string) {
  const color = parseHexColor(hex)
  if (!color) return 'rgba(0, 0, 0, 1)'
  return `rgba(${color.r}, ${color.g}, ${color.b}, ${color.a / 255})`
}

/** 把带透明度的颜色合成到白底，用于 JPEG 预览与导出保持一致 */
export function blendOnWhite(hex: string) {
  const color = parseHexColor(hex)
  if (!color) return 'rgb(0, 0, 0)'
  const a = color.a / 255
  const blend = (channel: number) => Math.round(channel * a + 255 * (1 - a))
  return `rgb(${blend(color.r)}, ${blend(color.g)}, ${blend(color.b)})`
}

/**
 * 展开取色器里的 3 位写法并补上 #。
 * 无法识别时返回 null，由调用方决定回退值。
 */
export function normalizeHexInput(value: string): string | null {
  const match = HEX_INPUT.exec(value.trim())
  if (!match) return null
  const digits = match[1].length === 3
    ? match[1].split('').map(char => char + char).join('')
    : match[1]
  return `#${digits.toLowerCase()}`
}
