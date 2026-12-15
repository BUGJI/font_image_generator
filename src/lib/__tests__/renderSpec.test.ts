import { describe, expect, it } from 'vitest'
import {
  createRenderSeedKey,
  createRenderSpec,
  resolveRenderLetters,
  resolveRenderSpec,
  computeAlignmentOffsets,
  computeAutoFitWidth,
  computeFitFontSize,
  computeTextHalfSize,
  isTextOverflowing,
  type RenderSpecSource
} from '../render'
import { resolveLetterSeed } from '../letterEffects'
import { createEffect, resolveEffects, resolvedEffectsToCss } from '../effects'

function baseSource(overrides: Partial<RenderSpecSource> = {}): RenderSpecSource {
  return {
    text: 'Hello',
    index: 0,
    options: {
      width: 512,
      height: 512,
      textColor: '#222222ff',
      bgColor: '#00000000',
      scale: 0.5,
      fontSizeMode: 'scale',
      fontSize: 100,
      letterSpacing: 2,
      lineHeight: 1.5,
      x: 10,
      y: -20,
      format: 'image/png'
    },
    font: {
      family: 'Test Font',
      isCustom: true,
      bold: true,
      italic: true
    },
    effects: [],
    letterEffect: {},
    customCss: '',
    underline: false,
    strikethrough: false,
    ...overrides
  }
}

describe('render spec normalization', () => {
  it('normalizes invalid options and derives the shared seed key', () => {
    const spec = createRenderSpec(baseSource({
      index: 2,
      options: {
        width: 99999,
        height: 3,
        textColor: 'not-a-color',
        bgColor: '#ffffff',
        scale: 9,
        fontSizeMode: 'fixed',
        fontSize: 100.4,
        letterSpacing: 999,
        lineHeight: -4,
        x: 99999,
        y: 'bad',
        format: 'image/gif'
      },
      font: { family: '' }
    }))

    expect(spec.version).toBe(1)
    expect(spec.item.seedKey).toBe('2:Hello')
    expect(spec.item.seedKey).toBe(createRenderSeedKey(2, 'Hello'))
    expect(spec.canvas).toMatchObject({ width: 8192, height: 16, format: 'image/png' })
    expect(spec.text).toMatchObject({
      color: '#222222ff',
      background: '#ffffffff',
      letterSpacing: 100,
      lineHeight: 0.2,
      x: 4096,
      y: 0
    })
    expect(spec.font).toMatchObject({
      family: 'sans-serif',
      isCustom: false,
      sizeMode: 'fixed',
      fontSize: 100,
      scale: 2
    })
  })

  it('sanitizes effects and letter effects through the same whitelist', () => {
    const spec = createRenderSpec(baseSource({
      effects: [
        { id: 'keep', kind: 'blur', enabled: true, params: { radius: 9999 } },
        { id: 'drop', kind: 'unknown' }
      ],
      letterEffect: { enabled: true, motion: 'jitter', seed: 99999999, palette: ['bad'] }
    }))

    expect(spec.effects).toHaveLength(1)
    expect(spec.effects[0].id).toBe('keep')
    expect(spec.effects[0].params.radius).toBe(200)
    expect(spec.letterEffect.seed).toBe(999999)
    expect(spec.letterEffect.palette.length).toBeGreaterThan(0)
  })
})

