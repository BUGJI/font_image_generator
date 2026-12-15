import { describe, expect, it } from 'vitest'
import {
  createEffect,
  recipeCss,
  recipeEffects,
  resolveEffects,
  resolvedEffectsToCss,
  sanitizeEffects
} from '../effects'

describe('effect resolver', () => {
  it('stacks shadows in list order instead of overwriting', () => {
    const first = createEffect('shadow', { x: 1, y: 1, blur: 0, color: '#111111ff' })
    const second = createEffect('shadow', { x: 2, y: 2, blur: 0, color: '#222222ff' })

    expect(resolveEffects([first, second]).textShadow)
      .toBe('1px 1px 0px #111111ff, 2px 2px 0px #222222ff')
    expect(resolveEffects([second, first]).textShadow)
      .toBe('2px 2px 0px #222222ff, 1px 1px 0px #111111ff')
  })

  it('combines different channels and adds blur on top of shadow bounds', () => {
    const resolved = resolveEffects([
      createEffect('shadow', { x: 4, y: 4, blur: 8 }),
      createEffect('blur', { radius: 3 }),
      createEffect('perspective', { perspective: 300, rotateX: 40, rotateY: 0, skewX: 0 })
    ])

    expect(resolved.textShadow).toContain('4px 4px 8px')
    expect(resolved.filter).toBe('blur(3px)')
    expect(resolved.transform).toBe('perspective(300px) rotateX(40deg)')
    expect(resolved.hasGeometryTransform).toBe(true)
    expect(resolved.bounds).toEqual({ x: 4 + 8 + 6, y: 4 + 8 + 6 })
  })

  it('turns hollow stroke into transparent fill plus text stroke', () => {
    const resolved = resolveEffects([
      createEffect('stroke', { width: 6, color: '#ff0000ff', hollow: true })
    ])

    expect(resolved.textStroke).toBe('6px #ff0000ff')
    expect(resolved.color).toBe('transparent')
    expect(resolved.bounds).toEqual({ x: 6, y: 6 })
    expect(resolved.conflicts).toEqual([])
  })

  it('keeps the last stroke and reports the ignored card', () => {
    const first = createEffect('stroke', { width: 6, color: '#ff0000ff', hollow: true })
    const second = createEffect('stroke', { width: 2, color: '#00ff00ff', hollow: false })
    const resolved = resolveEffects([first, second])

    expect(resolved.textStroke).toBe('2px #00ff00ff')
    expect(resolved.color).toBe('')
    expect(resolved.conflicts).toHaveLength(1)
    expect(resolved.conflicts[0]).toEqual({
      channel: 'text-stroke',
      effectId: first.id,
      winnerId: second.id
    })
  })

  it('skips disabled effects', () => {
    const disabled = createEffect('glow', { radius: 20 })
    disabled.enabled = false
    expect(resolveEffects([disabled]).textShadow).toBe('')
  })

  it('expands repeat into multiple shadow layers', () => {
    const resolved = resolveEffects([
      createEffect('shadow', { x: 1, y: 1, blur: 0, color: '#555555ff', repeat: 3 })
    ])
    expect(resolved.textShadow)
      .toBe('1px 1px 0px #555555ff, 2px 2px 0px #555555ff, 3px 3px 0px #555555ff')
    expect(resolved.bounds).toEqual({ x: 3, y: 3 })
  })
})

describe('gradient fill', () => {
  it('builds a background clip and forces a transparent fill', () => {
    const resolved = resolveEffects([
      createEffect('gradient', { angle: 90, color: '#ff0000ff', colorEnd: '#0000ffff' })
    ])

    expect(resolved.backgroundImage)
      .toBe('linear-gradient(90deg, #ff0000ff 0%, #0000ffff 100%)')
    expect(resolved.color).toBe('transparent')

    const css = resolvedEffectsToCss(resolved)
    expect(css).toContain('background-image: linear-gradient(90deg')
    expect(css).toContain('background-clip: text;')
    expect(css).toContain('color: transparent;')
  })

  it('keeps the last gradient and reports the ignored card', () => {
    const first = createEffect('gradient', { color: '#111111ff', colorEnd: '#222222ff' })
    const second = createEffect('gradient', { color: '#333333ff', colorEnd: '#444444ff' })
    const resolved = resolveEffects([first, second])

    expect(resolved.backgroundImage).toContain('#333333ff')
    expect(resolved.conflicts).toEqual([
      { channel: 'fill', effectId: first.id, winnerId: second.id }
    ])
  })

  it('keeps the gradient fill transparent even when a solid stroke follows', () => {
    const resolved = resolveEffects([
      createEffect('stroke', { width: 4, color: '#000000ff', hollow: false }),
      createEffect('gradient')
    ])
    expect(resolved.color).toBe('transparent')
  })
})

