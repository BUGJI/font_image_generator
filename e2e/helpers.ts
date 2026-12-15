import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { test as base, expect, type ElectronApplication, type Page } from '@playwright/test'
import { _electron as electron } from 'playwright'
import {
  FIXTURE_COLLECTION,
  buildMinimalFont
} from '../tests/helpers/fontFixture'

// Playwright 以 CommonJS 方式转译测试文件，这里直接使用 require / __dirname
const electronExecutable = require('electron') as unknown as string
const APP_ROOT = resolve(__dirname, '..')

export const FIXTURE_FONT_COUNT = 3

export interface PrepareOptions {
  settings?: Record<string, string>
  /** 直接写入 localStorage 的工作区 JSON；null 表示不预置 */
  workspace?: string | null
}

export interface DialogStub {
  openPaths?: string[]
  savePaths?: string[]
}

export interface Session {
  root: string
  userDataDir: string
  fontsDir: string
  app: ElectronApplication
  page: Page
  logs: string[]
  launch(): Promise<void>
  close(): Promise<void>
  relaunch(): Promise<void>
  prepare(options?: PrepareOptions): Promise<void>
  waitReady(): Promise<void>
  stubDialogs(stub: DialogStub): Promise<void>
}

export function workspaceJson(tags: string[], options: Record<string, unknown> = {}): string {
  return JSON.stringify({
    version: 4,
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
      format: 'image/png',
      ...options
    },
    customCss: '',
    effects: [],
    letterEffect: {},
    underline: false,
    strikethrough: false
  })
}

function createSession(root: string): Session {
  const userDataDir = join(root, 'userData')
  const fontsDir = join(root, 'fonts')
  const logs: string[] = []
  let app: ElectronApplication | null = null
  let page: Page | null = null

  const session: Session = {
    root,
    userDataDir,
    fontsDir,
    get app() {
      if (!app) throw new Error('electron app is not running')
      return app
    },
    get page() {
      if (!page) throw new Error('electron page is not ready')
      return page
    },
    logs,
    async launch() {
      logs.push(`[e2e] launch userData=${userDataDir} fonts=${fontsDir}`)
      const child = await electron.launch({
        executablePath: electronExecutable,
        args: [APP_ROOT],
        cwd: APP_ROOT,
        env: {
          ...process.env,
          FONT_GENERATE_E2E: '1',
          FONT_GENERATE_USER_DATA: userDataDir,
          FONT_GENERATE_FONT_DIRS: fontsDir,
          ELECTRON_ENABLE_LOGGING: '1'
        }
      })
      app = child
      const proc = child.process()
      proc.stdout?.on('data', chunk => logs.push(`[main:stdout] ${String(chunk).trimEnd()}`))
      proc.stderr?.on('data', chunk => logs.push(`[main:stderr] ${String(chunk).trimEnd()}`))
      const win = await child.firstWindow()
      page = win
      win.on('console', message => {
        logs.push(`[renderer:${message.type()}] ${message.text()}`)
      })
      win.on('pageerror', error => {
        logs.push(`[renderer:pageerror] ${error.stack || error.message}`)
      })
      await win.waitForLoadState('domcontentloaded')
    },
    async close() {
      if (!app) return
      const closing = app
      app = null
      page = null
      try {
        await closing.close()
      } catch {
        /* 测试清理时忽略关闭异常 */
      }
    },
    async relaunch() {
      await session.close()
      await session.launch()
      await session.waitReady()
    },
    async waitReady() {
      const current = session.page
      await current.locator('.app-header').waitFor({ state: 'visible' })
      await current.waitForFunction(expected => {
        const el = document.querySelector('.font-trigger .trigger-count')
        if (!el) return false
        const text = el.textContent?.trim() ?? ''
        return text !== '…' && Number(text) >= expected
      }, FIXTURE_FONT_COUNT)
    },
    async prepare(options = {}) {
      const current = session.page
      logs.push(`[e2e] prepare settings=${JSON.stringify(options.settings ?? {})} workspace=${options.workspace ? 'provided' : 'none'}`)
      const settings = {
        appLocale: 'en',
        previewAutoplay: '0',
        filenameFormat: '{text}.{ext}',
        fileConflictMode: 'overwrite',
        ...options.settings
      }
      await current.evaluate(({ settings, workspace }) => {
        localStorage.clear()
        for (const [key, value] of Object.entries(settings)) {
          localStorage.setItem(key, value)
        }
        if (workspace !== null && workspace !== undefined) {
          localStorage.setItem('splitter.workspace.v4', workspace)
        }
      }, { settings, workspace: options.workspace ?? null })
      await current.reload()
      await current.waitForLoadState('domcontentloaded')
      await session.waitReady()
    },
    async stubDialogs(stub: DialogStub) {
      const openPaths = stub.openPaths ?? []
      const savePaths = stub.savePaths ?? []
      await session.app.evaluate(({ dialog }, payload) => {
        let openIndex = 0
        let saveIndex = 0
        dialog.showOpenDialog = (async () => {
          const path = payload.openPaths[Math.min(openIndex, payload.openPaths.length - 1)]
          openIndex++
          if (!path) return { canceled: true, filePaths: [] }
          return { canceled: false, filePaths: [path] }
        }) as typeof dialog.showOpenDialog
        dialog.showSaveDialog = (async () => {
          const path = payload.savePaths[Math.min(saveIndex, payload.savePaths.length - 1)]
          saveIndex++
          if (!path) return { canceled: true }
          return { canceled: false, filePath: path }
        }) as typeof dialog.showSaveDialog
      }, { openPaths, savePaths })
    }
  }
  return session
}

async function writeFixtureFonts(fontsDir: string) {
  await mkdir(fontsDir, { recursive: true })
  await writeFile(join(fontsDir, 'fixture.ttc'), FIXTURE_COLLECTION())
  await writeFile(
    join(fontsDir, 'single.ttf'),
    buildMinimalFont({ family: 'FontGen Fixture Solo', style: 'Regular', advance: 700 })
  )
}

export const test = base.extend<{ session: Session }>({
  session: async ({}, use, testInfo) => {
    const root = await mkdtemp(join(tmpdir(), 'fontgen-e2e-'))
    const session = createSession(root)
    await writeFixtureFonts(session.fontsDir)
    await session.launch()
    await use(session)

    const failed = testInfo.status !== testInfo.expectedStatus
    if (failed) {
      try {
        await session.page.screenshot({
          path: testInfo.outputPath('failure.png'),
          fullPage: false
        })
      } catch {
        /* 截图失败不掩盖原始测试失败 */
      }
      try {
        const storage = await session.page.evaluate(() => {
          const entries: Record<string, string | null> = {}
          for (let i = 0; i < localStorage.length; i++) {
            const key = localStorage.key(i)
            if (key) entries[key] = localStorage.getItem(key)
          }
          return entries
        })
        await writeFile(
          testInfo.outputPath('storage.json'),
          JSON.stringify(storage, null, 2),
          'utf8'
        )
      } catch {
        /* ignore */
      }
    }
    // 无论是否失败都保存日志，失败时作为定位依据，成功时可忽略
    session.logs.push(`[e2e] finished status=${testInfo.status}`)
    await writeFile(testInfo.outputPath('app.log'), session.logs.join('\n'), 'utf8')
    await session.close()
    await rm(root, { recursive: true, force: true })
  }
})

export { expect }
