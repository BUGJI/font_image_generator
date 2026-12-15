import { ref, watch, type Ref } from 'vue'
import { DEFAULT_FILENAME_FORMAT, MAX_TEXT_LEN } from '@/lib/filename'
import { clampNumber } from '@/lib/validate'
import { readStorage, writeStorage } from '@/lib/storage'
import type { DedupeMode, SplitMode } from '@/lib/split'
import type { FileConflictMode } from '../../electron/shared/ipc'

export type ThemeMode = 'dark' | 'light' | 'system'

const THEME_MODE_KEY = 'themeMode'
const APPLIED_THEME_KEY = 'theme'
const FILENAME_FORMAT_KEY = 'filenameFormat'
const WINDOW_MEMORY_KEY = 'windowMemory'
const REMEMBER_SAVE_LOCATION_KEY = 'rememberSaveLocation'
const LAST_SAVE_DIR_KEY = 'lastSaveDir'
const PREFER_APP_LANG_FONT_NAMES_KEY = 'preferAppLangFontNames'
const DEDUPE_MODE_KEY = 'dedupeMode'
const SPLIT_MODE_KEY = 'splitMode'
const IGNORE_PUNCTUATION_KEY = 'splitIgnorePunctuation'
const PREVIEW_INTERVAL_KEY = 'previewInterval'
const PREVIEW_AUTOPLAY_KEY = 'previewAutoplay'
const FILE_CONFLICT_MODE_KEY = 'fileConflictMode'
const FILENAME_TEXT_MAX_KEY = 'filenameTextMax'
const FILENAME_NUMBER_PAD_KEY = 'filenameNumberPad'
const IGNORE_PIXEL_BUDGET_KEY = 'ignorePixelBudget'

function loadThemeMode(): ThemeMode {
  const value = readStorage(THEME_MODE_KEY)
  if (value === 'dark' || value === 'light' || value === 'system') return value
  // 旧版的 'last'（以及没有保存模式时）表示上次实际显示的主题，
  // 迁移为明确的浅色/深色，避免升级后外观突然跟随系统。
  const applied = readStorage(APPLIED_THEME_KEY)
  if (applied === 'dark') return 'dark'
  if (applied === 'light') return 'light'
  return 'system'
}

function loadString(key: string, fallback: string) {
  return readStorage(key) || fallback
}

function loadBoolean(key: string, fallback: boolean) {
  const value = readStorage(key)
  if (value === null) return fallback
  return value === '1'
}

function loadEnum<T extends string>(key: string, allowed: readonly T[], fallback: T): T {
  const value = readStorage(key)
  return allowed.includes(value as T) ? value as T : fallback
}

function loadNumber(key: string, min: number, max: number, fallback: number, integer = false) {
  const value = clampNumber(readStorage(key), min, max, fallback)
  return integer ? Math.round(value) : value
}

function defaultPreviewAutoplay(): boolean {
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    return !window.matchMedia('(prefers-reduced-motion: reduce)').matches
  }
  return true
}

/** 创建会写回 localStorage 的设置项，读写异常统一由 storage helper 兜底 */
function persistedRef<T>(
  key: string,
  initial: T,
  serialize: (value: T) => string = String
): Ref<T> {
  const state = ref(initial) as Ref<T>
  watch(state, value => writeStorage(key, serialize(value)))
  return state
}

