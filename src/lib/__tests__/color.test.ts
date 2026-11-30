import { describe, expect, it } from 'vitest'
import { mixHexColor, normalizeColor, normalizeHexInput, parseHexColor } from '../color'

describe('color helpers', () => {
  it('parses six and eight digit hex values', () => {
    expect(parseHexColor('#ff000080')).toEqual({ r: 255, g: 0, b: 0, a: 128 })
    expect(parseHexColor('00aaff')).toEqual({ r: 0, g: 170, b: 255, a: 255 })
    expect(parseHexColor('red')).toBeNull()
  })

  it('normalizes colors to lowercase eight digit hex', () => {
    expect(normalizeColor('#AABBCC', '#000000ff')).toBe('#aabbccff')
    expect(normalizeColor('nope', '#112233ff')).toBe('#112233ff')
  })

  it('mixes colors including alpha', () => {
    expect(mixHexColor('#000000ff', '#ffffffff', 0.5)).toBe('#808080ff')
    expect(mixHexColor('#ff000000', '#ff0000ff', 1)).toBe('#ff0000ff')
  })

  it('expands short hex input from the picker', () => {
    expect(normalizeHexInput('#abc')).toBe('#aabbcc')
    expect(normalizeHexInput('A1B2C3')).toBe('#a1b2c3')
    expect(normalizeHexInput('xyz')).toBeNull()
  })
})
