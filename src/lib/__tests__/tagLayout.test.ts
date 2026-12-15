import { describe, expect, it } from 'vitest'
import { estimateTagWidth, layoutTags, visibleRowRange } from '../tagLayout'

describe('tag layout', () => {
  it('wraps variable-width tags like flex-wrap', () => {
    const items = [{ text: 'aa' }, { text: 'bb' }, { text: 'cc' }]
    const width = () => 40
    // 40 + 6 + 40 = 86 ≤ 90，第三个放不下后换行
    const layout = layoutTags(items, 90, width)
    expect(layout.rows).toEqual([[0, 1], [2]])
    expect(layout.itemRow).toEqual([0, 0, 1])
  })

  it('keeps a very wide single tag on its own row without looping', () => {
    const layout = layoutTags([{ text: 'wide' }, { text: 'a' }], 50, text => text.length * 60)
    expect(layout.rows).toEqual([[0], [1]])
  })

  it('handles an empty list', () => {
    expect(layoutTags([], 100, () => 10)).toEqual({ rows: [], itemRow: [] })
  })

  it('returns only visible rows plus overscan buffers', () => {
    expect(visibleRowRange(0, 340, 34, 100, 2)).toEqual({ start: 0, end: 13 })
    expect(visibleRowRange(34 * 50, 340, 34, 100, 2)).toEqual({ start: 48, end: 63 })
    expect(visibleRowRange(0, 340, 34, 3, 2)).toEqual({ start: 0, end: 3 })
    expect(visibleRowRange(-100, 0, 34, 0, 2)).toEqual({ start: 0, end: 0 })
  })

  it('estimates wider widths for CJK text', () => {
    expect(estimateTagWidth('字体生成')).toBeGreaterThan(estimateTagWidth('abcd'))
  })

  it('keeps rendered rows and tags bounded for 1,000 / 5,000 / 10,000 item lists', () => {
    for (const count of [1000, 5000, 10000]) {
      const items = Array.from({ length: count }, (_, index) => ({ text: `tag-${index}` }))
      const started = performance.now()
      const layout = layoutTags(items, 600, estimateTagWidth)
      const elapsed = performance.now() - started

      expect(layout.itemRow).toHaveLength(count)
      expect(layout.rows.flat()).toHaveLength(count)
      expect(new Set(layout.rows.flat()).size).toBe(count)

      const range = visibleRowRange(0, 420, 34, layout.rows.length, 2)
      const visibleRows = range.end - range.start
      const visibleTags = layout.rows
        .slice(range.start, range.end)
        .reduce((sum, row) => sum + row.length, 0)
      // DOM 节点数只取决于可视区域，不随总标签数线性增长
      expect(visibleRows).toBeLessThanOrEqual(18)
      expect(visibleTags).toBeLessThan(400)
      expect(elapsed).toBeLessThan(2000)

      const middle = visibleRowRange(34 * Math.floor(layout.rows.length / 2), 420, 34, layout.rows.length, 2)
      expect(middle.start).toBeGreaterThan(0)
      expect(middle.end - middle.start).toBeLessThanOrEqual(18)
    }
  })
})
