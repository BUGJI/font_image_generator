/**
 * 统一性能基准入口（issue #13）
 *
 * 场景：
 *   - fonts:   100 / 1,000 / 5,000 个固定生成的字体文件的冷扫描与缓存命中扫描
 *   - tags:    100 / 1,000 / 10,000 项标签的虚拟列表布局计算
 *   - history: 10,000 项标签连续操作与 Undo/Redo
 *   - export:  不同画布尺寸 × 100 / 500 / 1,000 张图片的实际编码吞吐与峰值内存
 *
 * 用法：
 *   npm run bench
 *   npm run bench -- --suite=core
 *   npm run bench -- --json --out=benchmark-results.json
 *   npm run bench -- --no-check
 *
 * 说明：导出场景会启动 Electron 子进程（scripts/bench-export.mjs）；其余场景在当前
 * Node 进程里直接运行真实模块，所有数据集都由固定参数生成，不依赖系统字体。
 */
import { spawnSync } from 'node:child_process'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { cpus, tmpdir, totalmem } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { performance } from 'node:perf_hooks'
import { fileURLToPath } from 'node:url'
import { scanFontDirs } from '../electron/main/fonts'
import { buildMinimalFont } from '../tests/helpers/fontFixture'
import {
  applyTagCommand,
  createHistoryEntry,
  historyBytes,
  trimHistory,
  type HistoryEntry,
  type HistoryState,
  type TagCommand,
  type TagItem
} from '../src/lib/tagHistory'
import {
  estimateTagWidth,
  layoutTags,
  visibleRowRange
} from '../src/lib/tagLayout'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const require = createRequire(import.meta.url)

const options = new Map<string, string>()
for (const arg of process.argv.slice(2)) {
  if (!arg.startsWith('--')) continue
  const [key, ...rest] = arg.slice(2).split('=')
  options.set(key, rest.length > 0 ? rest.join('=') : 'true')
}

const jsonOnly = options.has('json')
const suiteSelection = options.get('suite') ?? 'all'
const checkEnabled = !options.has('no-check')
const outFile = options.get('out')
const exportSizes = parseList(options.get('export-sizes'), [256, 512, 1024])
const exportCounts = parseList(options.get('export-counts'), [100, 500, 1000])

const MB = 1024 * 1024

function parseList(raw: string | undefined, fallback: number[]): number[] {
  if (!raw) return fallback
  const values = raw.split(',').map(item => Number(item.trim())).filter(value => Number.isFinite(value) && value > 0)
  return values.length > 0 ? values : fallback
}

function median(values: number[]): number {
  const sorted = values.slice().sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid]
}

function round(value: number, digits = 2) {
  const factor = 10 ** digits
  return Math.round(value * factor) / factor
}

function memorySnapshot() {
  const memory = process.memoryUsage()
  const usage = process.resourceUsage()
  return {
    rssMb: memory.rss / MB,
    heapUsedMb: memory.heapUsed / MB,
    maxRssMb: usage.maxRSS / 1024
  }
}

interface ResultRow {
  id: string
  suite: 'fonts' | 'tags' | 'history' | 'export'
  name: string
  metrics: Record<string, number>
}

interface CheckResult {
  id: string
  metric: string
  actual: number
  rule: string
  limit: number
  ok: boolean
}

// ---------------------------------------------------------------------------
// 字体扫描
// ---------------------------------------------------------------------------

