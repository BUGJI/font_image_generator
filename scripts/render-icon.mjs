#!/usr/bin/env node
/*
 * 把 design/logo/icon.svg 渲染成打包与运行时需要的 PNG。
 *
 * 用法：npm run icons
 *
 * 优先使用本机已安装的 Chrome / Edge / Chromium（无头模式），
 * 这样不需要给项目增加 sharp / resvg 之类的原生依赖。
 * 如果浏览器装在别处，可以用 CHROME_PATH 指定可执行文件。
 */
import { spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const source = join(root, 'design', 'logo', 'icon.svg')

const targets = [
  { size: 1024, file: join(root, 'build', 'icon.png') },
  { size: 512, file: join(root, 'public', 'icon.png') }
]

function findBrowser() {
  if (process.env.CHROME_PATH) {
    if (!existsSync(process.env.CHROME_PATH)) {
      throw new Error(`CHROME_PATH 指向的文件不存在：${process.env.CHROME_PATH}`)
    }
    return process.env.CHROME_PATH
  }
  const candidates = {
    win32: [
      'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
      'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
      'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
      'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
    ],
    darwin: [
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
      '/Applications/Chromium.app/Contents/MacOS/Chromium'
    ],
    linux: [
      '/usr/bin/google-chrome',
      '/usr/bin/google-chrome-stable',
      '/usr/bin/chromium',
      '/usr/bin/chromium-browser',
      '/usr/bin/microsoft-edge'
    ]
  }
  const found = (candidates[process.platform] ?? []).find(existsSync)
  if (!found) {
    throw new Error('没有找到 Chrome / Edge / Chromium，请用 CHROME_PATH 指定浏览器路径')
  }
  return found
}

function render(browser, size, file) {
  mkdirSync(dirname(file), { recursive: true })
  const profile = mkdtempSync(join(tmpdir(), 'fontgen-icon-'))
  try {
    // 直接打开 SVG 会按 1024 固有尺寸渲染；用一层 HTML 让它铺满视口。
    // Windows 上无头 Chrome 的窗口最小宽度约 500px，所以固定用 1024 视口，
    // 再通过 device-scale-factor 让浏览器直接输出目标尺寸，避免裁切。
    const wrapper = join(profile, 'render.html')
    const svg = readFileSync(source, 'utf8')
    writeFileSync(wrapper, `<!DOCTYPE html>
<html><head><meta charset="utf-8"><style>
  html, body { margin: 0; padding: 0; width: 100%; height: 100%; overflow: hidden; background: transparent; }
  svg { display: block; width: 100vw; height: 100vh; }
</style></head><body>${svg}</body></html>`)

    const result = spawnSync(browser, [
      '--headless=new',
      '--disable-gpu',
      '--no-sandbox',
      '--hide-scrollbars',
      '--no-first-run',
      '--no-default-browser-check',
      `--force-device-scale-factor=${size / 1024}`,
      '--window-size=1024,1024',
      '--default-background-color=00000000',
      `--user-data-dir=${profile}`,
      `--screenshot=${file}`,
      pathToFileURL(wrapper).href
    ], { encoding: 'utf8' })

    if (!existsSync(file)) {
      const detail = (result.stderr || result.stdout || '').trim()
      throw new Error(`渲染 ${size}px 图标失败${detail ? `：\n${detail}` : ''}`)
    }

    const png = readFileSync(file)
    const width = png.readUInt32BE(16)
    const height = png.readUInt32BE(20)
    const colorType = png[25]
    if (width !== size || height !== size) {
      throw new Error(`输出尺寸不对：期望 ${size}x${size}，实际 ${width}x${height}`)
    }
    if (colorType !== 6) {
      throw new Error('输出 PNG 不含透明通道，请检查浏览器的 --default-background-color 支持情况')
    }
    console.log(`wrote ${file} (${width}x${height}, ${png.length} bytes)`)
  } finally {
    rmSync(profile, { recursive: true, force: true })
  }
}

const browser = findBrowser()
console.log(`using browser: ${browser}`)
for (const target of targets) render(browser, target.size, target.file)
copyFileSync(source, join(root, 'public', 'icon.svg'))
console.log('copied design/logo/icon.svg -> public/icon.svg')
