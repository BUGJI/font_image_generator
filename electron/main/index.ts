import { app, BrowserWindow, Menu, dialog, ipcMain, type OpenDialogOptions } from 'electron'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { randomUUID } from 'node:crypto'
import { access, mkdir, rm, writeFile } from 'node:fs/promises'
import { scanSystemFonts, readSystemFontFace, localeToLanguageID } from './fonts'
import { pathKey } from './pathKey'
import { loadWindowState, saveWindowState, setWindowMemoryEnabled } from './windowState'
import { writeZipFromFiles, type ZipFileSource } from './zipStream'
import { sanitizeFileName } from '../../shared/filename'
import { FONT_BYTE_LIMIT, type FileConflictMode, type FontReadFailure, type SaveFileOutcome } from '../shared/ipc'

const isDev = !app.isPackaged
const isE2E = process.env.FONT_GENERATE_E2E === '1'

// E2E 用独立的 userData 目录隔离 localStorage / 字体缓存 / 窗口状态
if (process.env.FONT_GENERATE_USER_DATA) {
  app.setPath('userData', process.env.FONT_GENERATE_USER_DATA)
}

// 开发时图标在 public/，打包后由 Vite 复制到 dist/
function appAssetPath(file: string) {
  return isDev
    ? join(__dirname, '../../public', file)
    : join(__dirname, '../../dist', file)
}

let mainWindow: BrowserWindow | null = null
// 白名单精确到字体面：pathKey(path)#faceIndex
let allowedFontFaces = new Set<string>()
const allowedSaveDirs = new Set<string>()

function fontFaceKey(path: string, faceIndex: number) {
  return `${pathKey(path)}#${faceIndex}`
}

interface ZipStreamSession {
  dir: string
  target: string
  entries: ZipFileSource[]
  used: Set<string>
}

// 流式 ZIP 导出会话：渲染进程分批把图片写到临时目录，全部完成后再打包
const zipStreamSessions = new Map<string, ZipStreamSession>()

// 保存目录和字体路径共用同一套平台大小写规则，见 pathKey.ts

// 渲染进程已完成一次文件名清洗，这里再做一次兜底，防止路径穿越和非法字符
function safeFileName(raw: unknown) {
  return sanitizeFileName(String(raw ?? 'image'), 180)
}

async function fileExists(path: string) {
  try {
    await access(path)
    return true
  } catch {
    return false
  }
}

async function uniqueFilePath(dir: string, name: string) {
  const dot = name.lastIndexOf('.')
  const base = dot > 0 ? name.slice(0, dot) : name
  const ext = dot > 0 ? name.slice(dot) : ''
  let candidate = name
  let i = 2
  while (await fileExists(join(dir, candidate))) {
    if (i > 9999) throw new Error('too many duplicate filenames')
    candidate = `${base}-${i}${ext}`
    i++
  }
  return join(dir, candidate)
}

function createWindow() {
  const saved = loadWindowState()

  mainWindow = new BrowserWindow({
    width: saved?.width ?? 1200,
    height: saved?.height ?? 800,
    minWidth: 900,
    minHeight: 640,
    show: false,
    frame: false,
    icon: appAssetPath('icon.png'),
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false
    }
  })

  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  // 开发模式下 Vite HMR 会整页刷新，不要在 dev 拦截导航
  if (!isDev) {
    mainWindow.webContents.on('will-navigate', event => event.preventDefault())
  }

  mainWindow.on('ready-to-show', () => {
    mainWindow?.show()
    if (saved?.maximized) mainWindow?.maximize()
    if (saved?.fullscreen) mainWindow?.setFullScreen(true)
  })

  mainWindow.on('maximize', () => {
    mainWindow?.webContents.send('window:maximized-changed', true)
    saveWindowState(mainWindow)
  })
  mainWindow.on('unmaximize', () => {
    mainWindow?.webContents.send('window:maximized-changed', false)
    saveWindowState(mainWindow)
  })
  mainWindow.on('enter-full-screen', () => saveWindowState(mainWindow))
  mainWindow.on('leave-full-screen', () => saveWindowState(mainWindow))
  mainWindow.on('close', () => saveWindowState(mainWindow))
  mainWindow.on('closed', () => {
    mainWindow = null
  })

  if (isDev && process.env['VITE_DEV_SERVER_URL']) {
    mainWindow.loadURL(process.env['VITE_DEV_SERVER_URL'])
  } else {
    mainWindow.loadFile(join(__dirname, '../../dist/index.html'))
  }
}

function configureMenu() {
  if (process.platform === 'darwin') {
    // macOS 需要保留应用菜单（Cmd+Q / 复制粘贴），但不提供 Reload，避免误刷新丢失内容
    Menu.setApplicationMenu(Menu.buildFromTemplate([
      { role: 'appMenu' },
      { role: 'editMenu' },
      { role: 'windowMenu' }
    ]))
  } else {
    Menu.setApplicationMenu(null)
  }
}