describe('gradient and pattern fills', () => {
  it('builds multi-stop radial and conic gradients', () => {
    const radial = resolveEffects([
      createEffect('gradient', {
        gradientType: 'radial',
        stopCount: 3,
        color: '#111111ff',
        colorMid: '#222222ff',
        colorEnd: '#333333ff'
      })
    ])
    expect(radial.backgroundImage)
      .toBe('radial-gradient(circle at center, #111111ff 0%, #222222ff 50%, #333333ff 100%)')

    const conic = resolveEffects([
      createEffect('gradient', {
        gradientType: 'conic',
        stopCount: 5,
        angle: 45,
        color: '#000000ff',
        colorMid: '#111111ff',
        colorMid2: '#222222ff',
        colorMid3: '#333333ff',
        colorEnd: '#444444ff'
      })
    ])
    expect(conic.backgroundImage).toContain('conic-gradient(from 45deg')
    expect(conic.backgroundImage).toContain('#222222ff 50%')
  })

  it('builds stripes and tiled dot patterns', () => {
    const stripes = resolveEffects([
      createEffect('pattern', {
        patternType: 'stripes',
        patternSize: 10,
        patternAngle: 90,
        color: '#ffffffff',
        colorEnd: '#00000000'
      })
    ])
    expect(stripes.backgroundImage).toContain('repeating-linear-gradient(90deg')
    expect(stripes.backgroundSize).toBe('')
    expect(stripes.color).toBe('transparent')

    const dots = resolveEffects([
      createEffect('pattern', { patternType: 'dots', patternSize: 16 })
    ])
    expect(dots.backgroundImage).toContain('radial-gradient(circle at center')
    expect(dots.backgroundSize).toBe('16px 16px')
  })

  it('shares the fill channel with gradients', () => {
    const gradient = createEffect('gradient')
    const pattern = createEffect('pattern')
    const resolved = resolveEffects([gradient, pattern])

    expect(resolved.backgroundImage).toContain('repeating-linear-gradient')
    expect(resolved.conflicts).toEqual([
      { channel: 'fill', effectId: gradient.id, winnerId: pattern.id }
    ])
  })
})

describe('contour shadow, emboss and chromatic split', () => {
  it('emits drop-shadow filters and includes them in bounds', () => {
    const resolved = resolveEffects([
      createEffect('dropShadow', {
        x: 5,
        y: -3,
        blur: 10,
        color: '#000000ff',
        layers: 2
      })
    ])

    expect(resolved.filter)
      .toBe('drop-shadow(5px -3px 10px #000000ff) drop-shadow(5px -3px 10px #000000ff)')
    // 第二个阴影基于前一个阴影的结果继续扩张；blur 按浏览器可见扩散 2x 计算
    expect(resolved.bounds).toEqual({ x: 50, y: 46 })
  })

  it('accumulates consecutive drop-shadow effects and keeps order with blur', () => {
    const first = createEffect('dropShadow', { x: 8, y: 0, blur: 2, color: '#000000ff', layers: 1 })
    const second = createEffect('dropShadow', { x: 8, y: 0, blur: 2, color: '#ff0000ff', layers: 1 })
    const chained = resolveEffects([first, second])
    expect(chained.bounds).toEqual({ x: 24, y: 8 })

    const blurThenShadow = resolveEffects([
      createEffect('blur', { radius: 3 }),
      createEffect('dropShadow', { x: 4, y: 0, blur: 2, layers: 1 })
    ])
    expect(blurThenShadow.bounds).toEqual({ x: 14, y: 10 })
    expect(blurThenShadow.filter).toBe('blur(3px) drop-shadow(4px 0px 2px #00000080)')
  })

  it('offsets highlight and shadow in opposite directions', () => {
    const resolved = resolveEffects([
      createEffect('emboss', {
        angle: 0,
        depth: 3,
        blur: 0,
        color: '#ffffffff',
        colorEnd: '#000000ff'
      })
    ])

    expect(resolved.textShadow).toBe('-3px 0px 0px #ffffffff, 3px 0px 0px #000000ff')
    expect(resolved.bounds).toEqual({ x: 3, y: 0 })
  })

  it('splits two colors in opposite directions', () => {
    const resolved = resolveEffects([
      createEffect('chromatic', {
        x: 2,
        y: 1,
        blur: 0,
        color: '#ff0000ff',
        colorEnd: '#00ffffff'
      })
    ])

    expect(resolved.textShadow).toBe('-2px -1px 0px #ff0000ff, 2px 1px 0px #00ffffff')
    expect(resolved.bounds).toEqual({ x: 2, y: 1 })
  })
})

