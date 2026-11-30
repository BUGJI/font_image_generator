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
  try {
    localStorage.setItem(key, value)
  } catch {
    /* 忽略配额或隐私模式错误 */
  }
}

export function removeStorage(key: string): void {
  try {
    localStorage.removeItem(key)
  } catch {
    /* 忽略存储不可用 */
  }
}
