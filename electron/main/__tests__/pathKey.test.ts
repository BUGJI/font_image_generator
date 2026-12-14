import { describe, expect, it } from 'vitest'
import { pathKeyFor, uniqueFontFiles } from '../pathKey'

describe('pathKeyFor', () => {
  it('treats Windows paths as case-insensitive', () => {
    expect(pathKeyFor('win32', 'C:\\Windows\\Fonts\\Arial.TTF'))
      .toBe(pathKeyFor('win32', 'c:/windows/fonts/arial.ttf'))
  })

  it('keeps Linux paths case-sensitive', () => {
    expect(pathKeyFor('linux', '/usr/share/fonts/Foo.ttf'))
      .not.toBe(pathKeyFor('linux', '/usr/share/fonts/foo.ttf'))
  })

  it('keeps macOS paths case-sensitive so case-sensitive volumes stay correct', () => {
    expect(pathKeyFor('darwin', '/Library/Fonts/Foo.ttf'))
      .not.toBe(pathKeyFor('darwin', '/Library/Fonts/foo.ttf'))
  })

  it('normalizes redundant segments', () => {
    expect(pathKeyFor('linux', '/usr/share/fonts/../fonts/Foo.ttf')).toBe('/usr/share/fonts/Foo.ttf')
    expect(pathKeyFor('win32', 'C:/Windows/Fonts/../Fonts/Foo.ttf')).toBe('c:\\windows\\fonts\\foo.ttf')
  })
})

describe('uniqueFontFiles', () => {
  it('merges paths that only differ in case on Windows', () => {
    expect(uniqueFontFiles(['C:\\Fonts\\A.ttf', 'c:\\fonts\\a.ttf'], 'win32')).toEqual(['C:\\Fonts\\A.ttf'])
  })

  it('keeps paths that only differ in case on Linux', () => {
    expect(uniqueFontFiles(['/usr/share/fonts/A.ttf', '/usr/share/fonts/a.ttf'], 'linux')).toHaveLength(2)
  })

  it('keeps the first occurrence order', () => {
    expect(uniqueFontFiles(['/b.ttf', '/a.ttf', '/b.ttf'], 'linux')).toEqual(['/b.ttf', '/a.ttf'])
  })
})
