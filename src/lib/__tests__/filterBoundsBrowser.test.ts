import { afterAll, describe, expect, it } from 'vitest'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { computeFilterBounds } from '../css'

interface Bounds {
  left: number
  right: number
  top: number
  bottom: number
}

interface Case {
  name: string
  filter: string
}

interface ProbeResult {
  name: string
  filter: string
  actual: Bounds
}

const cases: Case[] = [
  { name: 'single shadow', filter: 'drop-shadow(10px 0 2px #000)' },
  {
    name: 'consecutive shadows',
    filter: 'drop-shadow(10px 0 2px #000) drop-shadow(10px 0 2px #000)'
  },
  {
    name: 'opposite shadows',
    filter: 'drop-shadow(10px 0 0 #000) drop-shadow(-10px 0 0 #000)'
  },
  {
    name: 'blur then shadow',
    filter: 'blur(3px) drop-shadow(5px 5px 4px #000)'
  },
  { name: 'blur only', filter: 'blur(3px)' },
  { name: 'wide blur shadow', filter: 'drop-shadow(0 0 10px #000)' },
  { name: 'negative offset', filter: 'drop-shadow(-6px -4px 5px #000)' },
  { name: 'large blur offset', filter: 'drop-shadow(8px 4px 12px #000)' }
]

let tempDir = ''

afterAll(() => {
  if (tempDir) rmSync(tempDir, { recursive: true, force: true })
})

describe('filter bounds vs Chromium pixels', () => {
  it('keeps estimated bounds conservative against actual browser rendering', () => {
    const require = createRequire(import.meta.url)
    const electronPath = require('electron') as string
    tempDir = mkdtempSync(join(tmpdir(), 'fontgen-filter-probe-'))
    const scriptPath = join(tempDir, 'probe.cjs')
    const script = `const { app, BrowserWindow } = require('electron')
app.disableHardwareAcceleration()

async function probe(cases) {
  const out = []
  for (const item of cases) {
    const size = 400
    const canvas = new OffscreenCanvas(size, size)
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, size, size)
    ctx.filter = item.filter
    ctx.fillStyle = '#000'
    ctx.fillRect(100, 100, 100, 100)
    ctx.filter = 'none'
    const data = ctx.getImageData(0, 0, size, size).data
    let minX = size
    let minY = size
    let maxX = -1
    let maxY = -1
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const i = (y * size + x) * 4
        if (data[i] < 250 || data[i + 1] < 250 || data[i + 2] < 250) {
          if (x < minX) minX = x
          if (x > maxX) maxX = x
          if (y < minY) minY = y
          if (y > maxY) maxY = y
        }
      }
    }
    out.push({
      name: item.name,
      filter: item.filter,
      actual: {
        left: 100 - minX,
        right: maxX - 199,
        top: 100 - minY,
        bottom: maxY - 199
      }
    })
  }
  return out
}

const cases = ${JSON.stringify(cases)}
app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, width: 200, height: 200 })
  await win.loadURL('data:text/html,<html><body></body></html>')
  const results = await win.webContents.executeJavaScript('(' + probe.toString() + ')(' + JSON.stringify(cases) + ')')
  console.log('PROBE_RESULT=' + JSON.stringify(results))
  win.destroy()
  app.quit()
}).catch(err => {
  console.error(err)
  app.exit(1)
})
`
    writeFileSync(scriptPath, script, 'utf8')
    const stdout = execFileSync(electronPath, [scriptPath], {
      encoding: 'utf8',
      timeout: 30000,
      env: { ...process.env, ELECTRON_DISABLE_SECURITY_WARNINGS: 'true' }
    })
    const line = stdout.split(/\r?\n/).find(item => item.startsWith('PROBE_RESULT='))
    expect(line).toBeTruthy()
    const results = JSON.parse(line!.slice('PROBE_RESULT='.length)) as ProbeResult[]
    expect(results).toHaveLength(cases.length)

    for (const result of results) {
      const computed = computeFilterBounds(result.filter)
      for (const side of ['left', 'right', 'top', 'bottom'] as const) {
        // 允许 1px 抗锯齿差异，但估算值不得低于浏览器实际像素边界
        expect(
          computed[side] + 1,
          `${result.name} ${side}: estimate ${computed[side]} vs actual ${result.actual[side]}`
        ).toBeGreaterThanOrEqual(result.actual[side])
        // 同时避免过度保守导致画布无谓膨胀
        expect(
          computed[side] - result.actual[side],
          `${result.name} ${side}: estimate ${computed[side]} vs actual ${result.actual[side]}`
        ).toBeLessThanOrEqual(12)
      }
    }
  }, 30000)
})
