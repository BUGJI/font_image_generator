import { describe, expect, it } from 'vitest'
import {
  blendOnWhite,
  computeTextExtraBounds,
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
    expect(parsed.textShadows).toEqual([{ offsetX: 3, offsetY: -4, blur: 5 }])
    expect(parseRawCssDeclarations('filter: blur(2px); color: red').filter).toBe('blur(2px)')
  })

  it('parses every text shadow without splitting commas inside functions', () => {
    const parsed = parseCustomCss('text-shadow: 1px 2px 3px rgba(0, 0, 0, 0.5), -4px 0 8px #fff;')
    expect(parsed.textShadows).toEqual([
      { offsetX: 1, offsetY: 2, blur: 3 },
      { offsetX: -4, offsetY: 0, blur: 8 }
    ])
    expect(parseCustomCss('text-shadow: none').textShadows).toBeUndefined()
  })

  it('derives overflow bounds from the final style', () => {
    const bounds = computeTextExtraBounds({
      'text-shadow': '4px 4px 8px #000, 0 0 24px #0ff',
      '-webkit-text-stroke': '6px #fff',
      filter: 'blur(3px)'
    })
    expect(bounds).toEqual({ x: 24 + 3, y: 24 + 3 })
  })

  it('does not add blur when the filter has none', () => {
    expect(computeTextExtraBounds({ 'text-shadow': '-5px 2px 1px #000' }))
      .toEqual({ x: 6, y: 3 })
  })

  it('adds drop-shadow offsets to overflow bounds', () => {
    expect(computeTextExtraBounds({ filter: 'drop-shadow(6px -4px 5px #000)' }))
      .toEqual({ x: 11, y: 9 })
    expect(computeTextExtraBounds({ filter: 'blur(2px) drop-shadow(6px -4px 5px #000)' }))
      .toEqual({ x: 13, y: 11 })
  })
})
