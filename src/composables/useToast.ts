import { ref } from 'vue'

export type ToastTone = 'info' | 'success' | 'error' | 'warning'

export interface ToastAction {
  label: string
  handler: () => void
}

export interface ToastOptions {
  tone?: ToastTone
  duration?: number
  action?: ToastAction
}

export interface ToastItem {
  id: number
  message: string
  tone: ToastTone
  action?: ToastAction
}

export type ToastNotify = (message: string, options?: ToastOptions) => void

const DEFAULT_DURATION = 5000
const ACTION_DURATION = 8000
const MAX_TOASTS = 3

const toasts = ref<ToastItem[]>([])
const timers = new Map<number, ReturnType<typeof setTimeout>>()
let seq = 0

function clearTimer(id: number) {
  const timer = timers.get(id)
  if (timer) clearTimeout(timer)
  timers.delete(id)
}

export function dismissToast(id?: number) {
  if (id === undefined) {
    timers.forEach(timer => clearTimeout(timer))
    timers.clear()
    toasts.value = []
    return
  }
  clearTimer(id)
  toasts.value = toasts.value.filter(item => item.id !== id)
}

/** 撤销类操作开始后，旧 toast 上的「撤销」已经指向过期历史，统一清掉 */
export function dismissActionToasts() {
  const stale = toasts.value.filter(item => item.action)
  if (stale.length === 0) return
  stale.forEach(item => clearTimer(item.id))
  toasts.value = toasts.value.filter(item => !item.action)
}

export function showToast(message: string, options: ToastOptions = {}) {
  if (!message) return
  // 带撤销按钮的新提示出现时，旧的撤销按钮已经过期
  if (options.action) dismissActionToasts()
  // 最多保留三条，超出时移除最早的一条（连同它的定时器）
  if (toasts.value.length >= MAX_TOASTS) {
    const oldest = toasts.value[0]
    clearTimer(oldest.id)
    toasts.value = toasts.value.slice(1)
  }
  const id = ++seq
  const item: ToastItem = {
    id,
    message,
    tone: options.tone ?? 'info',
    action: options.action
  }
  toasts.value.push(item)
  const duration = options.duration ?? (options.action ? ACTION_DURATION : DEFAULT_DURATION)
  timers.set(id, setTimeout(() => {
    timers.delete(id)
    toasts.value = toasts.value.filter(toast => toast.id !== id)
  }, duration))
}

export function useToast() {
  return { toasts, dismiss: dismissToast, show: showToast }
}
