import { ref, watch } from 'vue'
import { DEFAULT_FILENAME_FORMAT, MAX_TEXT_LEN } from '@/lib/filename'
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

function clampNumber(value: unknown, min: number, max: number, fallback: number) {
  if (value === null || value === undefined || value === '') return fallback
  const n = Number(value)
  if (!Number.isFinite(n)) return fallback
  return Math.min(max, Math.max(min, n))
}

function loadThemeMode(): ThemeMode {
  const v = localStorage.getItem(THEME_MODE_KEY)
  if (v === 'dark' || v === 'light' || v === 'system') return v
  // 旧版的 'last'（以及没有保存模式时）表示上次实际显示的主题，
  // 迁移为明确的浅色/深色，避免升级后外观突然跟随系统。
  const applied = localStorage.getItem(APPLIED_THEME_KEY)
  if (applied === 'dark') return 'dark'
  if (applied === 'light') return 'light'
  return 'system'
}

function loadFilenameFormat(): string {
  return localStorage.getItem(FILENAME_FORMAT_KEY) || DEFAULT_FILENAME_FORMAT
}

function loadWindowMemory(): boolean {
  return localStorage.getItem(WINDOW_MEMORY_KEY) === '1'
}

function loadRememberSaveLocation(): boolean {
  return localStorage.getItem(REMEMBER_SAVE_LOCATION_KEY) === '1'
}

function loadLastSaveDir(): string {
  return localStorage.getItem(LAST_SAVE_DIR_KEY) || ''
}

function loadPreferAppLangFontNames(): boolean {
  return localStorage.getItem(PREFER_APP_LANG_FONT_NAMES_KEY) !== '0'
}

function loadDedupeMode(): DedupeMode {
  const v = localStorage.getItem(DEDUPE_MODE_KEY)
  if (v === 'strict' || v === 'ignoreCase' || v === 'none') return v
  return 'strict'
}

function loadSplitMode(): SplitMode {
  const v = localStorage.getItem(SPLIT_MODE_KEY)
  if (v === 'char' || v === 'word' || v === 'line') return v
  return 'char'
}

function loadIgnorePunctuation(): boolean {
  return localStorage.getItem(IGNORE_PUNCTUATION_KEY) === '1'
}

function loadPreviewInterval(): number {
  return clampNumber(localStorage.getItem(PREVIEW_INTERVAL_KEY), 0.5, 10, 1)
}

function defaultPreviewAutoplay(): boolean {
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    return !window.matchMedia('(prefers-reduced-motion: reduce)').matches
  }
  return true
}

function loadPreviewAutoplay(): boolean {
  const stored = localStorage.getItem(PREVIEW_AUTOPLAY_KEY)
  if (stored === '1' || stored === '0') return stored === '1'
  return defaultPreviewAutoplay()
}

function loadFileConflictMode(): FileConflictMode {
  const v = localStorage.getItem(FILE_CONFLICT_MODE_KEY)
  if (v === 'rename' || v === 'overwrite' || v === 'skip') return v
  return 'rename'
}

function loadFilenameTextMax(): number {
  return Math.round(clampNumber(localStorage.getItem(FILENAME_TEXT_MAX_KEY), 10, 120, MAX_TEXT_LEN))
}

function loadFilenameNumberPad(): number {
  return Math.round(clampNumber(localStorage.getItem(FILENAME_NUMBER_PAD_KEY), 1, 8, 8))
}

const themeMode = ref<ThemeMode>(loadThemeMode())
const filenameFormat = ref(loadFilenameFormat())
const windowMemory = ref(loadWindowMemory())
const rememberSaveLocation = ref(loadRememberSaveLocation())
const lastSaveDir = ref(loadLastSaveDir())
const preferAppLangForFontNames = ref(loadPreferAppLangFontNames())
const dedupeMode = ref<DedupeMode>(loadDedupeMode())
const splitMode = ref<SplitMode>(loadSplitMode())
const ignorePunctuation = ref(loadIgnorePunctuation())
const previewInterval = ref(loadPreviewInterval())
const previewAutoplay = ref(loadPreviewAutoplay())
const fileConflictMode = ref<FileConflictMode>(loadFileConflictMode())
const filenameTextMax = ref(loadFilenameTextMax())
const filenameNumberPad = ref(loadFilenameNumberPad())

watch(themeMode, v => {
  localStorage.setItem(THEME_MODE_KEY, v)
})

watch(filenameFormat, v => {
  localStorage.setItem(FILENAME_FORMAT_KEY, v)
})

watch(windowMemory, v => {
  localStorage.setItem(WINDOW_MEMORY_KEY, v ? '1' : '0')
})

watch(rememberSaveLocation, v => {
  localStorage.setItem(REMEMBER_SAVE_LOCATION_KEY, v ? '1' : '0')
})

watch(lastSaveDir, v => {
  localStorage.setItem(LAST_SAVE_DIR_KEY, v)
})

watch(preferAppLangForFontNames, v => {
  localStorage.setItem(PREFER_APP_LANG_FONT_NAMES_KEY, v ? '1' : '0')
})

watch(dedupeMode, v => {
  localStorage.setItem(DEDUPE_MODE_KEY, v)
})

watch(splitMode, v => {
  localStorage.setItem(SPLIT_MODE_KEY, v)
})

watch(ignorePunctuation, v => {
  localStorage.setItem(IGNORE_PUNCTUATION_KEY, v ? '1' : '0')
})

watch(previewInterval, v => {
  localStorage.setItem(PREVIEW_INTERVAL_KEY, String(v))
})

watch(previewAutoplay, v => {
  localStorage.setItem(PREVIEW_AUTOPLAY_KEY, v ? '1' : '0')
})

watch(fileConflictMode, v => {
  localStorage.setItem(FILE_CONFLICT_MODE_KEY, v)
})

watch(filenameTextMax, v => {
  localStorage.setItem(FILENAME_TEXT_MAX_KEY, String(v))
})

watch(filenameNumberPad, v => {
  localStorage.setItem(FILENAME_NUMBER_PAD_KEY, String(v))
})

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
  previewInterval.value = 1
  previewAutoplay.value = defaultPreviewAutoplay()
  fileConflictMode.value = 'rename'
  filenameTextMax.value = MAX_TEXT_LEN
  filenameNumberPad.value = 8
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
    filenameNumberPad
  }
}
