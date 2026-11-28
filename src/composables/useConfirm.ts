import { ref } from 'vue'

export type ConfirmTone = 'danger' | 'primary'

export interface ConfirmOptions {
  title: string
  message?: string
  confirmLabel?: string
  cancelLabel?: string
  tone?: ConfirmTone
}

interface ConfirmRequest extends ConfirmOptions {
  id: number
  resolve: (confirmed: boolean) => void
}

const current = ref<ConfirmRequest | null>(null)
let seq = 0

/**
 * 应用内确认框，替代原生 confirm()：样式跟随主题，不会阻塞渲染。
 * 同一时间只允许一个确认框，新请求会取消旧请求，避免 Promise 永远悬空。
 */
export function confirmAction(options: ConfirmOptions): Promise<boolean> {
  current.value?.resolve(false)
  const id = ++seq
  return new Promise(resolve => {
    current.value = { id, tone: 'danger', ...options, resolve }
  })
}

export function settleConfirm(confirmed: boolean) {
  const request = current.value
  if (!request) return
  current.value = null
  request.resolve(confirmed)
}

export function useConfirm() {
  return { request: current, settle: settleConfirm }
}
