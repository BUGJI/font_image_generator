// 主进程 / preload / 渲染进程共用的 IPC 类型定义

export interface SystemFontInfo {
  path: string
  name: string
  familyName: string
  styleName?: string
}

export interface AppInfo {
  version: string
  electron: string
  chrome: string
  node: string
  platform: string
}

export interface ChooseFolderResult {
  canceled: boolean
  path?: string
}

export type FileConflictMode = 'rename' | 'overwrite' | 'skip'

export interface SaveFilesResult {
  canceled: boolean
  path?: string
  count?: number
  skipped?: number
  errors?: string[]
}

export interface SaveZipResult {
  canceled: boolean
  path?: string
}

export interface ElectronAPI {
  listSystemFonts: (preferredLocale?: string) => Promise<SystemFontInfo[]>
  readSystemFont: (path: string) => Promise<Uint8Array | null>
  chooseFolder: (defaultPath?: string, title?: string) => Promise<ChooseFolderResult>
  saveFiles: (
    dir: string,
    files: { name: string; data: Uint8Array }[],
    conflictMode?: FileConflictMode
  ) => Promise<SaveFilesResult>
  saveZip: (name: string, data: Uint8Array) => Promise<SaveZipResult>
  getAppInfo: () => Promise<AppInfo>
  openDevTools: () => void
  minimizeWindow: () => void
  toggleMaximizeWindow: () => void
  closeWindow: () => void
  setWindowMemoryEnabled: (enabled: boolean) => void
  setExportProgress: (value: number, mode?: 'normal' | 'indeterminate') => void
  onMaximizedChange: (callback: (maximized: boolean) => void) => () => void
}
