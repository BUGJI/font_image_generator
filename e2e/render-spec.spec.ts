import { mkdir, readFile, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { test, expect, type Session } from './helpers'

function renderSpecWorkspace(tags: string[] = ['Seed A', 'Seed B']) {
  return JSON.stringify({
    version: 3,
    tags,
    options: {
      width: 256,
      height: 256,
      textColor: '#222222ff',
      bgColor: '#ffffffff',
      scale: 0.4,
      fontSizeMode: 'scale',
      fontSize: 82,
      letterSpacing: 0,
      lineHeight: 1.2,
      x: 0,
      y: 0,
      format: 'image/png'
    },
    // 覆盖多个效果通道，确保预览与导出确实走同一份解析结果
    effects: [
      { id: 'fx-shadow', kind: 'shadow', enabled: true, params: { x: 3, y: 3, blur: 4, color: '#00000080' } },
      { id: 'fx-outline', kind: 'outline', enabled: true, params: { width: 1, color: '#ffffffff' } }
    ],
    // tag 作用域的随机抖动：同一分割词必须每次得到相同结果，不同分割词应不同
    letterEffect: {
      enabled: true,
      motion: 'jitter',
      amplitude: 10,
      rotate: 6,
      seed: 42,
      seedScope: 'tag',
      animate: false
    },
    customCss: '',
    underline: false,
    strikethrough: false
  })
}

async function waitForFile(path: string) {
  await expect.poll(async () => {
    try {
      await stat(path)
      return true
    } catch {
      return false
    }
  }).toBe(true)
}

async function exportTo(session: Session, outDir: string) {
  await mkdir(outDir, { recursive: true })
  await session.stubDialogs({ openPaths: [outDir] })
  await session.page.getByRole('button', { name: 'Save to folder' }).click()
  const first = join(outDir, 'Seed A.png')
  const second = join(outDir, 'Seed B.png')
  await waitForFile(first)
  await waitForFile(second)
  await expect(session.page.locator('.toast.success')).toContainText('Saved 2 files')
  return { first: await readFile(first), second: await readFile(second) }
}

function comparePngInPage(
  page: import('@playwright/test').Page,
  a: Buffer,
  b: Buffer
) {
  return page.evaluate(async ({ first, second }) => {
    const load = async (base64: string) => {
      const img = new Image()
      img.src = `data:image/png;base64,${base64}`
      await img.decode()
      const canvas = document.createElement('canvas')
      canvas.width = img.naturalWidth
      canvas.height = img.naturalHeight
      const ctx = canvas.getContext('2d')
      if (!ctx) throw new Error('2d context unavailable')
      ctx.drawImage(img, 0, 0)
      return ctx.getImageData(0, 0, canvas.width, canvas.height)
    }
    const x = await load(first)
    const y = await load(second)
    if (x.width !== y.width || x.height !== y.height) {
      return { sameSize: false, diffRatio: 1, meanDiff: 255, contentPixels: 0 }
    }
    const total = x.width * x.height
    let differing = 0
    let sum = 0
    let contentPixels = 0
    for (let i = 0; i < total; i++) {
      const p = i * 4
      if (x.data[p] < 200 && x.data[p + 1] < 200 && x.data[p + 2] < 200) contentPixels++
      const dr = Math.abs(x.data[p] - y.data[p])
      const dg = Math.abs(x.data[p + 1] - y.data[p + 1])
      const db = Math.abs(x.data[p + 2] - y.data[p + 2])
      const da = Math.abs(x.data[p + 3] - y.data[p + 3])
      if (Math.max(dr, dg, db, da) > 24) differing++
      sum += dr + dg + db + da
    }
    return {
      sameSize: true,
      diffRatio: differing / total,
      meanDiff: sum / (total * 4),
      contentPixels
    }
  }, { first: a.toString('base64'), second: b.toString('base64') })
}

function animatedLetterWorkspace() {
  return JSON.stringify({
    version: 3,
    tags: ['Wave'],
    options: {
      width: 160,
      height: 120,
      textColor: '#222222ff',
      bgColor: '#ffffffff',
      scale: 0.4,
      fontSizeMode: 'scale',
      fontSize: 38,
      letterSpacing: 0,
      lineHeight: 1.2,
      x: 0,
      y: 0,
      format: 'image/png'
    },
    effects: [],
    letterEffect: {
      enabled: true,
      motion: 'wave',
      amplitude: 10,
      wavelength: 6,
      phase: 0,
      rotate: 0,
      scale: 0,
      seed: 42,
      seedScope: 'text',
      colorMode: 'none',
      animate: true
    },
    customCss: '',
    underline: false,
    strikethrough: false
  })
}

async function exportSingleTo(session: Session, outDir: string, tag: string) {
  await mkdir(outDir, { recursive: true })
  await session.stubDialogs({ openPaths: [outDir] })
  await session.page.getByRole('button', { name: 'Save to folder' }).click()
  const file = join(outDir, `${tag}.png`)
  await waitForFile(file)
  await expect(session.page.locator('.toast.success').last()).toContainText('Saved 1 files')
  return readFile(file)
}

test('Render Specification：预览与导出一致，带效果与随机种子可复现', async ({ session }) => {
  const workspace = renderSpecWorkspace()
  await session.prepare({ workspace })
  const { page } = session
  await expect(page.locator('.preview-text')).toHaveText('Seed A')

  // 切到 1:1，直接比较预览与导出的像素
  await page.getByRole('button', { name: '1:1' }).click()
  await expect.poll(async () => {
    const box = await page.locator('.preview-root').boundingBox()
    return box ? Math.round(box.width) : 0
  }).toBe(256)
  await page.waitForTimeout(100)
  const previewBox = await page.locator('.preview-root').boundingBox()
  if (!previewBox) throw new Error('preview box unavailable')
  const previewPng = await page.screenshot({
    clip: {
      x: previewBox.x,
      y: previewBox.y,
      width: previewBox.width,
      height: previewBox.height
    },
    scale: 'css'
  })

  const firstDir = join(session.root, 'render-spec-first')
  const first = await exportTo(session, firstDir)

  const previewVsExport = await comparePngInPage(page, previewPng, first.first)
  expect(previewVsExport.sameSize).toBe(true)
  expect(previewVsExport.contentPixels).toBeGreaterThan(100)
  expect(previewVsExport.diffRatio).toBeLessThan(0.05)
  expect(previewVsExport.meanDiff).toBeLessThan(4)

  // 不同分割词使用独立随机种子，图像不应完全相同
  const tagsDiffer = await comparePngInPage(page, first.first, first.second)
  expect(tagsDiffer.diffRatio).toBeGreaterThan(0.001)

  // 重新加载相同工作区后再次导出，随机效果必须逐字节复现
  await session.prepare({ workspace })
  await expect(page.locator('.preview-text')).toHaveText('Seed A')
  const secondDir = join(session.root, 'render-spec-second')
  const second = await exportTo(session, secondDir)
  expect(second.first.equals(first.first)).toBe(true)
  expect(second.second.equals(first.second)).toBe(true)
})

test('预览逐字动画持续变化时，导出仍使用静态相位并可逐字节复现', async ({ session }) => {
  await session.page.emulateMedia({ reducedMotion: 'no-preference' })
  await session.prepare({ workspace: animatedLetterWorkspace() })
  const { page } = session
  await expect(page.locator('.preview-text')).toHaveText('Wave')
  await expect(page.locator('.animate-badge')).toBeVisible()

  const firstTransform = () => page.locator('.letter-char').first().evaluate(
    el => getComputedStyle(el).transform
  )
  const before = await firstTransform()
  await expect.poll(firstTransform, { timeout: 5000 }).not.toBe(before)

  const firstDir = join(session.root, 'animated-first')
  const first = await exportSingleTo(session, firstDir, 'Wave')

  // 等待预览动画继续推进到不同相位，再导出第二张
  const during = await firstTransform()
  await expect.poll(firstTransform, { timeout: 5000 }).not.toBe(during)
  const secondDir = join(session.root, 'animated-second')
  const second = await exportSingleTo(session, secondDir, 'Wave')

  expect(second.equals(first)).toBe(true)
})
