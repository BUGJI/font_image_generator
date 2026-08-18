/// <reference types="vite/client" />

declare module '*.vue' {
  import type { DefineComponent } from 'vue'
  const component: DefineComponent<{}, {}, any>
  export default component
}

interface SystemFontInfo {
  path: string
  name: string
}

interface AppInfo {
  version: string
  electron: string
  chrome: string
  node: string
  platform: string
}

interface SaveImagesResult {
  canceled: boolean
  path?: string
  count?: number
}

interface Window {
  electronAPI?: {
    listSystemFonts: () => Promise<SystemFontInfo[]>
    readSystemFont: (path: string) => Promise<Uint8Array | null>
    saveImages: (files: { name: string; data: Uint8Array }[]) => Promise<SaveImagesResult>
    getAppInfo: () => Promise<AppInfo>
    openDevTools: () => void
    minimizeWindow: () => void
    toggleMaximizeWindow: () => void
    closeWindow: () => void
    setWindowMemoryEnabled: (enabled: boolean) => void
    onMaximizedChange: (callback: (maximized: boolean) => void) => () => void
  }
}
