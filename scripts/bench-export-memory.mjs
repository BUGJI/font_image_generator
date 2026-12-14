/**
 * 导出内存基线测量（issue #3）
 *
 * 在隐藏的 Chromium 窗口里用 OffscreenCanvas 复现导出的内存路径：
 * 建大画布 → 绘制 → 编码成 PNG/JPEG → blob.arrayBuffer() → 在批内持有 N 份。
 * 主进程用 app.getAppMetrics() 采样渲染进程工作集峰值，再用 JSZip 复现 ZIP 累积阶段的峰值。
 *
 * 用法：
 *   npm run bench:export
 *   npm run bench:export -- --sizes=512,1024,4096 --batches=1,20 --limit-mb=2048 --format=png
 *   npm run bench:export -- --json
 *
 * 参数：
 *   --sizes      画布边长，逗号分隔（默认 512,1024,2048,4096,8192）
 *   --batches    每批张数，逗号分隔（默认 1,5,20）
 *   --limit-mb   跳过估算原始位图超过该值的组合，避免把机器打爆（默认 2048）
 *   --format     png / jpeg（默认 png）
 *   --zip        设为 0 可跳过 ZIP 阶段
 *   --json       只输出 JSON
 *
 * 注意：这里不包含 html-to-image 把 DOM 序列化成 SVG 再光栅化的额外画布，
 * 真实导出的峰值会高于本结果；它用于比较不同尺寸 / 批量之间的相对量级，
 * 以及验证「单张 RGBA 位图」这一基础项。
 */
import { app, BrowserWindow } from 'electron'
import { randomFillSync } from 'node:crypto'
import JSZip from 'jszip'

const options = new Map(process.argv.slice(2).map(arg => {
  const [key, value = 'true'] = arg.replace(/^--/, '').split('=')
  return [key, value]
}))

function list(raw, fallback) {
  if (!raw) return fallback
  return raw.split(',').map(item => Number(item.trim())).filter(item => Number.isFinite(item) && item > 0)
}

const sizes = list(options.get('sizes'), [512, 1024, 2048, 4096, 8192])
const batches = list(options.get('batches'), [1, 5, 20])
const limitMb = Number(options.get('limit-mb') ?? 2048)
const format = options.get('format') === 'jpeg' ? 'image/jpeg' : 'image/png'
const runZip = options.get('zip') !== '0'
const jsonOnly = options.has('json')

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))
const toMb = bytes => bytes / 1024 / 1024

function rendererMb() {
  return app.getAppMetrics()
    .filter(metric => metric.type === 'Tab' || metric.type === 'Renderer')
    .reduce((sum, metric) => sum + (metric.memory?.workingSetSize ?? 0), 0) / 1024
}

function mainMb() {
  return toMb(process.memoryUsage().rss)
}

async function withPeak(sample, fn) {
  let peak = sample()
  const timer = setInterval(() => {
    peak = Math.max(peak, sample())
  }, 20)
  try {
    const value = await fn()
    peak = Math.max(peak, sample())
    return { value, peak }
  } finally {
    clearInterval(timer)
  }
}

function renderScript(size, batch) {
  const fontSize = Math.round(size / 8)
  const x = Math.round(size / 10)
  const y = Math.round(size / 2)
  return `(() => (async () => {
    const kept = []
    const started = performance.now()
    for (let i = 0; i < ${batch}; i++) {
      const canvas = new OffscreenCanvas(${size}, ${size})
      const ctx = canvas.getContext('2d')
      if (!ctx) throw new Error('2d context unavailable')
      const gradient = ctx.createLinearGradient(0, 0, ${size}, ${size})
      gradient.addColorStop(0, '#1b2a3a')
      gradient.addColorStop(1, '#f0d9b5')
      ctx.fillStyle = gradient
      ctx.fillRect(0, 0, ${size}, ${size})
      ctx.fillStyle = '#ffffff'
      ctx.font = '${fontSize}px sans-serif'
      ctx.fillText('Font Generate ' + i, ${x}, ${y})
      const blob = await canvas.convertToBlob({ type: '${format}' })
      kept.push(await blob.arrayBuffer())
    }
    return {
      ms: performance.now() - started,
      bytes: kept.reduce((sum, buffer) => sum + buffer.byteLength, 0)
    }
  })())()`
}

