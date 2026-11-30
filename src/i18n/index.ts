import { ref, watch } from 'vue'
import { readStorage, writeStorage } from '@/lib/storage'
import type { MessageKey, MessageRecord } from './types'
import zhCN from './locales/zh-CN'
import en from './locales/en'
import ko from './locales/ko'

export type { MessageKey, MessageRecord } from './types'

export type Locale = 'zh-CN' | 'en' | 'ko'

export const SUPPORTED_LOCALES: Locale[] = ['zh-CN', 'en', 'ko']

const messages: Record<Locale, MessageRecord> = {
  'zh-CN': zhCN,
  en,
  ko
}

const LOCALE_KEY = 'appLocale'

function systemLocale(): Locale {
  const lang = (navigator.language || '').toLowerCase()
  if (lang.startsWith('zh')) return 'zh-CN'
  if (lang.startsWith('ko')) return 'ko'
  return 'en'
}

function detectLocale(): Locale {
  const saved = readStorage(LOCALE_KEY) as Locale | null
  if (saved && SUPPORTED_LOCALES.includes(saved)) return saved
  return systemLocale()
}

const locale = ref<Locale>(detectLocale())

watch(
  locale,
  v => {
    writeStorage(LOCALE_KEY, v)
    document.documentElement.lang = v
    document.title = messages[v]['app.title']
  },
  { immediate: true }
)

export function t(key: MessageKey, params?: Record<string, string | number>): string {
  const dict = messages[locale.value]
  let str = dict[key] ?? messages.en[key] ?? key
  if (params) {
    for (const [k, val] of Object.entries(params)) {
      str = str.replace(new RegExp(`\\{${k}\\}`, 'g'), () => String(val))
    }
  }
  return str
}

/** 恢复为按系统语言自动选择的界面语言。 */
export function resetLocale() {
  locale.value = systemLocale()
}

export function useI18n() {
  return { t, locale, resetLocale }
}
