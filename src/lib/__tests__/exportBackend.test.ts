import { ref } from 'vue'
import { describe, expect, it, vi } from 'vitest'
import {
  createExportBackend,
  createExportCanvasOptions,
  encodeCanvas,
  flattenOnWhite,
  needsWhiteFlatten
} from '../render/exportBackend'
import { createRenderSpec, resolveRenderSpec, type RenderSpecSource } from '../render'
import { normalizeImageOptions, type ImageOptions } from '../imageOptions'
import { useTextStyle } from '@/composables/useTextStyle'

function baseSource(overrides: Partial<RenderSpecSource> = {}): RenderSpecSource {
  return {
    text: 'Hello',
    index: 0,
    options: {
      width: 320,
      height: 240,
      textColor: '#222222ff',
      bgColor: '#00000000',
      scale: 0.4,
      fontSizeMode: 'scale',
      fontSize: 80,
      letterSpacing: 0,
      lineHeight: 1.2,
      x: 0,
      y: 0,
      format: 'image/png'
    },
    font: { family: 'sans-serif', isCustom: false },
    effects: [],
    letterEffect: {},
    customCss: '',
    ...overrides
  }
}

function resolveSource(overrides: Partial<RenderSpecSource> = {}) {
  return resolveRenderSpec(createRenderSpec(baseSource(overrides)))
}

describe('export backend helpers', () => {
  it('derives canvas options from the resolved spec and embeds custom fonts only when provided', () => {
    const plain = resolveSource()
    expect(createExportCanvasOptions(plain, '/* ignored */')).toEqual({
      width: 320,
      height: 240,
      pixelRatio: 1,
      cacheBust: false,
      skipFonts: true
    })

    const custom = resolveSource({ font: { family: 'My Font', isCustom: true } })
    expect(createExportCanvasOptions(custom, '@font-face {}')).toEqual({
      width: 320,
      height: 240,
      pixelRatio: 1,
      cacheBust: false,
      fontEmbedCSS: '@font-face {}'
    })
    const noCss = createExportCanvasOptions(custom)
    expect(noCss).not.toHaveProperty('fontEmbedCSS')
    expect(noCss).not.toHaveProperty('skipFonts')
  })

  it('flattens only JPEG onto an opaque white canvas', () => {
    expect(needsWhiteFlatten('image/jpeg')).toBe(true)
    expect(needsWhiteFlatten('image/png')).toBe(false)
    expect(needsWhiteFlatten('image/webp')).toBe(false)

    const source = { width: 120, height: 60 } as unknown as HTMLCanvasElement
    const ctx = { fillStyle: '', fillRect: vi.fn(), drawImage: vi.fn() }
    const flattened = {
      width: 0,
      height: 0,
      getContext: vi.fn(() => ctx)
    } as unknown as HTMLCanvasElement
    const createCanvas = vi.fn(() => flattened)

    const out = flattenOnWhite(source, createCanvas)
    expect(out).toBe(flattened)
    expect(flattened.width).toBe(120)
    expect(flattened.height).toBe(60)
    expect(ctx.fillStyle).toBe('#ffffff')
    expect(ctx.fillRect).toHaveBeenCalledWith(0, 0, 120, 60)
    expect(ctx.drawImage).toHaveBeenCalledWith(source, 0, 0)

    const noContext = {
      width: 0,
      height: 0,
      getContext: vi.fn(() => null)
    } as unknown as HTMLCanvasElement
    expect(flattenOnWhite(source, () => noContext)).toBe(source)
  })

  it('encodes with the resolved format and reports encode failures', async () => {
    const blob = new Blob(['encoded'], { type: 'image/webp' })
    const types: string[] = []
    const okCanvas = {
      toBlob: (callback: BlobCallback, type?: string) => {
        types.push(String(type))
        callback(blob)
      }
    } as unknown as HTMLCanvasElement

    await expect(encodeCanvas(okCanvas, 'image/webp')).resolves.toBe(blob)
    expect(types).toEqual(['image/webp'])

    const failCanvas = {
      toBlob: (callback: BlobCallback) => callback(null)
    } as unknown as HTMLCanvasElement
    await expect(encodeCanvas(failCanvas, 'image/jpeg')).rejects.toThrow('image encode failed: image/jpeg')
  })
})