describe('multi stroke and blend mode', () => {
  it('stacks stroke rings with inner layers first', () => {
    const resolved = resolveEffects([
      createEffect('multiStroke', {
        layers: 2,
        width: 1,
        color: '#ffffffff',
        colorEnd: '#000000ff',
        hollow: true
      })
    ])

    expect(resolved.textShadow.split(', ')).toHaveLength(16)
    expect(resolved.textShadow).toContain('-1px -1px 0 #ffffffff')
    expect(resolved.textShadow).toContain('-2px -2px 0 #000000ff')
    expect(resolved.color).toBe('transparent')
    expect(resolved.bounds).toEqual({ x: 2, y: 2 })
  })

  it('keeps the last blend mode and exports the declaration', () => {
    const first = createEffect('blend', { blendMode: 'screen' })
    const second = createEffect('blend', { blendMode: 'multiply' })
    const resolved = resolveEffects([first, second])

    expect(resolved.mixBlendMode).toBe('multiply')
    expect(resolved.conflicts).toEqual([
      { channel: 'blend', effectId: first.id, winnerId: second.id }
    ])
    expect(resolvedEffectsToCss(resolved)).toContain('mix-blend-mode: multiply;')
  })
})

describe('extended transform', () => {
  it('combines rotation, scale and mirroring', () => {
    const resolved = resolveEffects([
      createEffect('perspective', {
        perspective: 0,
        rotateX: 0,
        rotateY: 0,
        rotateZ: 30,
        skewX: 0,
        scale: 1.2,
        flipX: true,
        flipY: false
      })
    ])

    expect(resolved.transform).toBe('rotateZ(30deg) scale(1.2) scaleX(-1)')
    expect(resolved.hasGeometryTransform).toBe(true)
  })
})

describe('3d extrusion', () => {
  it('stacks one pixel layer per step', () => {
    const resolved = resolveEffects([
      createEffect('extrude', { depth: 3, angle: 0, color: '#111111ff', colorEnd: '#111111ff' })
    ])

    expect(resolved.textShadow)
      .toBe('1px 0px 0 #111111ff, 2px 0px 0 #111111ff, 3px 0px 0 #111111ff')
    expect(resolved.bounds).toEqual({ x: 3, y: 0 })
  })

  it('dedupes offsets that round to the same pixel', () => {
    const resolved = resolveEffects([
      createEffect('extrude', { depth: 2, angle: 45, color: '#111111ff', colorEnd: '#111111ff' })
    ])
    // 45° 的第 1/2 层都落在 (1,1)，只保留一层
    expect(resolved.textShadow).toBe('1px 1px 0 #111111ff')
  })

  it('mixes the near and far colors across the depth', () => {
    const resolved = resolveEffects([
      createEffect('extrude', { depth: 2, angle: 90, color: '#000000ff', colorEnd: '#ffffffff' })
    ])
    expect(resolved.textShadow).toBe('0px 1px 0 #808080ff, 0px 2px 0 #ffffffff')
  })
})

describe('color grade', () => {
  it('emits nothing for neutral values', () => {
    expect(resolveEffects([createEffect('grade')]).filter).toBe('')
  })

  it('emits only adjusted filters in a stable order', () => {
    const resolved = resolveEffects([
      createEffect('grade', {
        brightness: 1.2,
        contrast: 1.1,
        saturate: 1.4,
        hue: 20,
        sepia: 0.3,
        grayscale: 0.5
      })
    ])
    expect(resolved.filter).toBe(
      'brightness(1.2) contrast(1.1) saturate(1.4) hue-rotate(20deg) sepia(0.3) grayscale(0.5)'
    )
  })

  it('composes with blur in list order', () => {
    const resolved = resolveEffects([
      createEffect('blur', { radius: 3 }),
      createEffect('grade', { brightness: 1.5 })
    ])
    expect(resolved.filter).toBe('blur(3px) brightness(1.5)')
  })
})

