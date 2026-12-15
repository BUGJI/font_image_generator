import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import type { Page } from '@playwright/test'

export type VisualFormat = 'image/png' | 'image/jpeg' | 'image/webp'

export const VISUAL_BASELINE_DIR = resolve(__dirname, 'baselines')
export const VISUAL_UPDATE_MODE = process.env.UPDATE_VISUAL_BASELINES === '1'
export const VISUAL_DIFF_RATIO_LIMIT = 0.01
export const VISUAL_MEAN_DIFF_LIMIT = 2
// 预览截图经过浏览器合成与窗口缩放，GPU / 显示驱动差异比导出编码更大
export const VISUAL_PREVIEW_DIFF_RATIO_LIMIT = 0.05
export const VISUAL_PREVIEW_MEAN_DIFF_LIMIT = 4
// 单通道差值超过该阈值才视为差异像素，过滤抗锯齿 / 有损编码造成的细微波动
export const VISUAL_CHANNEL_TOLERANCE = 24

export interface VisualDiff {
  updated: boolean
  sameSize: boolean
  width: number
  height: number
  candidateWidth: number
  candidateHeight: number
  diffRatio: number
  meanDiff: number
}

interface DecodedImage {
  png: Buffer
  width: number
  height: number
}

/** 把任意导出格式解码成标准 PNG 基线，避免跨平台直接比较有损编码字节 */
async function decodeToCanonicalPng(page: Page, bytes: Buffer, mime: VisualFormat): Promise<DecodedImage> {
  const result = await page.evaluate(async ({ base64, mime }) => {
    const img = new Image()
    img.src = `data:${mime};base64,${base64}`
    await img.decode()
    const canvas = document.createElement('canvas')
    canvas.width = img.naturalWidth
    canvas.height = img.naturalHeight
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('2d context unavailable')
    ctx.drawImage(img, 0, 0)
    return {
      pngBase64: canvas.toDataURL('image/png').split(',')[1] ?? '',
      width: canvas.width,
      height: canvas.height
    }
  }, { base64: bytes.toString('base64'), mime })
  return {
    png: Buffer.from(result.pngBase64, 'base64'),
    width: result.width,
    height: result.height
  }
}

async function compareImages(
  page: Page,
  baseline: DecodedImage,
  candidate: Buffer,
  candidateMime: VisualFormat
) {
  return page.evaluate(async ({
    baselineBase64,
    baselineWidth,
    baselineHeight,
    candidateBase64,
    candidateMime,
    tolerance
  }) => {
    const load = async (source: string) => {
      const img = new Image()
      img.src = source
      await img.decode()
      const canvas = document.createElement('canvas')
      canvas.width = img.naturalWidth
      canvas.height = img.naturalHeight
      const ctx = canvas.getContext('2d')
      if (!ctx) throw new Error('2d context unavailable')
      ctx.drawImage(img, 0, 0)
      return ctx.getImageData(0, 0, canvas.width, canvas.height)
    }
    const baseline = await load(`data:image/png;base64,${baselineBase64}`)
    const candidate = await load(`data:${candidateMime};base64,${candidateBase64}`)
    if (baseline.width !== candidate.width || baseline.height !== candidate.height) {
      return {
        sameSize: false,
        candidateWidth: candidate.width,
        candidateHeight: candidate.height,
        diffRatio: 1,
        meanDiff: 255
      }
    }
    const total = baseline.width * baseline.height
    let differing = 0
    let sum = 0
    for (let i = 0; i < total; i++) {
      const p = i * 4
      const dr = Math.abs(baseline.data[p] - candidate.data[p])
      const dg = Math.abs(baseline.data[p + 1] - candidate.data[p + 1])
      const db = Math.abs(baseline.data[p + 2] - candidate.data[p + 2])
      const da = Math.abs(baseline.data[p + 3] - candidate.data[p + 3])
      if (Math.max(dr, dg, db, da) > tolerance) differing++
      sum += dr + dg + db + da
    }
    return {
      sameSize: candidate.width === baselineWidth && candidate.height === baselineHeight,
      candidateWidth: candidate.width,
      candidateHeight: candidate.height,
      diffRatio: differing / total,
      meanDiff: sum / (total * 4)
    }
  }, {
    baselineBase64: baseline.png.toString('base64'),
    baselineWidth: baseline.width,
    baselineHeight: baseline.height,
    candidateBase64: candidate.toString('base64'),
    candidateMime,
    tolerance: VISUAL_CHANNEL_TOLERANCE
  })
}

export async function compareWithVisualBaseline(
  page: Page,
  name: string,
  candidate: Buffer,
  candidateMime: VisualFormat
): Promise<VisualDiff> {
  const file = join(VISUAL_BASELINE_DIR, `${name}.png`)
  const candidateImage = await decodeToCanonicalPng(page, candidate, candidateMime)
  if (VISUAL_UPDATE_MODE) {
    await mkdir(VISUAL_BASELINE_DIR, { recursive: true })
    await writeFile(file, candidateImage.png)
    return {
      updated: true,
      sameSize: true,
      width: candidateImage.width,
      height: candidateImage.height,
      candidateWidth: candidateImage.width,
      candidateHeight: candidateImage.height,
      diffRatio: 0,
      meanDiff: 0
    }
  }

  let baselineBytes: Buffer
  try {
    baselineBytes = await readFile(file)
  } catch {
    throw new Error(`visual baseline missing: ${file}; rerun with UPDATE_VISUAL_BASELINES=1`)
  }
  const baseline = await decodeToCanonicalPng(page, baselineBytes, 'image/png')
  const diff = await compareImages(page, baseline, candidate, candidateMime)
  return {
    updated: false,
    width: baseline.width,
    height: baseline.height,
    ...diff
  }
}
