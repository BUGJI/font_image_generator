/// <reference types="vite/client" />

declare module '*.vue' {
  import type { DefineComponent } from 'vue'
  const component: DefineComponent<{}, {}, any>
  export default component
}

interface SystemFontInfo {
  path: string
  name: string
  familyName: string
}

interface AppInfo {
  version: string
  electron: string
  chrome: string
  node: string
  platform: string
}

interface ChooseFolderResult {
  canceled: boolean
  path?: string
}

interface SaveFilesResult {
  canceled: boolean
  path?: string
  count?: number
}

interface Window {
  electronAPI?: {
    listSystemFonts: (preferredLocale?: string) => Promise<SystemFontInfo[]>
    readSystemFont: (path: string) => Promise<Uint8Array | null>
    chooseFolder: (defaultPath?: string) => Promise<ChooseFolderResult>
    saveFiles: (dir: string, files: { name: string; data: Uint8Array }[]) => Promise<SaveFilesResult>
    getAppInfo: () => Promise<AppInfo>
    openDevTools: () => void
    minimizeWindow: () => void
    toggleMaximizeWindow: () => void
    closeWindow: () => void
    setWindowMemoryEnabled: (enabled: boolean) => void
    onMaximizedChange: (callback: (maximized: boolean) => void) => () => void
  }
}
