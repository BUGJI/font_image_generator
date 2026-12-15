import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { FontReference } from '@/lib/fontReference'

vi.mock('@/composables/useSettings', async () => {
  const { ref } = await import('vue')
  return { useSettings: () => ({ preferAppLangForFontNames: ref(true) }) }
})

vi.mock('@/i18n', async () => {
  const { ref } = await import('vue')
  return { useI18n: () => ({ t: (key: string) => key, locale: ref('en') }) }
})

import { useFontLibrary } from '../useFontLibrary'

const missingFont: FontReference = {
  id: 'C:\\Fonts\\missing.ttf#0',
  familyName: 'Missing Family',
  styleName: 'Regular',
  fullName: 'Missing Family',
  fileName: 'missing.ttf',
  faceIndex: 0
}

describe('useFontLibrary missing font handling', () => {
  beforeEach(() => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('reports a missing referenced font when the font scan succeeds with an empty list', async () => {
    vi.stubGlobal('window', {
      electronAPI: { listSystemFonts: vi.fn().mockResolvedValue([]) }
    })
    const fonts = useFontLibrary({ initialFont: missingFont })

    await fonts.loadFonts()

    expect(fonts.fonts.value).toEqual([])
    expect(fonts.missingFontRef.value).toEqual(missingFont)
    expect(fonts.fontReference.value).toEqual(missingFont)
  })

  it('does not show a missing warning when the font scan itself fails', async () => {
    vi.stubGlobal('window', {
      electronAPI: { listSystemFonts: vi.fn().mockRejectedValue(new Error('scan failed')) }
    })
    const fonts = useFontLibrary({ initialFont: missingFont })

    await fonts.loadFonts()

    expect(fonts.missingFontRef.value).toBeNull()
    expect(fonts.fontStatus.value).toBe('status.fontListFailed')
  })
})
