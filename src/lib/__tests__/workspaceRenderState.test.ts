import { describe, expect, it } from 'vitest'
import { createWorkspaceRenderState } from '../render'
import {
  DEFAULT_BG_COLOR,
  DEFAULT_CANVAS,
  DEFAULT_SCALE,
  DEFAULT_TEXT_COLOR
} from '../imageOptions'
import type { StoredWorkspace } from '../workspace'

describe('workspace render state', () => {
  it('builds safe defaults for a missing workspace', () => {
    const state = createWorkspaceRenderState(null)
    expect(state.tags).toEqual([])
    expect(state.options).toMatchObject({
      width: DEFAULT_CANVAS,
      height: DEFAULT_CANVAS,
      scale: DEFAULT_SCALE,
      textColor: DEFAULT_TEXT_COLOR,
      bgColor: DEFAULT_BG_COLOR,
      format: 'image/png'
    })
    expect(state.text).toMatchObject({
      customCss: '',
      effects: [],
      underline: false,
      strikethrough: false
    })
    expect(state.text.letterEffect.enabled).toBe(false)
  })

  it('normalizes raw workspace fields once for UI and RenderSpec input', () => {
    const state = createWorkspaceRenderState({
      version: 3,
      tags: ['A', 1, '', ' B ', null],
      options: {
        width: 99999,
        height: 'bad',
        scale: 99,
        fontSizeMode: 'fixed',
        fontSize: 99999,
        textColor: 'not-a-color',
        bgColor: '#ffffff',
        format: 'image/gif'
      },
      customCss: 42,
      effects: [
        { id: 'keep', kind: 'blur', enabled: true, params: { radius: 9999 } },
        { id: 'drop', kind: 'unknown' }
      ],
      letterEffect: {
        enabled: true,
        motion: 'jitter',
        seed: 99999999,
        palette: ['bad']
      },
      underline: 'yes',
      strikethrough: true
    } as unknown as StoredWorkspace)

    expect(state.tags).toEqual(['A', ' B '])
    expect(state.options).toMatchObject({
      width: 8192,
      height: DEFAULT_CANVAS,
      scale: 2,
      fontSizeMode: 'fixed',
      textColor: DEFAULT_TEXT_COLOR,
      bgColor: '#ffffff',
      format: 'image/png'
    })
    expect(state.text.customCss).toBe('')
    expect(state.text.effects).toHaveLength(1)
    expect(state.text.effects[0]).toMatchObject({
      id: 'keep',
      params: { radius: 200 }
    })
    expect(state.text.letterEffect).toMatchObject({
      enabled: true,
      motion: 'jitter',
      seed: 999999
    })
    expect(state.text.letterEffect.palette.length).toBeGreaterThan(0)
    expect(state.text.underline).toBe(false)
    expect(state.text.strikethrough).toBe(true)
  })

  it('keeps valid workspace values intact', () => {
    const state = createWorkspaceRenderState({
      version: 3,
      tags: ['One', 'Two'],
      options: { width: 320, height: 240, format: 'image/webp', scale: 0.35 },
      customCss: 'color: #123456;',
      effects: [{ id: 'shadow', kind: 'shadow', enabled: true, params: { x: 1, y: 2, blur: 3, color: '#000000ff' } }],
      letterEffect: {
        enabled: true,
        motion: 'wave',
        seed: 7,
        seedScope: 'tag',
        animate: true
      },
      underline: true,
      strikethrough: false
    })

    expect(state.tags).toEqual(['One', 'Two'])
    expect(state.options).toMatchObject({ width: 320, height: 240, scale: 0.35, format: 'image/webp' })
    expect(state.text.customCss).toBe('color: #123456;')
    expect(state.text.effects[0].id).toBe('shadow')
    expect(state.text.letterEffect).toMatchObject({
      enabled: true,
      motion: 'wave',
      seed: 7,
      seedScope: 'tag',
      animate: true
    })
    expect(state.text.underline).toBe(true)
    expect(state.text.strikethrough).toBe(false)
  })
})
