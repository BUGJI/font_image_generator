import { mkdir, readFile, stat } from 'node:fs/promises'
import { join } from 'node:path'
import JSZip from 'jszip'
import { test, expect, workspaceJson } from './helpers'

function pngSize(buffer: Buffer) {
  if (buffer.length < 24 || buffer.toString('ascii', 1, 4) !== 'PNG') {
    throw new Error('not a PNG file')
  }
  return {
    width: buffer.readUInt32BE(16),
    height: buffer.readUInt32BE(20)
  }
}

test('单张导出写入指定目录，文件名与尺寸正确', async ({ session }) => {
  await session.prepare({
    workspace: workspaceJson(['Hello'])
  })
  const { page } = session
  const outDir = join(session.root, 'export-single')
  await mkdir(outDir, { recursive: true })
  await session.stubDialogs({ openPaths: [outDir] })

  await expect(page.locator('.preview-text')).toHaveText('Hello')
  await page.getByRole('button', { name: 'Save to folder' }).click()

  const exported = join(outDir, 'Hello.png')
  await expect.poll(async () => {
    try {
      await stat(exported)
      return true
    } catch {
      return false
    }
  }).toBe(true)
  const buffer = await readFile(exported)
  expect(pngSize(buffer)).toEqual({ width: 256, height: 256 })
  expect(buffer.length).toBeGreaterThan(500)
  await expect(page.locator('.toast.success')).toContainText('Saved 1 files')
})

test('批量导出包含单项失败时继续写入其它图片，ZIP 导出完整', async ({ session }) => {
  await session.prepare({
    workspace: workspaceJson(['Good', 'Bad', 'Also'])
  })
  let { page } = session
  const outDir = join(session.root, 'export-batch')
  await mkdir(outDir, { recursive: true })
  // 用同名目录让其中一项在 overwrite 模式下写入失败
  await mkdir(join(outDir, 'Bad.png'), { recursive: true })
  await session.stubDialogs({ openPaths: [outDir] })

  await page.getByRole('button', { name: 'Save to folder' }).click()
  await expect.poll(async () => {
    try {
      await stat(join(outDir, 'Good.png'))
      await stat(join(outDir, 'Also.png'))
      return true
    } catch {
      return false
    }
  }).toBe(true)
  await expect(page.locator('.toast.error')).toContainText('Saved 2')
  await expect(page.locator('.toast.error')).toContainText('failed 1')
  await expect(page.locator('.toast.error')).toContainText('Bad (write failed)')
  // 失败项仍保持为目录，没有被写成半截文件
  expect((await stat(join(outDir, 'Bad.png'))).isDirectory()).toBe(true)
  expect(pngSize(await readFile(join(outDir, 'Good.png')))).toEqual({ width: 256, height: 256 })
  expect(pngSize(await readFile(join(outDir, 'Also.png')))).toEqual({ width: 256, height: 256 })

  // ZIP 导出：两张图片都应进入归档
  await session.prepare({
    workspace: workspaceJson(['One', 'Two'])
  })
  page = session.page
  const zipPath = join(session.root, 'export.zip')
  await session.stubDialogs({ savePaths: [zipPath] })
  await page.getByRole('button', { name: 'More save options' }).click()
  await page.getByRole('menuitem', { name: 'Save as ZIP' }).click()

  await expect.poll(async () => {
    try {
      const data = await readFile(zipPath)
      return data.length > 0
    } catch {
      return false
    }
  }).toBe(true)
  const zip = await JSZip.loadAsync(await readFile(zipPath))
  expect(Object.keys(zip.files).sort()).toEqual(['One.png', 'Two.png'])
  for (const name of ['One.png', 'Two.png']) {
    const entry = await zip.file(name)!.async('nodebuffer')
    expect(pngSize(entry)).toEqual({ width: 256, height: 256 })
  }
  await expect(page.locator('.toast.success')).toContainText('ZIP saved (2 images)')
})

test('预览与导出结果在尺寸与像素内容上保持一致', async ({ session }) => {
  await session.prepare({
    workspace: workspaceJson(['Preview'], {
      width: 256,
      height: 256,
      bgColor: '#ffffffff',
      textColor: '#222222ff',
      scale: 0.4
    })
  })
  const { page } = session
  await expect(page.locator('.preview-text')).toHaveText('Preview')
  // 切到 1:1，预览元素与导出画布尺寸一致
  await page.getByRole('button', { name: '1:1' }).click()
  await expect.poll(async () => {
    const box = await page.locator('.preview-root').boundingBox()
    return box ? Math.round(box.width) : 0
  }).toBe(256)
  // 等一帧确保预览样式应用完成
  await page.waitForTimeout(100)
  const previewBox = await page.locator('.preview-root').boundingBox()
  if (!previewBox) throw new Error('preview box unavailable')
  // 按 CSS 像素截图，避免 Windows 高 DPI 把 256×256 放大成设备像素
  const previewPng = await page.screenshot({
    clip: {
      x: previewBox.x,
      y: previewBox.y,
      width: previewBox.width,
      height: previewBox.height
    },
    scale: 'css'
  })

  const outDir = join(session.root, 'export-consistency')
  await mkdir(outDir, { recursive: true })
  await session.stubDialogs({ openPaths: [outDir] })
  await page.getByRole('button', { name: 'Save to folder' }).click()
  const exportedPath = join(outDir, 'Preview.png')
  await expect.poll(async () => {
    try {
      await stat(exportedPath)
      return true
    } catch {
      return false
    }
  }).toBe(true)
  const exportedPng = await readFile(exportedPath)

  const diff = await page.evaluate(async ({ preview, exported }) => {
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
    const a = await load(preview)
    const b = await load(exported)
    if (a.width !== b.width || a.height !== b.height) {
      return {
        sameSize: false,
        previewSize: [a.width, a.height],
        exportedSize: [b.width, b.height],
        diffRatio: 1,
        meanDiff: 255
      }
    }
    const total = a.width * a.height
    let differing = 0
    let sum = 0
    let previewContentPixels = 0
    let exportedContentPixels = 0
    for (let i = 0; i < total; i++) {
      const p = i * 4
      if (a.data[p] < 200 && a.data[p + 1] < 200 && a.data[p + 2] < 200) previewContentPixels++
      if (b.data[p] < 200 && b.data[p + 1] < 200 && b.data[p + 2] < 200) exportedContentPixels++
      const dr = Math.abs(a.data[p] - b.data[p])
      const dg = Math.abs(a.data[p + 1] - b.data[p + 1])
      const db = Math.abs(a.data[p + 2] - b.data[p + 2])
      const da = Math.abs(a.data[p + 3] - b.data[p + 3])
      if (Math.max(dr, dg, db, da) > 24) differing++
      sum += dr + dg + db + da
    }
    return {
      sameSize: true,
      previewSize: [a.width, a.height],
      exportedSize: [b.width, b.height],
      diffRatio: differing / total,
      meanDiff: sum / (total * 4),
      previewContentPixels,
      exportedContentPixels
    }
  }, { preview: previewPng.toString('base64'), exported: exportedPng.toString('base64') })

  expect(diff.sameSize).toBe(true)
  expect(diff.previewSize).toEqual([256, 256])
  // 两边都实际渲染出文字，且绝大多数像素一致（允许字体抗锯齿/序列化造成的少量差异）
  expect(diff.previewContentPixels).toBeGreaterThan(100)
  expect(diff.exportedContentPixels).toBeGreaterThan(100)
  expect(diff.diffRatio).toBeLessThan(0.05)
  expect(diff.meanDiff).toBeLessThan(4)
})
