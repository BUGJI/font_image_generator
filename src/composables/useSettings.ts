import { ref, watch } from 'vue'

export type ThemeMode = 'dark' | 'light' | 'last'

const THEME_MODE_KEY = 'themeMode'
const FILENAME_FORMAT_KEY = 'filenameFormat'
const WINDOW_MEMORY_KEY = 'windowMemory'
const REMEMBER_SAVE_LOCATION_KEY = 'rememberSaveLocation'
const LAST_SAVE_DIR_KEY = 'lastSaveDir'
const PREFER_APP_LANG_FONT_NAMES_KEY = 'preferAppLangFontNames'
export const DEFAULT_FILENAME_FORMAT = '{timestamp}.{text}.{ext}'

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

const themeMode = ref<ThemeMode>(loadThemeMode())
const filenameFormat = ref(loadFilenameFormat())
const windowMemory = ref(loadWindowMemory())
const rememberSaveLocation = ref(loadRememberSaveLocation())
const lastSaveDir = ref(loadLastSaveDir())
const preferAppLangForFontNames = ref(loadPreferAppLangFontNames())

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

export function useSettings() {
  return { themeMode, filenameFormat, windowMemory, rememberSaveLocation, lastSaveDir, preferAppLangForFontNames }
}