// E2E 并行/连续启动时跳过单实例锁，避免测试之间互相退出
const gotTheLock = isE2E || app.requestSingleInstanceLock()

if (!gotTheLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (!mainWindow) return
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.focus()
  })

  app.whenReady().then(() => {
    if (process.platform === 'darwin') app.dock?.setIcon(appAssetPath('icon.png'))
    configureMenu()
    createWindow()

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow()
    })
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })
}

ipcMain.on('window:minimize', () => {
  mainWindow?.minimize()
})

ipcMain.on('window:toggle-maximize', () => {
  if (!mainWindow) return
  if (mainWindow.isMaximized()) mainWindow.unmaximize()
  else mainWindow.maximize()
})

ipcMain.on('window:close', () => {
  mainWindow?.close()
})

ipcMain.on('window:set-memory-enabled', (_event, enabled: boolean) => {
  setWindowMemoryEnabled(enabled, mainWindow)
})

ipcMain.handle('fonts:list', async (_event, preferredLocale?: string) => {
  const locale = preferredLocale || app.getLocale()
  const cacheFile = join(app.getPath('userData'), 'fonts-cache.json')
  const fonts = await scanSystemFonts(localeToLanguageID(locale), cacheFile)
  // 白名单与扫描去重共用 pathKey：Linux/macOS 区分大小写卷上不把不同文件混为一谈
  allowedFontFaces = new Set(fonts.map(font => fontFaceKey(font.path, font.faceIndex)))
  return fonts
})

ipcMain.handle('fonts:read', (_event, path: string, faceIndex: number = 0) => {
  if (
    typeof path !== 'string' ||
    !Number.isInteger(faceIndex) ||
    faceIndex < 0 ||
    !allowedFontFaces.has(fontFaceKey(path, faceIndex))
  ) {
    return { ok: false, code: 'not-allowed' } satisfies FontReadFailure
  }
  return readSystemFontFace(path, faceIndex, FONT_BYTE_LIMIT)
})

ipcMain.handle('dialog:choose-folder', async (_event, defaultPath?: string, title?: string) => {
  if (!mainWindow) return { canceled: true }
  const options: OpenDialogOptions = {
    title: title || '选择保存文件夹',
    properties: ['openDirectory', 'createDirectory']
  }
  if (defaultPath) options.defaultPath = defaultPath
  const result = await dialog.showOpenDialog(mainWindow, options)
  if (result.canceled || result.filePaths.length === 0) return { canceled: true }
  const dir = result.filePaths[0]
  allowedSaveDirs.add(pathKey(dir))
  return { canceled: false, path: dir }
})

ipcMain.handle('files:save-images', async (
  _event,
  dir: string,
  files: { name: string; data: Uint8Array }[],
  conflictMode: FileConflictMode = 'rename'
) => {
  if (typeof dir !== 'string' || !dir || !Array.isArray(files) || !allowedSaveDirs.has(pathKey(dir))) {
    return { canceled: true, count: 0 }
  }
  const mode: FileConflictMode =
    conflictMode === 'overwrite' || conflictMode === 'skip' ? conflictMode : 'rename'
  let count = 0
  let skipped = 0
  const outcomes: SaveFileOutcome[] = []
  for (const file of files) {
    // 用请求时的原始名回传结果，渲染进程才能把写入结果映射回具体条目
    const requested = typeof file?.name === 'string' && file.name ? file.name : 'image'
    try {
      const name = safeFileName(requested)
      const target = join(dir, name)
      if (mode === 'skip' && await fileExists(target)) {
        skipped++
        outcomes.push({ name: requested, status: 'skipped' })
        continue
      }
      const finalPath = mode === 'rename' ? await uniqueFilePath(dir, name) : target
      await writeFile(finalPath, file.data)
      count++
      outcomes.push({ name: requested, status: 'saved' })
    } catch (err) {
      outcomes.push({ name: requested, status: 'failed', error: (err as Error).message })
    }
  }
  return { canceled: false, path: dir, count, skipped, outcomes }
})

ipcMain.handle('dialog:save-zip', async (_event, defaultName: string, data: Uint8Array) => {
  if (!mainWindow) return { canceled: true }
  if (!(data instanceof Uint8Array) || data.byteLength === 0) return { canceled: true }
  let name = safeFileName(defaultName || 'font-images.zip')
  if (!name.toLowerCase().endsWith('.zip')) name += '.zip'
  const result = await dialog.showSaveDialog(mainWindow, {
    title: '保存 ZIP',
    defaultPath: join(app.getPath('downloads'), name),
    filters: [{ name: 'ZIP', extensions: ['zip'] }]
  })
  if (result.canceled || !result.filePath) return { canceled: true }
  try {
    await writeFile(result.filePath, data)
  } catch {
    return { canceled: true }
  }
  return { canceled: false, path: result.filePath }
})

