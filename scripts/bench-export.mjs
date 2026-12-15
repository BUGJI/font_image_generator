/**
 * 导出链路吞吐量 / 峰值内存基准（issue #13）。
 *
 * 在隐藏的 Chromium 窗口里按真实导出的批量节奏（SAVE_BATCH_SIZE=20）渲染并编码
 * 指定数量的画布，记录总耗时、吞吐量、渲染进程工作集峰值与主进程 RSS 峰值。
 *
 * 由 scripts/bench.ts 统一调用，也可以单独执行：
 *   electron scripts/bench-export.mjs --sizes=256,512 --counts=100,500,1000 --out=result.json
 */
import { app, BrowserWindow } from 'electron'
import { writeFile } from 'node:fs/promises'

const options = new Map(process.argv.slice(2).map(arg => {
  const [key, value = 'true'] = arg.replace(/^--/, '').split('=')
  return [key, value]
}))

function list(raw, fallback) {
  if (!raw) return fallback
  return raw.split(',').map(item => Number(item.trim())).filter(item => Number.isFinite(item) && item > 0)
}

const sizes = list(options.get('sizes'), [256, 512, 1024])
const counts = list(options.get('counts'), [100, 500, 1000])
const batchSize = Math.max(1, Math.round(Number(options.get('batch') ?? 20)))
const format = options.get('format') === 'jpeg' ? 'image/jpeg' : 'image/png'
const outFile = options.get('out')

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

function median(values) {
  const sorted = values.slice().sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid]
}

function renderScript(size, count, batchIndex) {
  const fontSize = Math.round(size / 8)
  const x = Math.round(size / 10)
  const y = Math.round(size / 2)
  return `(() => (async () => {
    const kept = []
    const started = performance.now()
    for (let i = 0; i < ${count}; i++) {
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
      ctx.fillText('Font Generate ' + (${batchIndex} * ${count} + i), ${x}, ${y})
      ctx.strokeStyle = '#ffffff'
      ctx.lineWidth = 2
      ctx.strokeRect(8 + (i % 5) * 4, 8, ${size} - 16, ${size} - 16)
      const blob = await canvas.convertToBlob({ type: '${format}' })
      kept.push(await blob.arrayBuffer())
    }
    return {
      ms: performance.now() - started,
      bytes: kept.reduce((sum, buffer) => sum + buffer.byteLength, 0)
    }
  })())()`
}

async function measureCombination(win, size, totalCount, warmup) {
  if (!warmup) {
    // 预热：避免首轮把 JIT / 画布初始化 / 字体缓存的耗时算进去
    await win.webContents.executeJavaScript(renderScript(64, 1, 0))
    await sleep(200)
  }
  const rendererBase = rendererMb()
  const mainBase = mainMb()
  let rendererPeak = rendererBase
  let mainPeak = mainBase
  const timer = setInterval(() => {
    rendererPeak = Math.max(rendererPeak, rendererMb())
    mainPeak = Math.max(mainPeak, mainMb())
  }, 20)

  const started = performance.now()
  let encodedBytes = 0
  let batches = 0
  try {
    for (let offset = 0; offset < totalCount; offset += batchSize) {
      const count = Math.min(batchSize, totalCount - offset)
      const result = await win.webContents.executeJavaScript(
        renderScript(size, count, Math.floor(offset / batchSize))
      )
      encodedBytes += result.bytes
      batches++
      // 批次之间让出主线程，和真实导出每次写主进程后的节奏一致
      await sleep(0)
    }
  } finally {
    clearInterval(timer)
  }
  const elapsedMs = performance.now() - started
  // 给 Chromium 一点时间回收画布，避免下一组基线被抬高
  await sleep(300)

  return {
    size,
    count: totalCount,
    batchSize,
    format: format === 'image/png' ? 'png' : 'jpeg',
    batches,
    elapsedMs: Number(elapsedMs.toFixed(2)),
    imagesPerSecond: Number((totalCount / (elapsedMs / 1000)).toFixed(2)),
    encodedMb: Number(toMb(encodedBytes).toFixed(2)),
    rendererBaseMb: Number(rendererBase.toFixed(1)),
    rendererPeakMb: Number(Math.max(rendererBase, rendererPeak).toFixed(1)),
    rendererPeakDeltaMb: Number(Math.max(0, rendererPeak - rendererBase).toFixed(1)),
    mainBaseMb: Number(mainBase.toFixed(1)),
    mainPeakMb: Number(Math.max(mainBase, mainPeak).toFixed(1)),
    mainPeakDeltaMb: Number(Math.max(0, mainPeak - mainBase).toFixed(1)),
    samples: batches
  }
}

async function main() {
  await app.whenReady()
  const win = new BrowserWindow({
    show: false,
    width: 480,
    height: 320,
    webPreferences: { backgroundThrottling: false }
  })
  await win.loadURL('data:text/html,<html><body></body></html>')
  await sleep(250)

  let warm = false
  const rows = []
  for (const size of sizes) {
    for (const count of counts) {
      rows.push(await measureCombination(win, size, count, warm))
      warm = true
    }
  }
  win.destroy()
  if (outFile) {
    await writeFile(outFile, JSON.stringify({ rows, sizes, counts, batchSize, format }, null, 2), 'utf8')
  }
  console.log(JSON.stringify({ rows }))
  app.quit()
}

main().catch(err => {
  console.error(err)
  app.exit(1)
})
