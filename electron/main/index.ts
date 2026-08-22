import { app, BrowserWindow, dialog, ipcMain, type OpenDialogOptions } from 'electron'
import { join } from 'node:path'
import { readFileSync } from 'node:fs'
import { writeFile } from 'node:fs/promises'
import { scanSystemFonts, readSystemFont, localeToLanguageID } from './fonts'

const isDev = !app.isPackaged

let mainWindow: BrowserWindow | null = null
let windowMemoryEnabled = false

interface WindowState {
  width: number
  height: number
  maximized: boolean
  fullscreen: boolean
}

function windowStatePath() {
  return join(app.getPath('userData'), 'window-state.json')
}

function loadWindowState(): WindowState | null {
  try {
    return JSON.parse(readFileSync(windowStatePath(), 'utf8'))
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
    fullscreen: mainWindow.isFullScreen()
  }
  writeFile(windowStatePath(), JSON.stringify(state)).catch(() => {})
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
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false,
      contextIsolation: true,
      nodeIntegration: false
    }
  })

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

  if (isDev && process.env['VITE_DEV_SERVER_URL']) {
    mainWindow.loadURL(process.env['VITE_DEV_SERVER_URL'])
  } else {
    mainWindow.loadFile(join(__dirname, '../../dist/index.html'))
  }
}

app.whenReady().then(() => {
  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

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
})

ipcMain.handle('fonts:list', (_event, preferredLocale?: string) => {
  const locale = preferredLocale || app.getLocale()
  return scanSystemFonts(localeToLanguageID(locale))
})

ipcMain.handle('fonts:read', (_event, path: string) => {
  return readSystemFont(path)
})

ipcMain.handle('dialog:choose-folder', async (_event, defaultPath?: string) => {
  if (!mainWindow) return { canceled: true }
  const options: OpenDialogOptions = {
    title: '选择保存文件夹',
    properties: ['openDirectory', 'createDirectory']
  }
  if (defaultPath) options.defaultPath = defaultPath
  const result = await dialog.showOpenDialog(mainWindow, options)
  if (result.canceled || result.filePaths.length === 0) return { canceled: true }
  return { canceled: false, path: result.filePaths[0] }
})

ipcMain.handle('files:save-images', async (_event, dir: string, files: { name: string; data: Uint8Array }[]) => {
  for (const file of files) {
    await writeFile(join(dir, file.name), file.data)
  }
  return { canceled: false, path: dir, count: files.length }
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
