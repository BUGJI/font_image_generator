import { ref, watch } from 'vue'
import { DEFAULT_FILENAME_FORMAT, MAX_TEXT_LEN } from '@/lib/filename'
import type { DedupeMode, SplitMode } from '@/lib/split'
import type { FileConflictMode } from '../../electron/shared/ipc'

export type ThemeMode = 'dark' | 'light' | 'last'

const THEME_MODE_KEY = 'themeMode'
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
  if (v === 'dark' || v === 'light' || v === 'last') return v
  return 'last'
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

function loadPreviewAutoplay(): boolean {
  const stored = localStorage.getItem(PREVIEW_AUTOPLAY_KEY)
  if (stored === '1' || stored === '0') return stored === '1'
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    return !window.matchMedia('(prefers-reduced-motion: reduce)').matches
  }
  return true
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