const themeMode = persistedRef<ThemeMode>(THEME_MODE_KEY, loadThemeMode(), value => value)
const filenameFormat = persistedRef(
  FILENAME_FORMAT_KEY,
  loadString(FILENAME_FORMAT_KEY, DEFAULT_FILENAME_FORMAT)
)
const windowMemory = persistedRef(
  WINDOW_MEMORY_KEY,
  loadBoolean(WINDOW_MEMORY_KEY, false),
  value => (value ? '1' : '0')
)
const rememberSaveLocation = persistedRef(
  REMEMBER_SAVE_LOCATION_KEY,
  loadBoolean(REMEMBER_SAVE_LOCATION_KEY, false),
  value => (value ? '1' : '0')
)
const lastSaveDir = persistedRef(LAST_SAVE_DIR_KEY, loadString(LAST_SAVE_DIR_KEY, ''))
const preferAppLangForFontNames = persistedRef(
  PREFER_APP_LANG_FONT_NAMES_KEY,
  loadBoolean(PREFER_APP_LANG_FONT_NAMES_KEY, true),
  value => (value ? '1' : '0')
)
const dedupeMode = persistedRef<DedupeMode>(
  DEDUPE_MODE_KEY,
  loadEnum<DedupeMode>(DEDUPE_MODE_KEY, ['strict', 'ignoreCase', 'none'], 'strict'),
  value => value
)
const splitMode = persistedRef<SplitMode>(
  SPLIT_MODE_KEY,
  loadEnum<SplitMode>(SPLIT_MODE_KEY, ['char', 'word', 'line'], 'char'),
  value => value
)
const ignorePunctuation = persistedRef(
  IGNORE_PUNCTUATION_KEY,
  loadBoolean(IGNORE_PUNCTUATION_KEY, false),
  value => (value ? '1' : '0')
)
const previewInterval = persistedRef(
  PREVIEW_INTERVAL_KEY,
  loadNumber(PREVIEW_INTERVAL_KEY, 0.5, 10, 2)
)
const previewAutoplay = persistedRef(
  PREVIEW_AUTOPLAY_KEY,
  loadBoolean(PREVIEW_AUTOPLAY_KEY, defaultPreviewAutoplay()),
  value => (value ? '1' : '0')
)
const fileConflictMode = persistedRef<FileConflictMode>(
  FILE_CONFLICT_MODE_KEY,
  loadEnum<FileConflictMode>(FILE_CONFLICT_MODE_KEY, ['rename', 'overwrite', 'skip'], 'rename'),
  value => value
)
const filenameTextMax = persistedRef(
  FILENAME_TEXT_MAX_KEY,
  loadNumber(FILENAME_TEXT_MAX_KEY, 10, 120, MAX_TEXT_LEN, true)
)
const filenameNumberPad = persistedRef(
  FILENAME_NUMBER_PAD_KEY,
  loadNumber(FILENAME_NUMBER_PAD_KEY, 1, 8, 8, true)
)
// 关闭画布总像素限制与导出规模提示（大画布用户显式选择后生效）
const ignorePixelBudget = persistedRef(
  IGNORE_PIXEL_BUDGET_KEY,
  loadBoolean(IGNORE_PIXEL_BUDGET_KEY, false),
  value => (value ? '1' : '0')
)

/** 恢复设置默认值；不会重置当前工作区里的文本、字体或画布。 */
export function resetSettings() {
  themeMode.value = 'system'
  filenameFormat.value = DEFAULT_FILENAME_FORMAT
  windowMemory.value = false
  rememberSaveLocation.value = false
  lastSaveDir.value = ''
  preferAppLangForFontNames.value = true
  dedupeMode.value = 'strict'
  splitMode.value = 'char'
  ignorePunctuation.value = false
  previewInterval.value = 2
  previewAutoplay.value = defaultPreviewAutoplay()
  fileConflictMode.value = 'rename'
  filenameTextMax.value = MAX_TEXT_LEN
  filenameNumberPad.value = 8
  ignorePixelBudget.value = false
}

export function useSettings() {
  return {
    themeMode,
    filenameFormat,
    windowMemory,
    rememberSaveLocation,
    lastSaveDir,
    preferAppLangForFontNames,
    dedupeMode,
    splitMode,
    ignorePunctuation,
    previewInterval,
    previewAutoplay,
    fileConflictMode,
    filenameTextMax,
    filenameNumberPad,
    ignorePixelBudget
  }
}
