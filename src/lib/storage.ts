// localStorage 在隐私模式、配额耗尽或存储被禁用时可能直接抛错。
// 所有读写都经过这里，保证设置、工作区和界面状态不会因为一次存储异常而崩溃。

export function readStorage(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

export function writeStorage(key: string, value: string): void {
  tryWriteStorage(key, value)
}

export type StorageWriteResult = { ok: true } | { ok: false; error: string }

/** 需要向用户反馈保存失败时使用：不抛错，返回具体错误 */
export function tryWriteStorage(key: string, value: string): StorageWriteResult {
  try {
    localStorage.setItem(key, value)
    return { ok: true }
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err)
    }
  }
}

export function removeStorage(key: string): void {
  try {
    localStorage.removeItem(key)
  } catch {
    /* 忽略存储不可用 */
  }
}
