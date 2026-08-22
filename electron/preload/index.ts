import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'

export type SystemFontInfo = {
  path: string
  name: string
  familyName: string
}

export type AppInfo = {
  version: string
  electron: string
  chrome: string
  node: string
  platform: string
}

export type ChooseFolderResult = {
  canceled: boolean
  path?: string
}

export type SaveFilesResult = {
  canceled: boolean
  path?: string
  count?: number
}

const api = {
  listSystemFonts: (preferredLocale?: string) =>
    ipcRenderer.invoke('fonts:list', preferredLocale) as Promise<SystemFontInfo[]>,
  readSystemFont: (path: string) =>
    ipcRenderer.invoke('fonts:read', path) as Promise<Uint8Array | null>,
  chooseFolder: (defaultPath?: string) =>
    ipcRenderer.invoke('dialog:choose-folder', defaultPath) as Promise<ChooseFolderResult>,
  saveFiles: (dir: string, files: { name: string; data: Uint8Array }[]) =>
    ipcRenderer.invoke('files:save-images', dir, files) as Promise<SaveFilesResult>,
  getAppInfo: () => ipcRenderer.invoke('app:getInfo') as Promise<AppInfo>,
  openDevTools: () => ipcRenderer.send('app:open-devtools'),
  minimizeWindow: () => ipcRenderer.send('window:minimize'),
  toggleMaximizeWindow: () => ipcRenderer.send('window:toggle-maximize'),
  closeWindow: () => ipcRenderer.send('window:close'),
  setWindowMemoryEnabled: (enabled: boolean) => ipcRenderer.send('window:set-memory-enabled', enabled),
  onMaximizedChange: (callback: (maximized: boolean) => void) => {
    const listener = (_e: IpcRendererEvent, maximized: boolean) => callback(maximized)
    ipcRenderer.on('window:maximized-changed', listener)
    return () => ipcRenderer.removeListener('window:maximized-changed', listener)
  }
}

contextBridge.exposeInMainWorld('electronAPI', api)

export type ElectronAPI = typeof api