async function benchFonts(root: string): Promise<ResultRow[]> {
  const sizes = [100, 1000, 5000]
  const rows: ResultRow[] = []
  for (const size of sizes) {
    const dir = join(root, `fonts-${size}`)
    await mkdir(dir, { recursive: true })
    for (let i = 0; i < size; i++) {
      const family = `Bench Font ${String(i).padStart(5, '0')}`
      const font = buildMinimalFont({
        family,
        style: i % 2 === 0 ? 'Regular' : 'Bold',
        advance: 500 + (i % 5) * 40
      })
      await writeFile(join(dir, `font-${String(i).padStart(5, '0')}.ttf`), font)
    }
    const cacheFile = join(root, `fonts-${size}.cache.json`)

    // 冷扫描：每次删除缓存，取 3 次中位数，避免单次抖动
    const coldRuns: number[] = []
    const rssBaseline = memorySnapshot().rssMb
    let peakRssMb = rssBaseline
    for (let run = 0; run < 3; run++) {
      await rm(cacheFile, { force: true })
      let peak = memorySnapshot().rssMb
      const timer = setInterval(() => {
        peak = Math.max(peak, memorySnapshot().rssMb)
      }, 15)
      const started = performance.now()
      const result = await scanFontDirs([dir], 0x0409, cacheFile)
      const elapsed = performance.now() - started
      clearInterval(timer)
      peak = Math.max(peak, memorySnapshot().rssMb)
      if (result.length !== size) throw new Error(`font fixture scan expected ${size}, got ${result.length}`)
      coldRuns.push(elapsed)
      peakRssMb = Math.max(peakRssMb, peak)
    }
    const coldMs = median(coldRuns)

    // 缓存命中：统计目录和文件指纹，不重新解析字体
    const warmRuns: number[] = []
    for (let run = 0; run < 3; run++) {
      const started = performance.now()
      const result = await scanFontDirs([dir], 0x0409, cacheFile)
      warmRuns.push(performance.now() - started)
      if (result.length !== size) throw new Error(`warm font scan expected ${size}, got ${result.length}`)
    }
    const warmMs = median(warmRuns)

    rows.push({
      id: `fonts:${size}`,
      suite: 'fonts',
      name: `${size} fonts`,
      metrics: {
        files: size,
        faces: size,
        coldMs: round(coldMs),
        warmMs: round(warmMs),
        coldFilesPerSec: round(size / (coldMs / 1000)),
        warmFilesPerSec: round(size / (warmMs / 1000)),
        peakRssDeltaMb: round(Math.max(0, peakRssMb - rssBaseline), 1)
      }
    })
  }
  return rows
}

// ---------------------------------------------------------------------------
// 标签列表布局
// ---------------------------------------------------------------------------

function benchTags(): ResultRow[] {
  const sizes = [100, 1000, 10000]
  const rows: ResultRow[] = []
  for (const size of sizes) {
    const items = Array.from({ length: size }, (_, index) => ({
      text: index % 3 === 0 ? `Tag ${index} 字体` : `Tag ${index}`
    }))
    const iterations = size >= 10000 ? 30 : size >= 1000 ? 100 : 300
    const warmup = layoutTags(items, 640, estimateTagWidth, 6)
    void warmup
    const heapBefore = memorySnapshot().heapUsedMb
    let peakHeap = heapBefore
    const started = performance.now()
    let totalRows = 0
    for (let i = 0; i < iterations; i++) {
      const layout = layoutTags(items, 640, estimateTagWidth, 6)
      totalRows += layout.rows.length
      // 模拟滚动过程中连续计算可视行范围
      for (let frame = 0; frame < 8; frame++) {
        visibleRowRange(frame * 90, 320, 34, layout.rows.length, 2)
      }
      if (i % 10 === 0) peakHeap = Math.max(peakHeap, memorySnapshot().heapUsedMb)
    }
    const elapsedMs = performance.now() - started
    peakHeap = Math.max(peakHeap, memorySnapshot().heapUsedMb)
    rows.push({
      id: `tags:${size}`,
      suite: 'tags',
      name: `${size} tags`,
      metrics: {
        items: size,
        iterations,
        totalMs: round(elapsedMs),
        msPerLayout: round(elapsedMs / iterations, 3),
        layoutsPerSec: round(iterations / (elapsedMs / 1000)),
        rowsPerLayout: round(totalRows / iterations),
        peakHeapDeltaMb: round(Math.max(0, peakHeap - heapBefore), 1)
      }
    })
  }
  return rows
}

// ---------------------------------------------------------------------------
// 历史记录
// ---------------------------------------------------------------------------

