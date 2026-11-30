import type { MessageKey } from './locales/zh-CN'

export type { MessageKey }

/** 三种语言必须拥有完全相同的 key 集合，en / ko 的缺失会在编译期报错 */
export type MessageRecord = Record<MessageKey, string>
