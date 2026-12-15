// 可变宽度标签的换行布局与虚拟滚动计算（纯函数，便于单测）。
// TagBoard 在大列表时按“行”虚拟化：先模拟 flex-wrap 的换行结果，再只渲染可视行及缓冲行。

export interface LayoutInput {
  text: string
}

export interface TagLayout {
  /** 每一行包含的标签下标 */
  rows: number[][]
  /** 每个标签所在的行号 */
  itemRow: number[]
}

export function layoutTags(
  items: LayoutInput[],
  innerWidth: number,
  measureWidth: (text: string) => number,
  gap = 6
): TagLayout {
  const rows: number[][] = []
  const itemRow: number[] = []
  const usable = Math.max(1, innerWidth)
  let current: number[] = []
  let currentWidth = 0

  items.forEach((item, index) => {
    const width = Math.max(0, measureWidth(item.text))
    const nextWidth = current.length === 0 ? width : currentWidth + gap + width
    if (current.length > 0 && nextWidth > usable) {
      rows.push(current)
      current = []
      currentWidth = 0
    }
    current.push(index)
    currentWidth = current.length === 1 ? width : currentWidth + gap + width
    itemRow.push(rows.length)
  })
  if (current.length > 0) rows.push(current)
  return { rows, itemRow }
}

export function visibleRowRange(
  scrollTop: number,
  viewportHeight: number,
  rowHeight: number,
  totalRows: number,
  overscan = 2
): { start: number; end: number } {
  if (totalRows <= 0 || rowHeight <= 0) return { start: 0, end: 0 }
  const first = Math.floor(Math.max(0, scrollTop) / rowHeight)
  const visibleCount = Math.ceil(Math.max(0, viewportHeight) / rowHeight)
  const start = Math.max(0, first - overscan)
  const end = Math.min(totalRows, first + visibleCount + overscan + 1)
  return { start, end }
}

/** 粗略估算标签宽度（CJK 约 1em，其余约 0.58em），只用于决定虚拟行分组 */
export function estimateTagWidth(text: string, fontSize = 13.76, extras = 22): number {
  let width = 0
  for (const ch of text) {
    const code = ch.codePointAt(0) ?? 0
    width += code >= 0x2e80 ? fontSize : fontSize * 0.58
  }
  return width + extras
}