describe('render resolver', () => {
  it('resolves font, custom CSS overrides, transforms and conflicts once', () => {
    const customCss = [
      'color: #123456;',
      'font-size: 40px;',
      'transform: rotate(5deg);',
      'text-shadow: 1px 2px 3px #000;',
      'filter: blur(2px);'
    ].join('\n')
    const effects = [
      createEffect('shadow', { x: 4, y: 4, blur: 8, color: '#000000ff' }),
      createEffect('blur', { radius: 3 }),
      createEffect('perspective', { rotateX: 30, skewX: 0 })
    ]
    const resolved = resolveRenderSpec(createRenderSpec(baseSource({
      customCss,
      effects,
      underline: true
    })))

    expect(resolved.fontSize).toBe(40)
    expect(resolved.customFontSize).toBe(40)
    expect(resolved.fontSizeFromCss).toBe(true)
    expect(resolved.fontString).toBe('italic bold 40px "Test Font"')
    expect(resolved.rootStyle).toMatchObject({
      width: '512px',
      height: '512px',
      'background-color': 'rgba(0, 0, 0, 0)'
    })
    expect(resolved.textStyle).toMatchObject({
      'font-size': '40px',
      'font-family': '"Test Font"',
      'font-weight': 'bold',
      'font-style': 'italic',
      'letter-spacing': '2px',
      'margin-right': '-2px',
      color: '#123456',
      transform: 'translate(10px, -20px) rotate(5deg)'
    })
    expect(resolved.textStyle['text-shadow']).toBe('1px 2px 3px #000')
    expect(resolved.textStyle.filter).toBe('blur(2px)')
    expect(resolved.resolvedEffects.transform).toContain('rotateX(30deg)')
    expect(resolved.hasGeometryTransform).toBe(true)
    expect(resolved.customCss.errors).toEqual([])
    expect(resolved.customCssConflicts).toEqual(
      expect.arrayContaining(['font-size', 'color', 'text-shadow', 'filter', 'transform'])
    )
    expect(resolved.generatedCss).toBe(resolvedEffectsToCss(resolveEffects(effects)))
    expect(resolved.layout).toMatchObject({
      canvasWidth: 512,
      canvasHeight: 512,
      centerX: 266,
      centerY: 236,
      fontSize: 40,
      letterSpacing: 2,
      lineHeightPx: 60
    })
    expect(resolved.layout.extra.x).toBeGreaterThan(0)
    expect(resolved.layout.extra.y).toBeGreaterThan(0)
  })

  it('blends JPEG background on white exactly like the export backend', () => {
    const resolved = resolveRenderSpec(createRenderSpec(baseSource({
      options: {
        width: 256,
        height: 256,
        textColor: '#222222ff',
        bgColor: '#00000080',
        scale: 0.4,
        fontSizeMode: 'scale',
        fontSize: 80,
        letterSpacing: 0,
        lineHeight: 1.2,
        x: 0,
        y: 0,
        format: 'image/jpeg'
      }
    })))

    expect(resolved.rootStyle['background-color']).toBe('rgb(127, 127, 127)')
  })

  it('gives preview and export the same parse result for the same spec', () => {
    const source = baseSource({
      text: 'Random',
      index: 3,
      effects: [{ id: 'glow', kind: 'glow', enabled: true, params: { radius: 18, layers: 2, color: '#00aaffff' } }],
      letterEffect: {
        enabled: true,
        motion: 'jitter',
        amplitude: 10,
        rotate: 8,
        seed: 42,
        seedScope: 'tag'
      }
    })
    const previewSpec = createRenderSpec({ ...source, seedKey: createRenderSeedKey(3, 'Random') })
    const exportSpec = createRenderSpec(source)
    const preview = resolveRenderSpec(previewSpec)
    const exported = resolveRenderSpec(exportSpec)

    expect(previewSpec).toEqual(exportSpec)
    expect(preview.rootStyle).toEqual(exported.rootStyle)
    expect(preview.textStyle).toEqual(exported.textStyle)
    expect(preview.layout).toEqual(exported.layout)
    expect(preview.letter).toEqual(exported.letter)
    expect(preview.letter.seed).toBe(resolveLetterSeed(exportSpec.letterEffect, 'Random', '3:Random'))
  })

  it('reproduces seeded random effects and separates tag-scoped seeds', () => {
    const source = baseSource({
      text: 'ABCDE',
      index: 1,
      letterEffect: {
        enabled: true,
        motion: 'jitter',
        amplitude: 12,
        rotate: 8,
        seed: 42,
        seedScope: 'tag'
      }
    })
    const first = resolveRenderSpec(createRenderSpec(source))
    const second = resolveRenderSpec(createRenderSpec(source))
    expect(first.letter).toEqual(second.letter)

    const otherTag = resolveRenderSpec(createRenderSpec({ ...source, index: 2 }))
    expect(otherTag.letter.seed).not.toBe(first.letter.seed)
    expect(otherTag.letter.lines).not.toEqual(first.letter.lines)

    const sameTag = resolveRenderSpec(createRenderSpec({
      ...source,
      seedKey: createRenderSeedKey(1, 'ABCDE')
    }))
    expect(sameTag.letter).toEqual(first.letter)

    const textScoped = resolveRenderSpec(createRenderSpec({
      ...source,
      letterEffect: {
        enabled: true,
        motion: 'jitter',
        amplitude: 12,
        rotate: 8,
        seed: 42,
        seedScope: 'text'
      }
    }))
    const textScopedOther = resolveRenderSpec(createRenderSpec({
      ...source,
      index: 2,
      letterEffect: {
        enabled: true,
        motion: 'jitter',
        amplitude: 12,
        rotate: 8,
        seed: 42,
        seedScope: 'text'
      }
    }))
    expect(textScoped.letter.lines).toEqual(textScopedOther.letter.lines)
  })

  it('only re-resolves letter phase for preview animation, keeping the export seed static', () => {
    const spec = createRenderSpec(baseSource({
      text: 'ABC',
      letterEffect: {
        enabled: true,
        motion: 'wave',
        amplitude: 10,
        seed: 7,
        animate: true
      }
    }))
    const base = resolveRenderSpec(spec)
    const animated = resolveRenderLetters(spec, { letterPhaseOffset: 90 })
    const exportAgain = resolveRenderSpec(spec)

    expect(animated.seed).toBe(base.letter.seed)
    expect(animated.lines).not.toEqual(base.letter.lines)
    expect(exportAgain.letter).toEqual(base.letter)
    expect(resolveRenderLetters(spec, { letterPhaseOffset: 0 })).toEqual(base.letter)
  })
})

describe('render geometry helpers', () => {
  const layout = {
    canvasWidth: 100,
    canvasHeight: 100,
    centerX: 50,
    centerY: 50,
    letterSpacing: 2,
    lineHeightRatio: 1.2,
    lineHeightPx: 24,
    fontSize: 20,
    extra: { x: 0, y: 0 },
    unsupportedFilters: []
  }

  it('computes half size and overflow from the resolved layout', () => {
    const small = { width: 40, lines: 1 }
    expect(computeTextHalfSize(layout, small)).toEqual({ halfW: 21, halfH: 12 })
    expect(isTextOverflowing(layout, small)).toBe(false)
    expect(isTextOverflowing(layout, { width: 100, lines: 1 })).toBe(true)
    expect(isTextOverflowing({ ...layout, centerX: 80 }, small)).toBe(true)
  })

  it('computes fit font size, auto width and alignment offsets', () => {
    expect(computeFitFontSize(layout, { width: 100, lines: 1 })).toBe(19)
    expect(computeFitFontSize(layout, { width: 0, lines: 1 })).toBeNull()
    expect(computeAutoFitWidth(layout, 100)).toBe(113)
    expect(computeAlignmentOffsets(layout, { width: 40, lines: 1 })).toEqual({
      horizontal: { left: -29, center: 0, right: 29 },
      vertical: { top: -38, middle: 0, bottom: 38 }
    })
  })
})
