import { describe, expect, it } from 'vitest'
import type { MessageKey } from '../types'
import zhCN from '../locales/zh-CN'
import en from '../locales/en'
import ko from '../locales/ko'

const locales = { 'zh-CN': zhCN, en, ko }
const baseKeys = (Object.keys(zhCN) as MessageKey[]).sort()

function placeholders(value: string) {
  return Array.from(value.matchAll(/\{(\w+)\}/g), match => match[1]).sort()
}

describe('locale files', () => {
  it('keeps every locale in sync with the Chinese dictionary', () => {
    for (const [name, messages] of Object.entries(locales)) {
      expect(Object.keys(messages).sort(), `${name} keys`).toEqual(baseKeys)
    }
  })

  it('uses the same interpolation placeholders in every locale', () => {
    for (const [name, messages] of Object.entries(locales)) {
      for (const key of baseKeys) {
        expect(placeholders(messages[key]), `${name} ${key}`)
          .toEqual(placeholders(zhCN[key]))
      }
    }
  })
})