function benchHistory(): ResultRow[] {
  const itemCount = 10000
  const operations = 120
  const base: TagItem[] = Array.from({ length: itemCount }, (_, index) => ({
    id: `tag-${index}`,
    text: `Tag ${index}`
  }))
  const state = (): HistoryState => ({ selected: [], current: 0, text: '' })
  const heapBefore = memorySnapshot().heapUsedMb
  let peakHeap = heapBefore
  let items = base
  let undoStack: HistoryEntry[] = []
  let redoStack: HistoryEntry[] = []

  const startedOps = performance.now()
  for (let i = 0; i < operations; i++) {
    const from = (i * 37) % 5000
    const to = (from + 17 + (i % 13)) % 5000
    const command: TagCommand = { kind: 'move', from, to }
    const before = state()
    items = applyTagCommand(items, command, 'redo')
    const after = state()
    const entry = createHistoryEntry(command, before, after)
    undoStack = trimHistory([...undoStack, entry], 50, 8 * MB)
    redoStack = []
    if (i % 10 === 0) peakHeap = Math.max(peakHeap, memorySnapshot().heapUsedMb)
  }
  const opsMs = performance.now() - startedOps

  const startedUndo = performance.now()
  const undoCount = undoStack.length
  for (let i = 0; i < undoCount; i++) {
    const previous = undoStack[undoStack.length - 1]
    undoStack = undoStack.slice(0, -1)
    redoStack = [...redoStack, previous]
    items = applyTagCommand(items, previous.command, 'undo')
  }
  const undoMs = performance.now() - startedUndo

  const startedRedo = performance.now()
  const redoCount = redoStack.length
  for (let i = 0; i < redoCount; i++) {
    const next = redoStack[redoStack.length - 1]
    redoStack = redoStack.slice(0, -1)
    undoStack = trimHistory([...undoStack, next], 50, 8 * MB)
    items = applyTagCommand(items, next.command, 'redo')
  }
  const redoMs = performance.now() - startedRedo
  peakHeap = Math.max(peakHeap, memorySnapshot().heapUsedMb)

  if (items.length !== itemCount) throw new Error(`history benchmark corrupted list: ${items.length}`)

  return [{
    id: 'history:10000',
    suite: 'history',
    name: '10000 tags × 120 ops + undo/redo',
    metrics: {
      items: itemCount,
      operations,
      retainedEntries: undoCount,
      opsMs: round(opsMs),
      undoMs: round(undoMs),
      redoMs: round(redoMs),
      opsPerSec: round(operations / (opsMs / 1000)),
      undoRedoMs: round(undoMs + redoMs),
      undoRedoPerSec: round((undoCount + redoCount) / (((undoMs + redoMs) / 1000) || 0.000001)),
      historyBytes: historyBytes(undoStack),
      peakHeapDeltaMb: round(Math.max(0, peakHeap - heapBefore), 1)
    }
  }]
}

// ---------------------------------------------------------------------------
// 导出吞吐 / 峰值内存（Electron 子进程）
// ---------------------------------------------------------------------------

async function benchExport(root: string): Promise<ResultRow[]> {
  const outPath = join(root, 'bench-export.json')
  const scriptPath = resolve(SCRIPT_DIR, 'bench-export.mjs')
  const electronPath = require('electron') as unknown as string
  const env = { ...process.env }
  delete env.ELECTRON_RUN_AS_NODE
  const args = [
    scriptPath,
    `--sizes=${exportSizes.join(',')}`,
    `--counts=${exportCounts.join(',')}`,
    `--out=${outPath}`
  ]
  const child = spawnSync(electronPath, args, {
    cwd: resolve(SCRIPT_DIR, '..'),
    env,
    encoding: 'utf8',
    timeout: 15 * 60 * 1000
  })
  if (child.status !== 0) {
    const detail = [child.error?.message, child.stderr, child.stdout].filter(Boolean).join('\n')
    throw new Error(`export benchmark failed (exit ${child.status}):\n${detail}`)
  }
  const payload = JSON.parse(await readFile(outPath, 'utf8')) as {
    rows: Array<Record<string, number | string>>
  }
  return payload.rows.map(row => {
    const size = Number(row.size)
    const count = Number(row.count)
    const metrics: Record<string, number> = {}
    for (const [key, value] of Object.entries(row)) {
      if (typeof value === 'number') metrics[key] = value
    }
    return {
      id: `export:${size}x${count}`,
      suite: 'export',
      name: `${size}×${size} × ${count} images`,
      metrics
    }
  })
}

// ---------------------------------------------------------------------------
// 阈值检查与输出
// ---------------------------------------------------------------------------

interface Thresholds {
  fonts: Record<string, Record<string, number>>
  tags: Record<string, Record<string, number>>
  history: Record<string, Record<string, number>>
  export: {
    minImagesPerSec?: number
    maxRendererPeakDeltaMb?: number
    maxMainPeakDeltaMb?: number
    bySize?: Record<string, { minImagesPerSec?: number }>
  }
}

async function loadThresholds(): Promise<Thresholds> {
  return JSON.parse(await readFile(join(SCRIPT_DIR, 'bench-thresholds.json'), 'utf8')) as Thresholds
}

function checkMetrics(
  id: string,
  metrics: Record<string, number>,
  limits: Record<string, number> | undefined,
  checks: CheckResult[]
) {
  if (!limits) return
  for (const [metric, limit] of Object.entries(limits)) {
    const actual = metrics[metric]
    if (typeof actual !== 'number') continue
    const isMin = metric.startsWith('min') || metric.startsWith('coldFilesPerSec') ||
      metric.startsWith('warmFilesPerSec') || metric.startsWith('layoutsPerSec') ||
      metric.startsWith('opsPerSec') || metric.startsWith('undoRedoPerSec') ||
      metric.startsWith('imagesPerSec')
    const ok = isMin ? actual >= limit : actual <= limit
    checks.push({
      id,
      metric,
      actual,
      rule: isMin ? '>=' : '<=',
      limit,
      ok
    })
  }
}

