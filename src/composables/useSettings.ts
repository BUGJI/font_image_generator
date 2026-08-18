import { ref, watch } from 'vue'

export type ThemeMode = 'dark' | 'light' | 'last'

const THEME_MODE_KEY = 'themeMode'
const FILENAME_FORMAT_KEY = 'filenameFormat'
const WINDOW_MEMORY_KEY = 'windowMemory'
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

const themeMode = ref<ThemeMode>(loadThemeMode())
const filenameFormat = ref(loadFilenameFormat())
const windowMemory = ref(loadWindowMemory())

watch(themeMode, v => {
  localStorage.setItem(THEME_MODE_KEY, v)
})

watch(filenameFormat, v => {
  localStorage.setItem(FILENAME_FORMAT_KEY, v)
})

watch(windowMemory, v => {
  localStorage.setItem(WINDOW_MEMORY_KEY, v ? '1' : '0')
})

export function useSettings() {
  return { themeMode, filenameFormat, windowMemory }
}