describe('export backend', () => {
  it('renders a custom-font JPEG entirely from the resolved spec', async () => {
    const root = {} as HTMLElement
    const source = { width: 320, height: 240 } as unknown as HTMLCanvasElement
    const ctx = { fillStyle: '', fillRect: vi.fn(), drawImage: vi.fn() }
    const flattened = {
      width: 0,
      height: 0,
      getContext: vi.fn(() => ctx)
    } as unknown as HTMLCanvasElement
    const jpeg = new Blob(['jpeg'], { type: 'image/jpeg' })
    const toCanvas = vi.fn(async () => source)
    const resolveFontEmbedCss = vi.fn(async () => '/* embedded font */')
    const createCanvas = vi.fn(() => flattened)
    const encode = vi.fn(async () => jpeg)

    const backend = createExportBackend({
      toCanvas,
      resolveFontEmbedCss,
      createCanvas,
      encodeCanvas: encode
    })
    const resolved = resolveSource({
      options: { ...baseSource().options as Record<string, unknown>, format: 'image/jpeg' },
      font: { family: 'My Font', isCustom: true }
    })
    const blob = await backend.render(root, resolved)

    expect(resolveFontEmbedCss).toHaveBeenCalledWith(root)
    expect(toCanvas).toHaveBeenCalledWith(root, {
      width: 320,
      height: 240,
      pixelRatio: 1,
      cacheBust: false,
      fontEmbedCSS: '/* embedded font */'
    })
    expect(createCanvas).toHaveBeenCalledTimes(1)
    expect(ctx.fillRect).toHaveBeenCalledWith(0, 0, 320, 240)
    expect(encode).toHaveBeenCalledWith(flattened, 'image/jpeg')
    expect(blob).toBe(jpeg)
  })

  it('skips font embedding and flattening for non-custom PNG output', async () => {
    const root = {} as HTMLElement
    const source = { width: 320, height: 240 } as unknown as HTMLCanvasElement
    const png = new Blob(['png'], { type: 'image/png' })
    const toCanvas = vi.fn(async () => source)
    const resolveFontEmbedCss = vi.fn(async () => '/* unused */')
    const createCanvas = vi.fn(() => source)
    const encode = vi.fn(async () => png)
    const backend = createExportBackend({
      toCanvas,
      resolveFontEmbedCss,
      createCanvas,
      encodeCanvas: encode
    })

    const blob = await backend.render(root, resolveSource())
    expect(resolveFontEmbedCss).not.toHaveBeenCalled()
    expect(toCanvas).toHaveBeenCalledWith(root, {
      width: 320,
      height: 240,
      pixelRatio: 1,
      cacheBust: false,
      skipFonts: true
    })
    expect(createCanvas).not.toHaveBeenCalled()
    expect(encode).toHaveBeenCalledWith(source, 'image/png')
    expect(blob).toBe(png)
  })

  it('omits fontEmbedCSS when the font loader returns undefined and propagates capture errors', async () => {
    const root = {} as HTMLElement
    const toCanvas = vi.fn(async () => {
      throw new Error('capture failed')
    })
    const encode = vi.fn()
    const backend = createExportBackend({
      toCanvas,
      resolveFontEmbedCss: async () => undefined,
      encodeCanvas: encode
    })

    await expect(backend.render(root, resolveSource({
      font: { family: 'Missing', isCustom: true }
    }))).rejects.toThrow('capture failed')
    expect(toCanvas).toHaveBeenCalledWith(root, {
      width: 320,
      height: 240,
      pixelRatio: 1,
      cacheBust: false
    })
    expect(encode).not.toHaveBeenCalled()
  })
})

describe('target format override', () => {
  it('resolves a temporary PNG format override without mutating workspace options', () => {
    const options = normalizeImageOptions({
      width: 64,
      height: 64,
      bgColor: '#00000000',
      format: 'image/jpeg'
    }) as ImageOptions
    const style = useTextStyle({
      options,
      loadedFontName: ref('sans-serif'),
      bold: ref(false),
      italic: ref(false)
    })

    const normal = style.resolveText('Hi', 0)
    expect(normal.spec.canvas.format).toBe('image/jpeg')
    expect(normal.rootStyle['background-color']).toBe('rgb(255, 255, 255)')

    const copied = style.resolveText('Hi', 0, undefined, { format: 'image/png' })
    expect(copied.spec.canvas.format).toBe('image/png')
    expect(copied.rootStyle['background-color']).toBe('rgba(0, 0, 0, 0)')
    expect(options.format).toBe('image/jpeg')
  })
})
