import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import type { ElectronAPI } from '../shared/ipc'

const api: ElectronAPI = {
  listSystemFonts: preferredLocale => ipcRenderer.invoke('fonts:list', preferredLocale),
  readSystemFont: (path, faceIndex) => ipcRenderer.invoke('fonts:read', path, faceIndex),
  chooseFolder: (defaultPath, title) => ipcRenderer.invoke('dialog:choose-folder', defaultPath, title),
  saveFiles: (dir, files, conflictMode) => ipcRenderer.invoke('files:save-images', dir, files, conflictMode),
  saveZip: (name, data) => ipcRenderer.invoke('dialog:save-zip', name, data),
  beginZipStream: name => ipcRenderer.invoke('zip:begin-stream', name),
  appendZipFiles: (id, files) => ipcRenderer.invoke('zip:append-files', id, files),
  finishZipStream: id => ipcRenderer.invoke('zip:finish-stream', id),
  abortZipStream: id => ipcRenderer.invoke('zip:abort-stream', id),
  saveWorkspaceBackup: (name, content) => ipcRenderer.invoke('workspace:save-backup', name, content),
  getAppInfo: () => ipcRenderer.invoke('app:getInfo'),
  openDevTools: () => ipcRenderer.send('app:open-devtools'),
  minimizeWindow: () => ipcRenderer.send('window:minimize'),
  toggleMaximizeWindow: () => ipcRenderer.send('window:toggle-maximize'),
  closeWindow: () => ipcRenderer.send('window:close'),
  setWindowMemoryEnabled: enabled => ipcRenderer.send('window:set-memory-enabled', enabled),
  setExportProgress: (value, mode) => ipcRenderer.send('app:export-progress', value, mode),
  onMaximizedChange: callback => {
    const listener = (_e: IpcRendererEvent, maximized: boolean) => callback(maximized)
    ipcRenderer.on('window:maximized-changed', listener)
    return () => ipcRenderer.removeListener('window:maximized-changed', listener)
  }
}

contextBridge.exposeInMainWorld('electronAPI', api)
