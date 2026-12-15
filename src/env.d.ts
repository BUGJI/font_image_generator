/// <reference types="vite/client" />

declare module '*.vue' {
  import type { DefineComponent } from 'vue'
  const component: DefineComponent<{}, {}, any>
  export default component
}

type SystemFontInfo = import('../electron/shared/ipc').SystemFontInfo
type AppInfo = import('../electron/shared/ipc').AppInfo
type ChooseFolderResult = import('../electron/shared/ipc').ChooseFolderResult
type SaveFilesResult = import('../electron/shared/ipc').SaveFilesResult
type SaveZipResult = import('../electron/shared/ipc').SaveZipResult
type BeginZipStreamResult = import('../electron/shared/ipc').BeginZipStreamResult
type AppendZipResult = import('../electron/shared/ipc').AppendZipResult

interface Window {
  electronAPI?: import('../electron/shared/ipc').ElectronAPI
}
