import { test, expect, workspaceJson } from './helpers'

async function previewMetrics(page: import('@playwright/test').Page) {
  return page.evaluate(() => {
    const el = document.querySelector('.preview-text') as HTMLElement | null
    if (!el) throw new Error('preview text not found')
    const style = getComputedStyle(el)
    const family = style.fontFamily.split(',')[0]?.trim().replace(/["']/g, '') ?? ''
    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('2d context unavailable')
    ctx.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`
    const faces = Array.from(document.fonts)
      .filter(face => face.family.replace(/["']/g, '') === family)
      .map(face => face.status)
    return {
      text: el.textContent ?? '',
      family,
      width: ctx.measureText(el.textContent ?? '').width,
      faces
    }
  })
}

test('扫描固定字体目录：TTC 每个字体面独立列出、可分别加载并真正影响渲染', async ({ session }) => {
  await session.prepare({
    workspace: workspaceJson(['Hello'])
  })
  const { page } = session

  // 预览里已渲染第一个标签
  await expect(page.locator('.preview-text')).toHaveText('Hello')

  // 窄布局下字体面板在独立标签页里
  await page.getByRole('tab', { name: 'Font' }).first().click()
  // 字体按钮显示扫描到的 3 个字体面（TTC 两个 + TTF 一个）
  await expect(page.locator('.font-trigger .trigger-count')).toHaveText('3')
  await page.locator('.font-trigger').click()
  const options = page.locator('.font-option')
  await expect(options).toHaveCount(3)
  await expect(page.locator('.font-option', { hasText: 'FontGen Fixture Sans' })).toBeVisible()
  await expect(page.locator('.font-option', { hasText: 'FontGen Fixture Serif' })).toBeVisible()
  await expect(page.locator('.font-option', { hasText: 'FontGen Fixture Solo' })).toBeVisible()

  // 选择 TTC 第 1 个面（Regular）
  await page.locator('.font-option', { hasText: 'FontGen Fixture Sans' }).click()
  await expect(page.locator('.font-picker .hint')).toContainText('Loaded: FontGen Fixture Sans (Regular)')
  const sans = await previewMetrics(page)
  expect(sans.family).toContain('fontgen_')
  expect(sans.faces).toContain('loaded')

  // 选择 TTC 第 2 个面（Bold，advance=820 vs 600），宽度应明显变化
  await page.locator('.font-trigger').click()
  await page.locator('.font-option', { hasText: 'FontGen Fixture Serif' }).click()
  await expect(page.locator('.font-picker .hint')).toContainText('Loaded: FontGen Fixture Serif (Bold)')
  const serif = await previewMetrics(page)
  expect(serif.family).toContain('fontgen_')
  expect(serif.family).not.toBe(sans.family)
  expect(serif.faces).toContain('loaded')
  expect(serif.width).toBeGreaterThan(sans.width * 1.25)

  // 切回普通 TTF 字体，验证非集合字体没有回归
  await page.locator('.font-trigger').click()
  await page.locator('.font-option', { hasText: 'FontGen Fixture Solo' }).click()
  await expect(page.locator('.font-picker .hint')).toContainText('Loaded: FontGen Fixture Solo (Regular)')
  const solo = await previewMetrics(page)
  expect(solo.family).toContain('fontgen_')
  expect(solo.faces).toContain('loaded')
  expect(solo.width).toBeGreaterThan(sans.width * 1.05)
})
