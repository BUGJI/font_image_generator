// 数值与枚举的兜底校验：读存档、读设置和 UI 输入共用同一套规则，
// 避免每个模块各写一份 clamp 导致边界值不一致。

/** 把未知输入转成有限数字并限制在 [min, max]；空值或非数字返回 fallback */
export function clampNumber(value: unknown, min: number, max: number, fallback: number) {
  if (value === null || value === undefined || value === '') return fallback
  const n = Number(value)
  if (!Number.isFinite(n)) return fallback
  return Math.min(max, Math.max(min, n))
}

/** 同 clampNumber，但结果四舍五入为整数 */
export function clampInteger(value: unknown, min: number, max: number, fallback: number) {
  return Math.round(clampNumber(value, min, max, fallback))
}

/** 只接受白名单里的字符串，否则返回 fallback */
export function pickEnum<T extends string>(
  value: unknown,
  allowed: readonly T[],
  fallback: T
): T {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value)
    ? value as T
    : fallback
}
