import { describe, expect, it } from 'vitest'
import {
  createFontReference,
  fontReferenceLabel,
  matchFontReference,
  normalizeFontReference,
  type FontReference
} from '../fontReference'
import type { SystemFontInfo } from '../../../electron/shared/ipc'

const localFonts: SystemFontInfo[] = [
  {
    id: 'C:\\Windows\\Fonts\\NotoSansSC-Regular.ttf#0',
    path: 'C:\\Windows\\Fonts\\NotoSansSC-Regular.ttf',
    faceIndex: 0,
    name: 'Noto Sans SC',
    familyName: 'Noto Sans SC',
    styleName: 'Regular'
  },
  {
    id: '/usr/share/fonts/collection.ttc#1',
    path: '/usr/share/fonts/collection.ttc',
    faceIndex: 1,
    name: 'Fixture Serif',
    familyName: 'Fixture',
    styleName: 'Bold'
  },
  {
    id: '/usr/share/fonts/collection.ttc#0',
    path: '/usr/share/fonts/collection.ttc',
    faceIndex: 0,
    name: 'Fixture Sans',
    familyName: 'Fixture',
    styleName: 'Regular'
  }
]

describe('font references', () => {
  it('creates portable metadata without font bytes', () => {
    const reference = createFontReference(localFonts[0])
    expect(reference).toEqual({
      id: localFonts[0].id,
      familyName: 'Noto Sans SC',
      styleName: 'Regular',
      fullName: 'Noto Sans SC',
      fileName: 'NotoSansSC-Regular.ttf',
      faceIndex: 0
    })
    expect(fontReferenceLabel(reference)).toBe('Noto Sans SC (Regular)')
  })

  it('normalizes unknown references and rejects unusable ones', () => {
    expect(normalizeFontReference({ familyName: '  Noto Sans SC  ' })).toMatchObject({
      familyName: 'Noto Sans SC',
      styleName: '',
      faceIndex: 0
    })
    expect(normalizeFontReference({ fullName: 'Only Full' })).toMatchObject({
      familyName: 'Only Full',
      fullName: 'Only Full'
    })
    expect(normalizeFontReference({ styleName: 'Regular' })).toBeNull()
    expect(normalizeFontReference('nope')).toBeNull()
    expect(normalizeFontReference(null)).toBeNull()
  })

  it('matches by exact id on the same machine', () => {
    const reference = createFontReference(localFonts[1])
    expect(matchFontReference(reference, localFonts)?.id).toBe(localFonts[1].id)
  })

  it('matches by family/style across machines with different paths and picks the right collection face', () => {
    const fromAnotherMachine: FontReference = {
      id: 'D:\\Fonts\\copied-collection.ttc#1',
      familyName: 'Fixture',
      styleName: 'Bold',
      fullName: 'Fixture Serif',
      fileName: 'copied-collection.ttc',
      faceIndex: 0
    }
    expect(matchFontReference(fromAnotherMachine, localFonts)?.id).toBe(localFonts[1].id)

    const regular: FontReference = {
      id: '',
      familyName: 'Fixture',
      styleName: 'Regular',
      fullName: 'Fixture Sans',
      fileName: 'collection.ttc',
      faceIndex: 0
    }
    expect(matchFontReference(regular, localFonts)?.id).toBe(localFonts[2].id)
  })

  it('returns null when the referenced font is missing', () => {
    const missing: FontReference = {
      id: 'C:\\Fonts\\missing.ttf#0',
      familyName: 'Missing Family',
      styleName: 'Regular',
      fullName: 'Missing Family',
      fileName: 'missing.ttf',
      faceIndex: 0
    }
    expect(matchFontReference(missing, localFonts)).toBeNull()
    expect(matchFontReference(null, localFonts)).toBeNull()
  })
})