function uniqueSessionName(base: string, used: Set<string>) {
  if (!used.has(base)) return base
  const dot = base.lastIndexOf('.')
  const stem = dot > 0 ? base.slice(0, dot) : base
  const ext = dot > 0 ? base.slice(dot) : ''
  let i = 2
  let candidate = `${stem}-${i}${ext}`
  while (used.has(candidate)) {
    i++
    candidate = `${stem}-${i}${ext}`
  }
  return candidate
}

async function discardZipSession(id: string) {
  const session = zipStreamSessions.get(id)
  if (!session) return
  zipStreamSessions.delete(id)
  await rm(session.dir, { recursive: true, force: true }).catch(() => {})
}

ipcMain.handle('zip:begin-stream', async (_event, defaultName: string) => {
  if (!mainWindow) return { canceled: true }
  let name = safeFileName(typeof defaultName === 'string' && defaultName ? defaultName : 'font-images.zip')
  if (!name.toLowerCase().endsWith('.zip')) name += '.zip'
  const result = await dialog.showSaveDialog(mainWindow, {
    title: '保存 ZIP',
    defaultPath: join(app.getPath('downloads'), name),
    filters: [{ name: 'ZIP', extensions: ['zip'] }]
  })
  if (result.canceled || !result.filePath) return { canceled: true }
  const id = randomUUID()
  const dir = join(tmpdir(), `font-generate-zip-${id}`)
  await mkdir(dir, { recursive: true })
  zipStreamSessions.set(id, { dir, target: result.filePath, entries: [], used: new Set() })
  return { canceled: false, id }
})

ipcMain.handle('zip:append-files', async (
  _event,
  id: string,
  files: { name: string; data: Uint8Array }[]
) => {
  const session = typeof id === 'string' ? zipStreamSessions.get(id) : undefined
  if (!session || !Array.isArray(files)) {
    return { canceled: true, outcomes: [] }
  }
  const outcomes: SaveFileOutcome[] = []
  for (const file of files) {
    const requested = typeof file?.name === 'string' && file.name ? file.name : 'image'
    try {
      if (!(file?.data instanceof Uint8Array)) throw new Error('invalid file data')
      const safe = safeFileName(requested)
      const finalName = uniqueSessionName(safe, session.used)
      session.used.add(finalName)
      const path = join(session.dir, finalName)
      await writeFile(path, file.data)
      session.entries.push({ name: finalName, path })
      outcomes.push({ name: requested, status: 'saved' })
    } catch (err) {
      outcomes.push({ name: requested, status: 'failed', error: (err as Error).message })
    }
  }
  return { canceled: false, outcomes }
})

ipcMain.handle('zip:finish-stream', async (_event, id: string) => {
  const session = typeof id === 'string' ? zipStreamSessions.get(id) : undefined
  if (!session) return { canceled: true }
  // 先从会话表移除，避免打包期间重复 finish/append
  zipStreamSessions.delete(id)
  try {
    if (session.entries.length === 0) return { canceled: true }
    await writeZipFromFiles(session.target, session.entries)
    return { canceled: false, path: session.target }
  } finally {
    await rm(session.dir, { recursive: true, force: true }).catch(() => {})
  }
})

ipcMain.handle('zip:abort-stream', async (_event, id: string) => {
  if (typeof id === 'string') await discardZipSession(id)
})

ipcMain.handle('workspace:save-backup', async (_event, defaultName: string, content: string) => {
  if (!mainWindow) return { canceled: true }
  if (typeof content !== 'string') return { canceled: true }
  let name = safeFileName(typeof defaultName === 'string' && defaultName ? defaultName : 'workspace.json')
  if (!/\.[a-z0-9]+$/i.test(name)) name += '.json'
  const result = await dialog.showSaveDialog(mainWindow, {
    title: '导出工作区备份',
    defaultPath: join(app.getPath('documents'), name),
    filters: [{ name: 'Workspace', extensions: ['json', 'txt'] }]
  })
  if (result.canceled || !result.filePath) return { canceled: true }
  try {
    await writeFile(result.filePath, content, 'utf8')
  } catch {
    return { canceled: true }
  }
  return { canceled: false, path: result.filePath }
})

ipcMain.handle('app:getInfo', () => {
  return {
    version: app.getVersion(),
    electron: process.versions.electron,
    chrome: process.versions.chrome,
    node: process.versions.node,
    platform: process.platform
  }
})

ipcMain.on('app:open-devtools', () => {
  mainWindow?.webContents.openDevTools({ mode: 'detach' })
})

ipcMain.on('app:export-progress', (_event, value: number, mode?: string) => {
  if (!mainWindow) return
  if (typeof value !== 'number' || value < 0) {
    mainWindow.setProgressBar(-1)
    return
  }
  mainWindow.setProgressBar(Math.min(1, Math.max(0, value)), {
    mode: mode === 'indeterminate' ? 'indeterminate' : 'normal'
  })
})