describe('effect sanitizing', () => {
  it('drops unknown effects, clamps numbers and normalizes colors', () => {
    const cleaned = sanitizeEffects([
      {
        kind: 'shadow',
        enabled: false,
        params: { x: 9999, y: -2, blur: -5, color: 'red', repeat: 99 }
      },
      { kind: 'nope' },
      { kind: 'blur', params: { radius: 12 } }
    ])

    expect(cleaned).toHaveLength(2)
    expect(cleaned[0].enabled).toBe(false)
    expect(cleaned[0].params.x).toBe(500)
    expect(cleaned[0].params.y).toBe(-2)
    expect(cleaned[0].params.blur).toBe(0)
    expect(cleaned[0].params.repeat).toBe(20)
    expect(cleaned[0].params.color).toBe('#00000080')
    expect(cleaned[1].kind).toBe('blur')
    expect(cleaned[1].params.radius).toBe(12)
  })

  it('ignores non-array input and assigns unique ids', () => {
    expect(sanitizeEffects(null)).toEqual([])
    const effects = sanitizeEffects([
      { kind: 'shadow', params: {} },
      { kind: 'shadow', params: {} }
    ])
    expect(effects).toHaveLength(2)
    expect(effects[0].id).not.toBe(effects[1].id)
  })

  it('clamps the new gradient, extrusion and grade params', () => {
    const cleaned = sanitizeEffects([
      { kind: 'gradient', params: { angle: 999, colorEnd: 'nope' } },
      { kind: 'extrude', params: { depth: 999, angle: -20 } },
      { kind: 'grade', params: { brightness: 9, contrast: -1, sepia: -1, grayscale: 2 } }
    ])

    expect(cleaned[0].params.angle).toBe(360)
    expect(cleaned[0].params.colorEnd).toBe('#00aaffff')
    expect(cleaned[1].params.depth).toBe(120)
    expect(cleaned[1].params.angle).toBe(0)
    expect(cleaned[2].params.brightness).toBe(3)
    expect(cleaned[2].params.contrast).toBe(0)
    expect(cleaned[2].params.sepia).toBe(0)
    expect(cleaned[2].params.grayscale).toBe(1)
  })

  it('clamps the new fill, transform and blend params', () => {
    const cleaned = sanitizeEffects([
      { kind: 'gradient', params: { gradientType: 'wat', stopCount: 9, colorMid: 'nope' } },
      { kind: 'pattern', params: { patternType: 'nope', patternSize: 999 } },
      { kind: 'blend', params: { blendMode: 'nope' } },
      { kind: 'perspective', params: { scale: 99, rotateZ: 999, flipX: 'yes' } }
    ])

    expect(cleaned[0].params.gradientType).toBe('linear')
    expect(cleaned[0].params.stopCount).toBe(5)
    expect(cleaned[0].params.colorMid).toBe('#ff5f6dff')
    expect(cleaned[1].params.patternType).toBe('stripes')
    expect(cleaned[1].params.patternSize).toBe(200)
    expect(cleaned[2].params.blendMode).toBe('multiply')
    expect(cleaned[3].params.scale).toBe(5)
    expect(cleaned[3].params.rotateZ).toBe(180)
    expect(cleaned[3].params.flipX).toBe(false)
  })
})

describe('effect recipes', () => {
  it('builds editable effects for old CSS presets', () => {
    const neon = recipeEffects('neon')
    expect(neon.map(effect => effect.kind)).toEqual(['glow', 'glow', 'glow', 'glow'])

    const longShadow = recipeEffects('long-shadow')
    expect(longShadow).toHaveLength(1)
    expect(longShadow[0].params.repeat).toBe(6)

    const stroke = recipeEffects('font-stroke')
    expect(stroke[0].kind).toBe('stroke')
    expect(stroke[0].params.hollow).toBe(true)
  })

  it('returns nothing for unknown recipes', () => {
    expect(recipeEffects('missing')).toEqual([])
  })

  it('renders recipes as CSS snippets for the custom CSS box', () => {
    expect(recipeCss('anaglyph')).toContain('text-shadow:')
    expect(recipeCss('3d')).toContain('transform: perspective(300px)')

    const stroke = recipeCss('font-stroke')
    expect(stroke).toContain('-webkit-text-stroke: 8px #ffffffff;')
    expect(stroke).toContain('color: transparent;')

    expect(recipeCss('gold-3d')).toContain('background-image: linear-gradient(')
    expect(recipeCss('gradient-outline')).toContain('-webkit-text-stroke: 6px #ffffffff;')

    expect(recipeCss('missing')).toBe('')
  })
})
