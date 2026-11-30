import { app, BrowserWindow, Menu, dialog, ipcMain, type OpenDialogOptions } from 'electron'
import { join, resolve } from 'node:path'
import { readFileSync, renameSync, writeFileSync, rmSync } from 'node:fs'
import { access, writeFile } from 'node:fs/promises'
import { scanSystemFonts, readSystemFont, localeToLanguageID } from './fonts'
import { sanitizeFileName } from '../../shared/filename'
import type { FileConflictMode } from '../shared/ipc'

const isDev = !app.isPackaged

// 开发时图标在 public/，打包后由 Vite 复制到 dist/
function appAssetPath(file: string) {
  return isDev
    ? join(__dirname, '../../public', file)
    : join(__dirname, '../../dist', file)
}

let mainWindow: BrowserWindow | null = null
let windowMemoryEnabled = false
let allowedFontPaths = new Set<string>()
const allowedSaveDirs = new Set<string>()

interface WindowState {
  width: number
  height: number
  maximized: boolean
  fullscreen: boolean
  enabled: boolean
}

function windowStatePath() {
  return join(app.getPath('userData'), 'window-state.json')
}

function sanitizeWindowState(value: unknown): WindowState | null {
  if (!value || typeof value !== 'object') return null
  const record = value as Record<string, unknown>
  const width = Math.round(Number(record.width))
  const height = Math.round(Number(record.height))
  if (!Number.isFinite(width) || !Number.isFinite(height)) return null
  return {
    width: Math.min(10000, Math.max(640, width)),
    height: Math.min(10000, Math.max(600, height)),
    maximized: record.maximized === true,
    fullscreen: record.fullscreen === true,
    // 旧版本的状态文件没有 enabled 字段，当时只有开关打开才会写入，视为开启
    enabled: record.enabled !== false
  }
}

function loadWindowState(): WindowState | null {
  try {
    const state = sanitizeWindowState(JSON.parse(readFileSync(windowStatePath(), 'utf8')))
    windowMemoryEnabled = state?.enabled === true
    return windowMemoryEnabled ? state : null
  } catch {
    return null
  }
}

function saveWindowState() {
  if (!windowMemoryEnabled || !mainWindow) return
  const state: WindowState = {
    width: mainWindow.getBounds().width,
    height: mainWindow.getBounds().height,
    maximized: mainWindow.isMaximized(),
    fullscreen: mainWindow.isFullScreen(),
    enabled: true
  }
  const target = windowStatePath()
  try {
    // 先写临时文件再重命名，避免应用退出时留下半截 JSON
    writeFileSync(`${target}.tmp`, JSON.stringify(state))
    renameSync(`${target}.tmp`, target)
  } catch {
    /* ignore */
  }
}

function clearWindowState() {
  try {
    rmSync(windowStatePath(), { force: true })
  } catch {
    /* ignore */
  }
}

function dirKey(dir: string) {
  const normalized = resolve(dir)
  return process.platform === 'win32' ? normalized.toLowerCase() : normalized
}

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
    minWidth: 640,
    minHeight: 600,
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
    saveWindowState()
  })
  mainWindow.on('unmaximize', () => {
    mainWindow?.webContents.send('window:maximized-changed', false)
    saveWindowState()
  })
  mainWindow.on('enter-full-screen', saveWindowState)
  mainWindow.on('leave-full-screen', saveWindowState)
  mainWindow.on('close', saveWindowState)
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

const gotTheLock = app.requestSingleInstanceLock()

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
  windowMemoryEnabled = !!enabled
  if (windowMemoryEnabled) saveWindowState()
  else clearWindowState()
})

ipcMain.handle('fonts:list', async (_event, preferredLocale?: string) => {
  const locale = preferredLocale || app.getLocale()
  const cacheFile = join(app.getPath('userData'), 'fonts-cache.json')
  const fonts = await scanSystemFonts(localeToLanguageID(locale), cacheFile)
  allowedFontPaths = new Set(fonts.map(font => font.path.toLowerCase()))
  return fonts
})

ipcMain.handle('fonts:read', (_event, path: string) => {
  if (typeof path !== 'string' || !allowedFontPaths.has(path.toLowerCase())) return null
  return readSystemFont(path)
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
  allowedSaveDirs.add(dirKey(dir))
  return { canceled: false, path: dir }
})

ipcMain.handle('files:save-images', async (
  _event,
  dir: string,
  files: { name: string; data: Uint8Array }[],
  conflictMode: FileConflictMode = 'rename'
) => {
  if (typeof dir !== 'string' || !dir || !Array.isArray(files) || !allowedSaveDirs.has(dirKey(dir))) {
    return { canceled: true, count: 0 }
  }
  const mode: FileConflictMode =
    conflictMode === 'overwrite' || conflictMode === 'skip' ? conflictMode : 'rename'
  let count = 0
  let skipped = 0
  const errors: string[] = []
  for (const file of files) {
    try {
      const name = safeFileName(file?.name)
      const target = join(dir, name)
      if (mode === 'skip' && await fileExists(target)) {
        skipped++
        continue
      }
      const finalPath = mode === 'rename' ? await uniqueFilePath(dir, name) : target
      await writeFile(finalPath, file.data)
      count++
    } catch (err) {
      errors.push(`${file?.name ?? 'unknown'}: ${(err as Error).message}`)
    }
  }
  return { canceled: false, path: dir, count, skipped, errors }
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