function runChecks(rows: ResultRow[], thresholds: Thresholds): CheckResult[] {
  const checks: CheckResult[] = []
  for (const row of rows) {
    if (row.suite === 'fonts') {
      const size = String(row.metrics.files)
      checkMetrics(row.id, row.metrics, thresholds.fonts[size], checks)
    } else if (row.suite === 'tags') {
      checkMetrics(row.id, row.metrics, thresholds.tags[String(row.metrics.items)], checks)
    } else if (row.suite === 'history') {
      checkMetrics(row.id, row.metrics, thresholds.history[String(row.metrics.items)], checks)
    } else if (row.suite === 'export') {
      const size = String(row.metrics.size)
      const limits: Record<string, number> = {}
      if (thresholds.export.minImagesPerSec !== undefined) {
        limits.imagesPerSec = thresholds.export.minImagesPerSec
      }
      if (thresholds.export.maxRendererPeakDeltaMb !== undefined) {
        limits.rendererPeakDeltaMb = thresholds.export.maxRendererPeakDeltaMb
      }
      if (thresholds.export.maxMainPeakDeltaMb !== undefined) {
        limits.mainPeakDeltaMb = thresholds.export.maxMainPeakDeltaMb
      }
      const bySize = thresholds.export.bySize?.[size]
      if (bySize?.minImagesPerSec !== undefined) {
        limits.imagesPerSec = Math.max(limits.imagesPerSec ?? 0, bySize.minImagesPerSec)
      }
      checkMetrics(row.id, row.metrics, limits, checks)
    }
  }
  return checks
}

function printHuman(report: {
  generatedAt: string
  environment: Record<string, string>
  rows: ResultRow[]
  checks: CheckResult[]
}) {
  console.log(`# 性能基准结果 (${report.generatedAt})`)
  console.log(`环境: ${report.environment.platform} / Node ${report.environment.node} / ${report.environment.cpu}`)
  console.log('')

  const grouped = new Map<string, ResultRow[]>()
  for (const row of report.rows) {
    const list = grouped.get(row.suite) ?? []
    list.push(row)
    grouped.set(row.suite, list)
  }

  for (const [suite, rows] of grouped) {
    console.log(`## ${suite}`)
    for (const row of rows) {
      const parts = Object.entries(row.metrics).map(([key, value]) => `${key}=${value}`)
      console.log(`- ${row.name}: ${parts.join('  ')}`)
    }
    console.log('')
  }

  if (report.checks.length > 0) {
    const failed = report.checks.filter(check => !check.ok)
    console.log(`## 阈值检查 (${report.checks.length - failed.length}/${report.checks.length} 通过)`)
    for (const check of failed) {
      console.log(`  FAIL ${check.id} ${check.metric}=${check.actual} (期望 ${check.rule} ${check.limit})`)
    }
    if (failed.length === 0) console.log('全部通过（阈值详见 scripts/bench-thresholds.json）')
    console.log('')
  }
}

async function main() {
  const root = await mkdtemp(join(tmpdir(), 'fontgen-bench-'))
  const rows: ResultRow[] = []
  try {
    if (suiteSelection === 'all' || suiteSelection === 'core' || suiteSelection === 'fonts') {
      rows.push(...await benchFonts(root))
    }
    if (suiteSelection === 'all' || suiteSelection === 'core' || suiteSelection === 'tags') {
      rows.push(...benchTags())
    }
    if (suiteSelection === 'all' || suiteSelection === 'core' || suiteSelection === 'history') {
      rows.push(...benchHistory())
    }
    if (suiteSelection === 'all' || suiteSelection === 'export') {
      rows.push(...await benchExport(root))
    }
  } finally {
    await rm(root, { recursive: true, force: true })
  }

  const thresholds = await loadThresholds()
  const checks = checkEnabled ? runChecks(rows, thresholds) : []
  const report = {
    generatedAt: new Date().toISOString(),
    environment: {
      platform: `${process.platform}-${process.arch}`,
      node: process.version,
      cpu: cpus()[0]?.model ?? 'unknown',
      totalMemGb: round(totalmem() / 1024 / 1024 / 1024, 1).toString()
    },
    rows,
    checks
  }

  if (outFile) await writeFile(resolve(outFile), JSON.stringify(report, null, 2), 'utf8')
  if (jsonOnly) {
    console.log(JSON.stringify(report, null, 2))
  } else {
    printHuman(report)
    if (outFile) console.log(`结果已写入 ${resolve(outFile)}`)
  }

  if (checkEnabled && checks.some(check => !check.ok)) {
    process.exitCode = 1
  }
}

main().catch(err => {
  console.error(err)
  process.exitCode = 1
})
