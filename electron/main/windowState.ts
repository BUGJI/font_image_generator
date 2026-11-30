import { app, type BrowserWindow } from 'electron'
import { join } from 'node:path'
import { readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'

export interface WindowState {
  width: number
  height: number
  maximized: boolean
  fullscreen: boolean
  enabled: boolean
}

let windowMemoryEnabled = false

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
    width: Math.min(10000, Math.max(900, width)),
    height: Math.min(10000, Math.max(640, height)),
    maximized: record.maximized === true,
    fullscreen: record.fullscreen === true,
    // 旧版本的状态文件没有 enabled 字段，当时只有开关打开才会写入，视为开启
    enabled: record.enabled !== false
  }
}

export function loadWindowState(): WindowState | null {
  try {
    const state = sanitizeWindowState(JSON.parse(readFileSync(windowStatePath(), 'utf8')))
    windowMemoryEnabled = state?.enabled === true
    return windowMemoryEnabled ? state : null
  } catch {
    return null
  }
}

export function saveWindowState(window: BrowserWindow | null) {
  if (!windowMemoryEnabled || !window) return
  const state: WindowState = {
    width: window.getBounds().width,
    height: window.getBounds().height,
    maximized: window.isMaximized(),
    fullscreen: window.isFullScreen(),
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

export function clearWindowState() {
  try {
    rmSync(windowStatePath(), { force: true })
  } catch {
    /* ignore */
  }
}

export function setWindowMemoryEnabled(enabled: boolean, window: BrowserWindow | null) {
  windowMemoryEnabled = !!enabled
  if (windowMemoryEnabled) saveWindowState(window)
  else clearWindowState()
}
