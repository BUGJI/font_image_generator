// 标签文本度量：越界检查、字号自适应、自动宽度和对齐都走同一份结果，
// 避免每条路径各写一遍“宽度 + 行数”的循环。

import { measureTextMultiline } from './measure'

export interface TextMeasurement {
  /** 多行文本中最宽一行的宽度 */
  width: number
  /** 文本行数 */
  lines: number
}

export function measureTag(
  ctx: CanvasRenderingContext2D,
  tag: string,
  letterSpacing: number
): TextMeasurement {
  return {
    width: measureTextMultiline(ctx, tag, letterSpacing),
    lines: tag.split('\n').length
  }
}

export function measureTags(
  ctx: CanvasRenderingContext2D,
  tags: readonly string[],
  letterSpacing: number
): TextMeasurement[] {
  return tags.map(tag => measureTag(ctx, tag, letterSpacing))
}

export function maxMeasurement(measurements: readonly TextMeasurement[]) {
  let width = 0
  let lines = 1
  for (const item of measurements) {
    if (item.width > width) width = item.width
    if (item.lines > lines) lines = item.lines
  }
  return { width, lines }
}
