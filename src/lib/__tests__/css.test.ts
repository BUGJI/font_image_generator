import { describe, expect, it } from 'vitest'
import {
  analyzeCustomCss,
  analyzeTextExtraBounds,
  blendOnWhite,
  computeFilterBounds,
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
      .toEqual(['background: url("a;b")', 'color: red', 'font-family: "x;y"'])
  })

  it('handles escaped quotes, comments and nested functions via postcss AST', () => {
    const analysis = analyzeCustomCss(
      'content: "a\\"; b"; /* ; color: blue; */ color: rgb(1, calc(2 + 3), 4); font-family: "A /* not comment */ B"'
    )
    expect(analysis.errors).toEqual([])
    expect(analysis.declarations.content).toBe('"a\\"; b"')
    expect(analysis.declarations.color).toBe('rgb(1, calc(2 + 3), 4)')
    expect(analysis.declarations['font-family']).toBe('"A /* not comment */ B"')
    expect(splitCssDeclarations('color: red /* x */; font-size: 12px'))
      .toEqual(['color: red', 'font-size: 12px'])
  })

  it('reports invalid CSS with line and column', () => {
    const analysis = analyzeCustomCss('color: red;\nfont-size: 12px;\nfilter: blur(2px')
    expect(analysis.errors.length).toBeGreaterThan(0)
    expect(analysis.errors[0].line).toBeGreaterThanOrEqual(3)
    expect(analysis.errors[0].column).toBeGreaterThan(0)
    expect(analysis.errors[0].message.length).toBeGreaterThan(0)
  })

  it('rejects nested rules and at-rules with a positioned diagnostic', () => {
    const analysis = analyzeCustomCss('color: red;\n&:hover { color: blue; }')
    expect(analysis.declarations.color).toBe('red')
    expect(analysis.errors.length).toBeGreaterThan(0)
    expect(analysis.errors[0].line).toBe(2)
  })

  it('warns about unsupported filter functions and keeps a conservative bound', () => {
    const analysis = analyzeCustomCss('filter: url(#glow)')
    expect(analysis.errors).toEqual([])
    expect(analysis.warnings).toHaveLength(1)
    expect(analysis.warnings[0].message).toContain('url')
    expect(computeTextExtraBounds({ filter: 'url(#glow)' }).x).toBeGreaterThan(0)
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
    expect(bounds).toEqual({ x: 24 + 6, y: 24 + 6 })
  })

  it('does not add blur when the filter has none', () => {
    expect(computeTextExtraBounds({ 'text-shadow': '-5px 2px 1px #000' }))
      .toEqual({ x: 6, y: 3 })
  })

  it('adds drop-shadow offsets to overflow bounds', () => {
    expect(computeTextExtraBounds({ filter: 'drop-shadow(6px -4px 5px #000)' }))
      .toEqual({ x: 16, y: 14 })
    expect(computeTextExtraBounds({ filter: 'blur(2px) drop-shadow(6px -4px 5px #000)' }))
      .toEqual({ x: 20, y: 18 })
  })

  it('accumulates consecutive drop-shadows in filter chain order', () => {
    const single = computeFilterBounds('drop-shadow(10px 0 2px #000)')
    expect(single).toMatchObject({ left: 0, right: 14, top: 4, bottom: 4 })
    const double = computeFilterBounds('drop-shadow(10px 0 2px #000) drop-shadow(10px 0 2px #000)')
    expect(double).toMatchObject({ left: 0, right: 28, top: 8, bottom: 8 })
    const opposite = computeFilterBounds('drop-shadow(10px 0 0 #000) drop-shadow(-10px 0 0 #000)')
    expect(opposite).toMatchObject({ left: 10, right: 10, top: 0, bottom: 0 })
    const blurred = computeFilterBounds('blur(3px) drop-shadow(5px 5px 4px #000)')
    expect(blurred).toMatchObject({ left: 9, right: 19, top: 9, bottom: 19 })
    expect(computeTextExtraBounds({
      filter: 'drop-shadow(6px -4px 5px #000) drop-shadow(6px -4px 5px #000)'
    })).toEqual({ x: 32, y: 28 })
  })

  it('does not double count non-expanding filter functions', () => {
    expect(computeTextExtraBounds({ filter: 'brightness(1.2) contrast(1.1) drop-shadow(2px 0 0 #000)' }))
      .toEqual({ x: 2, y: 0 })
    const result = analyzeTextExtraBounds({ filter: 'hue-rotate(30deg) sepia(0.5)' })
    expect(result).toEqual({ x: 0, y: 0, unsupportedFilters: [] })
  })
})