async function zipBatch(perFileBytes, count) {
  const source = Buffer.alloc(perFileBytes)
  randomFillSync(source)
  const zip = new JSZip()
  for (let i = 0; i < count; i++) zip.file(`image-${i}.png`, Buffer.from(source))
  const { value, peak } = await withPeak(mainMb, () => zip.generateAsync({ type: 'nodebuffer' }))
  return { bytes: value.byteLength, peakMb: peak }
}

async function main() {
  await app.whenReady()
  const win = new BrowserWindow({ show: false, width: 480, height: 320 })
  await win.loadURL('data:text/html,<html><body></body></html>')
  await sleep(300)
  // 预热一次，避免首行把 JIT / 画布初始化的耗时算进去
  await win.webContents.executeJavaScript(renderScript(64, 1))
  await sleep(150)

  const rows = []
  for (const size of sizes) {
    for (const batch of batches) {
      const rawBytes = size * size * 4 * batch
      if (toMb(rawBytes) > limitMb) {
        rows.push({ size, batch, skipped: true, reason: `raw ${toMb(rawBytes).toFixed(0)} MB > ${limitMb} MB` })
        continue
      }

      const baseline = rendererMb()
      const { value: encode, peak } = await withPeak(rendererMb, () =>
        win.webContents.executeJavaScript(renderScript(size, batch))
      )

      const row = {
        size,
        batch,
        rawMb: toMb(rawBytes),
        encodedMb: toMb(encode.bytes),
        encodeSeconds: encode.ms / 1000,
        rendererBaseMb: baseline,
        rendererPeakMb: peak,
        rendererDeltaMb: Math.max(0, peak - baseline)
      }

      if (runZip) {
        const perFile = Math.max(1024, Math.round(encode.bytes / batch))
        const zip = await zipBatch(perFile, batch)
        row.zipMb = toMb(zip.bytes)
        row.zipPeakMb = zip.peakMb
      }

      rows.push(row)
      // 给 Chromium 一点时间回收上一轮的画布，避免基线被持续抬高
      await sleep(250)
    }
  }

  win.destroy()
  print(rows)
  app.quit()
}

function print(rows) {
  if (jsonOnly) {
    console.log(JSON.stringify(rows, null, 2))
    return
  }
  const header = ['边长', '批量', '原始 RGBA', '编码后', '编码耗时', '渲染进程峰值', '峰值增量', 'ZIP 峰值', 'ZIP 大小']
  const lines = rows.map(row => {
    if (row.skipped) {
      return [row.size, row.batch, '-', '-', '-', '-', '-', '-', row.reason]
    }
    return [
      row.size,
      row.batch,
      `${row.rawMb.toFixed(0)} MB`,
      `${row.encodedMb.toFixed(1)} MB`,
      `${row.encodeSeconds.toFixed(2)} s`,
      `${row.rendererPeakMb.toFixed(0)} MB`,
      `+${row.rendererDeltaMb.toFixed(0)} MB`,
      row.zipPeakMb === undefined ? '-' : `${row.zipPeakMb.toFixed(0)} MB`,
      row.zipMb === undefined ? '-' : `${row.zipMb.toFixed(1)} MB`
    ]
  })
  const widths = header.map((title, i) => Math.max(title.length, ...lines.map(line => String(line[i]).length)))
  const formatRow = cells => cells.map((cell, i) => String(cell).padEnd(widths[i])).join(' | ')
  console.log(`# 导出内存基线（${format}）`)
  console.log('')
  console.log(formatRow(header))
  console.log(widths.map(width => '-'.repeat(width)).join(' | '))
  for (const line of lines) console.log(formatRow(line))
  console.log('')
  console.log('说明：渲染进程峰值来自 app.getAppMetrics() 工作集（含窗口基线），ZIP 峰值是主进程 RSS；')
  console.log('html-to-image 的 DOM/SVG 光栅化会额外多一张画布，真实峰值高于此表。')
}

main().catch(err => {
  console.error(err)
  app.exit(1)
})
