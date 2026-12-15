import { mkdir, readFile, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { test, expect, workspaceJson, type Session } from './helpers'
import {
  VISUAL_DIFF_RATIO_LIMIT,
  VISUAL_MEAN_DIFF_LIMIT,
  VISUAL_PREVIEW_DIFF_RATIO_LIMIT,
  VISUAL_PREVIEW_MEAN_DIFF_LIMIT,
  compareWithVisualBaseline,
  type VisualFormat
} from './visualBaselines'

interface VisualCase {
  name: string
  tag: string
  format: VisualFormat
  ext: 'png' | 'jpg' | 'webp'
  width: number
  height: number
  workspace: string
  /** 额外比较预览节点截图基线 */
  previewBaseline?: boolean
}

function buildWorkspace(
  tag: string,
  options: Record<string, unknown>,
  extra: Record<string, unknown> = {}
) {
  return JSON.stringify({
    ...JSON.parse(workspaceJson([tag], options)),
    ...extra
  })
}

const CASES: VisualCase[] = [
  {
    name: 'custom-css-effects',
    tag: 'Custom',
    format: 'image/png',
    ext: 'png',
    width: 160,
    height: 120,
    previewBaseline: true,
    workspace: buildWorkspace(
      'Custom',
      {
        width: 160,
        height: 120,
        scale: 0.4,
        fontSizeMode: 'fixed',
        fontSize: 18,
        textColor: '#222222ff',
        bgColor: '#ffffffff'
      },
      {
        customCss: 'font-size: 34px; color: #1565c0ff; letter-spacing: 2px; transform: rotate(-4deg);',
        effects: [
          { id: 'fx-shadow', kind: 'shadow', enabled: true, params: { x: 3, y: 3, blur: 4, color: '#00000080' } },
          { id: 'fx-outline', kind: 'outline', enabled: true, params: { width: 1, color: '#ffffffff' } }
        ]
      }
    )
  },
  {
    name: 'letter-tag-scope',
    tag: 'Seeds',
    format: 'image/png',
    ext: 'png',
    width: 192,
    height: 128,
    workspace: buildWorkspace(
      'Seeds',
      {
        width: 192,
        height: 128,
        scale: 0.38,
        textColor: '#222222ff',
        bgColor: '#ffffffff'
      },
      {
        letterEffect: {
          enabled: true,
          motion: 'jitter',
          amplitude: 8,
          rotate: 6,
          seed: 42,
          seedScope: 'tag',
          animate: false
        }
      }
    )
  },
  {
    name: 'letter-text-scope-wave',
    tag: 'Scope',
    format: 'image/png',
    ext: 'png',
    width: 192,
    height: 128,
    workspace: buildWorkspace(
      'Scope',
      {
        width: 192,
        height: 128,
        scale: 0.38,
        textColor: '#222222ff',
        bgColor: '#ffffffff'
      },
      {
        letterEffect: {
          enabled: true,
          motion: 'wave',
          amplitude: 10,
          wavelength: 6,
          phase: 45,
          seed: 42,
          seedScope: 'text',
          colorMode: 'gradient',
          colorA: '#ff5f6dff',
          colorB: '#00aaffff',
          animate: false
        }
      }
    )
  },
  {
    name: 'jpeg-white-composite',
    tag: 'JPEG',
    format: 'image/jpeg',
    ext: 'jpg',
    width: 160,
    height: 120,
    workspace: buildWorkspace('JPEG', {
      width: 160,
      height: 120,
      scale: 0.45,
      fontSizeMode: 'fixed',
      fontSize: 42,
      textColor: '#ffffffff',
      bgColor: '#00000080',
      format: 'image/jpeg'
    })
  },
  {
    name: 'webp-fixed-offset',
    tag: 'WebP',
    format: 'image/webp',
    ext: 'webp',
    width: 160,
    height: 120,
    workspace: buildWorkspace('WebP', {
      width: 160,
      height: 120,
      scale: 0.4,
      fontSizeMode: 'fixed',
      fontSize: 38,
      letterSpacing: 4,
      lineHeight: 1.4,
      x: 4,
      y: -3,
      textColor: '#1b2a41ff',
      bgColor: '#eef5ffff',
      format: 'image/webp'
    })
  }
]

async function selectFixtureFont(page: import('@playwright/test').Page) {
  await page.getByRole('tab', { name: 'Font' }).first().click()
  await page.locator('.font-trigger').click()
  await page.locator('.font-option', { hasText: 'FontGen Fixture Sans' }).click()
  await expect(page.locator('.font-picker .hint')).toContainText('Loaded: FontGen Fixture Sans (Regular)')
}

async function exportSingle(session: Session, tag: string, ext: string, dirName: string) {
  const outDir = join(session.root, dirName)
  await mkdir(outDir, { recursive: true })
  await session.stubDialogs({ openPaths: [outDir] })
  await session.page.getByRole('button', { name: 'Save to folder' }).click()
  const file = join(outDir, `${tag}.${ext}`)
  await expect.poll(async () => {
    try {
      await stat(file)
      return true
    } catch {
      return false
    }
  }).toBe(true)
  await expect(session.page.locator('.toast.success').last()).toContainText('Saved 1 files')
  return readFile(file)
}

async function capturePreview(page: import('@playwright/test').Page, expectedWidth: number) {
  await page.getByRole('button', { name: '1:1' }).click()
  await expect.poll(async () => {
    const box = await page.locator('.preview-root').boundingBox()
    return box ? Math.round(box.width) : 0
  }).toBe(expectedWidth)
  await page.waitForTimeout(100)
  const box = await page.locator('.preview-root').boundingBox()
  if (!box) throw new Error('preview box unavailable')
  return page.screenshot({
    clip: { x: box.x, y: box.y, width: box.width, height: box.height },
    scale: 'css'
  })
}

for (const visualCase of CASES) {
  test(`视觉基线：${visualCase.name}`, async ({ session }) => {
    await session.prepare({ workspace: visualCase.workspace })
    const { page } = session
    await expect(page.locator('.preview-text')).toHaveText(visualCase.tag)
    await selectFixtureFont(page)

    if (visualCase.previewBaseline) {
      const previewPng = await capturePreview(page, visualCase.width)
      const previewDiff = await compareWithVisualBaseline(
        page,
        `preview-${visualCase.name}`,
        previewPng,
        'image/png'
      )
      expect(previewDiff.sameSize).toBe(true)
      expect(previewDiff.width).toBe(visualCase.width)
      expect(previewDiff.height).toBe(visualCase.height)
      expect(previewDiff.candidateWidth).toBe(visualCase.width)
      expect(previewDiff.candidateHeight).toBe(visualCase.height)
      if (!previewDiff.updated) {
        expect(previewDiff.diffRatio).toBeLessThan(VISUAL_PREVIEW_DIFF_RATIO_LIMIT)
        expect(previewDiff.meanDiff).toBeLessThan(VISUAL_PREVIEW_MEAN_DIFF_LIMIT)
      }
    }

    const exported = await exportSingle(
      session,
      visualCase.tag,
      visualCase.ext,
      `visual-${visualCase.name}`
    )
    const diff = await compareWithVisualBaseline(
      page,
      `export-${visualCase.name}`,
      exported,
      visualCase.format
    )
    expect(diff.sameSize).toBe(true)
    expect(diff.width).toBe(visualCase.width)
    expect(diff.height).toBe(visualCase.height)
    expect(diff.candidateWidth).toBe(visualCase.width)
    expect(diff.candidateHeight).toBe(visualCase.height)
    if (!diff.updated) {
      expect(diff.diffRatio).toBeLessThan(VISUAL_DIFF_RATIO_LIMIT)
      expect(diff.meanDiff).toBeLessThan(VISUAL_MEAN_DIFF_LIMIT)
    }
  })
}
