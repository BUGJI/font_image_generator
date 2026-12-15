// Export Backend：把 Resolver 产出的 ResolvedRenderSpec 真正绘制成 PNG / JPEG / WEBP。
// 画布尺寸、输出格式与自定义字体判断全部来自 Spec，避免导出层再读取 UI 状态拼参数。

import { toCanvas } from 'html-to-image'
import type { ResolvedRenderSpec } from './resolver'
import type { RenderFormat } from './spec'

export interface ExportCanvasOptions {
  width: number
  height: number
  pixelRatio: 1
  cacheBust: false
  fontEmbedCSS?: string
  skipFonts?: boolean
}

export interface ExportBackendDeps {
  toCanvas?: (node: HTMLElement, options: ExportCanvasOptions) => Promise<HTMLCanvasElement>
  resolveFontEmbedCss?: (root: HTMLElement) => Promise<string | undefined>
  createCanvas?: () => HTMLCanvasElement
  encodeCanvas?: (canvas: HTMLCanvasElement, format: RenderFormat) => Promise<Blob>
}

export interface ExportBackend {
  render(root: HTMLElement, resolved: ResolvedRenderSpec): Promise<Blob>
}

/** 从 ResolvedRenderSpec 生成 html-to-image 选项；字体嵌入只对自定义字体生效 */
export function createExportCanvasOptions(
  resolved: ResolvedRenderSpec,
  fontEmbedCss?: string
): ExportCanvasOptions {
  const options: ExportCanvasOptions = {
    width: resolved.spec.canvas.width,
    height: resolved.spec.canvas.height,
    pixelRatio: 1,
    cacheBust: false
  }
  if (resolved.spec.font.isCustom) {
    if (fontEmbedCss !== undefined) options.fontEmbedCSS = fontEmbedCss
  } else {
    options.skipFonts = true
  }
  return options
}

export function needsWhiteFlatten(format: RenderFormat) {
  return format === 'image/jpeg'
}

/** JPEG 不支持透明通道，透明背景会被编码成黑色，这里先合成到白底 */
export function flattenOnWhite(
  source: HTMLCanvasElement,
  createCanvas: () => HTMLCanvasElement = () => document.createElement('canvas')
) {
  const out = createCanvas()
  out.width = source.width
  out.height = source.height
  const ctx = out.getContext('2d')
  if (!ctx) return source
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, out.width, out.height)
  ctx.drawImage(source, 0, 0)
  return out
}

export function encodeCanvas(canvas: HTMLCanvasElement, format: RenderFormat) {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(blob => {
      if (blob) resolve(blob)
      else reject(new Error(`image encode failed: ${format}`))
    }, format)
  })
}

export function createExportBackend(deps: ExportBackendDeps = {}): ExportBackend {
  const renderToCanvas = deps.toCanvas ?? ((node, options) => toCanvas(node, options))
  const resolveFontEmbedCss = deps.resolveFontEmbedCss
  const createCanvas = deps.createCanvas ?? (() => document.createElement('canvas'))
  const encode = deps.encodeCanvas ?? encodeCanvas

  return {
    async render(root, resolved) {
      const format = resolved.spec.canvas.format
      let fontEmbedCss: string | undefined
      if (resolved.spec.font.isCustom && resolveFontEmbedCss) {
        fontEmbedCss = await resolveFontEmbedCss(root)
      }
      const options = createExportCanvasOptions(resolved, fontEmbedCss)
      const canvas = await renderToCanvas(root, options)
      const output = needsWhiteFlatten(format) ? flattenOnWhite(canvas, createCanvas) : canvas
      return encode(output, format)
    }
  }
}
