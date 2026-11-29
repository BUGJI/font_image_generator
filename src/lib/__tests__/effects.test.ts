import { describe, expect, it } from 'vitest'
import {
  createEffect,
  recipeCss,
  recipeEffects,
  resolveEffects,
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
    expect(resolved.bounds).toEqual({ x: 4 + 8 + 3, y: 4 + 8 + 3 })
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

    expect(recipeCss('missing')).toBe('')
  })
})
