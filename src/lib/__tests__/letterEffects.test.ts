import { describe, expect, it } from 'vitest'
import {
  createLetterEffect,
  isLetterEffectActive,
  letterEffectExtraBounds,
  resolveLetterLines,
  sanitizeLetterEffect,
  type LetterLine
} from '../letterEffects'

function charsOf(lines: LetterLine[]) {
  return lines.flatMap(line =>
    line.tokens.flatMap(token => (token.kind === 'word' ? token.chars : []))
  )
}

describe('per-letter effects', () => {
  it('produces identical output for the same seed', () => {
    const effect = createLetterEffect({
      enabled: true,
      motion: 'jitter',
      amplitude: 10,
      rotate: 8,
      seed: 42
    })
    const first = resolveLetterLines('ABCDE', effect)
    const second = resolveLetterLines('ABCDE', effect)
    expect(first).toEqual(second)
  })

  it('changes jitter output when the seed changes', () => {
    const base = createLetterEffect({
      enabled: true,
      motion: 'jitter',
      amplitude: 10,
      rotate: 8,
      seed: 42
    })
    const first = resolveLetterLines('ABCDE', base)
    const second = resolveLetterLines('ABCDE', { ...base, seed: 43 })
    expect(charsOf(first).map(char => char.style)).not.toEqual(
      charsOf(second).map(char => char.style)
    )
  })

  it('shares one jitter pattern across tags by default', () => {
    const effect = createLetterEffect({
      enabled: true,
      motion: 'jitter',
      amplitude: 10,
      rotate: 8,
      seed: 42
    })
    const first = charsOf(resolveLetterLines('A', effect, '0:A'))[0]
    const second = charsOf(resolveLetterLines('A', effect, '1:A'))[0]
    expect(first.style).toEqual(second.style)
  })

  it('derives an independent static pattern per split tag when requested', () => {
    const effect = createLetterEffect({
      enabled: true,
      motion: 'jitter',
      amplitude: 10,
      rotate: 8,
      seed: 42,
      seedScope: 'tag'
    })
    const first = charsOf(resolveLetterLines('A', effect, '0:A'))[0].style
    const second = charsOf(resolveLetterLines('A', effect, '1:A'))[0].style
    const repeated = charsOf(resolveLetterLines('A', effect, '0:A'))[0].style

    expect(first).not.toEqual(second)
    expect(repeated).toEqual(first)
    expect(charsOf(resolveLetterLines('A', effect, '0:A'))[0].style)
      .not.toEqual(charsOf(resolveLetterLines('B', effect, '0:B'))[0].style)
  })

  it('waves vertically with the configured wavelength', () => {
    const effect = createLetterEffect({
      enabled: true,
      motion: 'wave',
      amplitude: 10,
      wavelength: 4,
      phase: 0,
      rotate: 0
    })
    const [first, second, third] = charsOf(resolveLetterLines('ABCD', effect))
    expect(first.style.transform).toBeUndefined()
    expect(second.style.transform).toBe('translate(0px, -10px)')
    expect(third.style.transform).toBeUndefined()
  })

  it('advances the wave phase by visible characters, ignoring spaces', () => {
    const effect = createLetterEffect({
      enabled: true,
      motion: 'wave',
      amplitude: 10,
      wavelength: 4,
      phase: 0,
      rotate: 0
    })
    const [first, second] = charsOf(resolveLetterLines('A B', effect))
    expect(first.style.transform).toBeUndefined()
    expect(second.style.transform).toBe('translate(0px, -10px)')
  })

  it('arches upward with the middle character highest', () => {
    const effect = createLetterEffect({
      enabled: true,
      motion: 'arch',
      amplitude: 10,
      rotate: 10
    })
    const [first, middle, last] = charsOf(resolveLetterLines('ABC', effect))
    expect(first.style.transform).toBe('rotate(-10deg)')
    expect(middle.style.transform).toBe('translate(0px, -10px)')
    expect(last.style.transform).toBe('rotate(10deg)')
  })

  it('interpolates per-letter colors across the line', () => {
    const effect = createLetterEffect({
      enabled: true,
      motion: 'none',
      colorMode: 'gradient',
      colorA: '#ff0000ff',
      colorB: '#0000ffff'
    })
    const [first, last] = charsOf(resolveLetterLines('AB', effect))
    expect(first.style.color).toBe('rgba(255, 0, 0, 1)')
    expect(last.style.color).toBe('rgba(0, 0, 255, 1)')
  })

  it('bounces with a matching per-letter scale', () => {
    const effect = createLetterEffect({
      enabled: true,
      motion: 'bounce',
      amplitude: 10,
      wavelength: 2,
      phase: 0,
      rotate: 0,
      scale: 20
    })
    const [first, middle, last] = charsOf(resolveLetterLines('ABC', effect))
    expect(first.style.transform).toBeUndefined()
    expect(middle.style.transform).toBe('translate(0px, -10px) scale(1.2)')
    expect(last.style.transform).toBeUndefined()
  })

  it('spreads gradient colors across the whole text when requested', () => {
    const base = createLetterEffect({
      enabled: true,
      motion: 'none',
      colorMode: 'gradient',
      colorA: '#ff0000ff',
      colorB: '#0000ffff'
    })
    const perLine = charsOf(resolveLetterLines('A\nB', { ...base, colorScope: 'line' }))
    expect(perLine.map(char => char.style.color)).toEqual([
      'rgba(255, 0, 0, 1)',
      'rgba(255, 0, 0, 1)'
    ])

    const whole = charsOf(resolveLetterLines('A\nB', { ...base, colorScope: 'text' }))
    expect(whole.map(char => char.style.color)).toEqual([
      'rgba(255, 0, 0, 1)',
      'rgba(0, 0, 255, 1)'
    ])
  })

  it('keeps emoji grapheme clusters intact', () => {
    const effect = createLetterEffect({ enabled: true, motion: 'wave', amplitude: 4 })
    const family = charsOf(resolveLetterLines('👨‍👩‍👧‍👦', effect))
    expect(family).toHaveLength(1)
    expect(family[0].ch).toBe('👨‍👩‍👧‍👦')

    const skinTone = charsOf(resolveLetterLines('👍🏽', effect))
    expect(skinTone).toHaveLength(1)
  })

  it('keeps spaces as separate tokens and resets shapes per line', () => {
    const effect = createLetterEffect({
      enabled: true,
      motion: 'arch',
      amplitude: 10
    })
    const lines = resolveLetterLines('AB C\nD', effect)
    expect(lines).toHaveLength(2)
    expect(lines[0].tokens.map(token => token.kind)).toEqual(['word', 'space', 'word'])
    expect(charsOf(lines)).toHaveLength(4)
  })

  it('groups Latin words but lets CJK text wrap per character', () => {
    const effect = createLetterEffect({ enabled: true, motion: 'wave', amplitude: 4 })
    const tokens = resolveLetterLines('Hi 你好', effect)[0].tokens
    expect(tokens[0]).toMatchObject({ kind: 'word' })
    const first = tokens[0]
    if (first.kind === 'word') expect(first.chars).toHaveLength(2)
    expect(tokens[2]).toMatchObject({ kind: 'word' })
    const han = tokens[2]
    if (han.kind === 'word') expect(han.chars).toHaveLength(1)
  })

  it('only counts as active when it actually changes something', () => {
    expect(isLetterEffectActive(createLetterEffect({ enabled: false }))).toBe(false)
    expect(isLetterEffectActive(createLetterEffect({
      enabled: true,
      motion: 'wave',
      amplitude: 0,
      rotate: 0,
      colorMode: 'none'
    }))).toBe(false)
    expect(isLetterEffectActive(createLetterEffect({
      enabled: true,
      motion: 'none',
      colorMode: 'palette'
    }))).toBe(true)
  })

  it('sanitizes stored values and falls back on bad data', () => {
    const effect = sanitizeLetterEffect({
      enabled: true,
      motion: 'nope',
      amplitude: 9999,
      wavelength: 0,
      phase: 720,
      rotate: -5,
      seed: 1.6,
      seedScope: 'nope',
      scale: 999,
      colorMode: 'rainbow',
      colorScope: 'nope',
      animate: 'yes',
      colorA: 'red',
      palette: ['#112233', 'bad']
    })
    expect(effect.motion).toBe('wave')
    expect(effect.amplitude).toBe(120)
    expect(effect.wavelength).toBe(1)
    expect(effect.phase).toBe(360)
    expect(effect.rotate).toBe(0)
    expect(effect.seed).toBe(2)
    expect(effect.seedScope).toBe('text')
    expect(effect.scale).toBe(60)
    expect(effect.colorScope).toBe('line')
    expect(effect.animate).toBe(false)
    expect(effect.colorA).toBe('#ff5f6dff')
    expect(effect.palette).toEqual(['#112233ff'])
  })

  it('adds per-letter movement to the overflow bounds', () => {
    const quiet = createLetterEffect({ enabled: true, motion: 'wave', amplitude: 0 })
    expect(letterEffectExtraBounds(quiet, 100)).toEqual({ x: 0, y: 0 })

    const arch = createLetterEffect({ enabled: true, motion: 'arch', amplitude: 20 })
    expect(letterEffectExtraBounds(arch, 100)).toEqual({ x: 0, y: 20 })

    const bounce = createLetterEffect({ enabled: true, motion: 'bounce', amplitude: 0, scale: 20 })
    expect(letterEffectExtraBounds(bounce, 100)).toEqual({ x: 8, y: 16 })
  })

  it('ignores rotation and scale bounds when only colors are applied', () => {
    const colorOnly = createLetterEffect({
      enabled: true,
      motion: 'none',
      rotate: 30,
      scale: 50,
      colorMode: 'rainbow'
    })
    expect(letterEffectExtraBounds(colorOnly, 100)).toEqual({ x: 0, y: 0 })
  })
})
