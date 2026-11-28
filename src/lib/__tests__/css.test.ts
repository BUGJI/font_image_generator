import { describe, expect, it } from 'vitest'
import {
  blendOnWhite,
  fontFamilyExpr,
  hexToRgba,
  parseCustomCss,
  parseRawCssDeclarations,
  splitCssDeclarations
} from '../css'

describe('css helpers', () => {
  it('converts hex colors with alpha', () => {
    expect(hexToRgba('#ff000080')).toMatch(/^rgba\(255, 0, 0, 0\.50/)
    expect(hexToRgba('#000000')).toBe('rgba(0, 0, 0, 1)')
  })

  it('blends colors on white', () => {
    expect(blendOnWhite('#00000080')).toBe('rgb(127, 127, 127)')
  })

  it('quotes custom font families but not the fallback family', () => {
    expect(fontFamilyExpr('sans-serif')).toBe('sans-serif')
    expect(fontFamilyExpr('My Font')).toBe('"My Font"')
  })

  it('splits declarations while ignoring semicolons inside functions and quotes', () => {
    expect(splitCssDeclarations('background: url("a;b"); color: red; font-family: "x;y"'))
      .toEqual(['background: url("a;b")', ' color: red', ' font-family: "x;y"'])
  })

  it('parses supported style declarations', () => {
    const parsed = parseCustomCss('font-size: 48px; -webkit-text-stroke: 2px #fff; text-shadow: 3px -4px 5px #000;')
    expect(parsed.fontSize).toBe(48)
    expect(parsed.stroke).toEqual({ width: 2, color: '#fff' })
    expect(parsed.textShadow).toEqual({ offsetX: 3, offsetY: -4, blur: 5 })
    expect(parseRawCssDeclarations('filter: blur(2px); color: red').filter).toBe('blur(2px)')
  })
})
