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

/** 单个字体文件的读取上限：主进程读取前用它拒绝超大文件，渲染进程用它生成提示 */
export const FONT_BYTE_LIMIT = 64 * 1024 * 1024

export type FontReadErrorCode =
  | 'not-allowed'
  | 'not-found'
  | 'permission'
  | 'too-large'
  | 'changed'
  | 'read-failed'

export interface FontReadFailure {
  ok: false
  code: FontReadErrorCode
  /** 本次使用的上限，让提示文案跟随配置而不是写死数值 */
  limitBytes?: number
  /** 文件实际大小（已知时） */
  sizeBytes?: number
}

export interface FontReadSuccess {
  ok: true
  data: Uint8Array
}

export type FontReadResult = FontReadSuccess | FontReadFailure

export interface ElectronAPI {
  listSystemFonts: (preferredLocale?: string) => Promise<SystemFontInfo[]>
  readSystemFont: (path: string) => Promise<FontReadResult>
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
