import { describe, expect, it } from 'vitest'
import {
  applyTagCommand,
  createHistoryEntry,
  estimateEntryBytes,
  historyBytes,
  trimHistory,
  type HistoryState,
  type TagCommand,
  type TagItem
} from '../tagHistory'

const state = (): HistoryState => ({ selected: [], current: 0, text: '' })
const item = (id: string, text: string): TagItem => ({ id, text })
const base = [item('1', 'A'), item('2', 'B'), item('3', 'C')]

function roundTrip(items: TagItem[], command: TagCommand) {
  const after = applyTagCommand(items, command, 'redo')
  const restored = applyTagCommand(after, command, 'undo')
  return { after, restored }
}

describe('tag history commands', () => {
  it('adds and removes appended items', () => {
    const added = [item('4', 'D'), item('5', 'E')]
    const { after, restored } = roundTrip(base, { kind: 'add', start: 3, items: added })
    expect(after.map(t => t.text)).toEqual(['A', 'B', 'C', 'D', 'E'])
    expect(restored).toEqual(base)
  })

  it('removes multiple non-contiguous items and restores order', () => {
    const entries = [
      { index: 1, item: base[1] },
      { index: 3, item: item('4', 'D') }
    ]
    const source = [...base, item('4', 'D')]
    const { after, restored } = roundTrip(source, { kind: 'remove', entries })
    expect(after.map(t => t.text)).toEqual(['A', 'C'])
    expect(restored.map(t => t.text)).toEqual(['A', 'B', 'C', 'D'])
  })

  it('renames without mutating historical item objects', () => {
    const before = base[0]
    const after = item('1', 'Alpha')
    const result = roundTrip(base, { kind: 'rename', index: 0, before, after })
    expect(result.after[0]).toEqual(after)
    expect(result.restored[0].text).toBe('A')
    // 原数组与历史对象未被污染
    expect(base[0].text).toBe('A')
    expect(before.text).toBe('A')
  })

  it('moves and restores item positions', () => {
    const { after, restored } = roundTrip(base, { kind: 'move', from: 0, to: 2 })
    expect(after.map(t => t.text)).toEqual(['B', 'C', 'A'])
    expect(restored).toEqual(base)
  })

  it('clears and restores all items', () => {
    const { after, restored } = roundTrip(base, { kind: 'clear', items: base })
    expect(after).toEqual([])
    expect(restored).toEqual(base)
  })
})

describe('tag history memory budget', () => {
  it('trims by count limit', () => {
    const entries = Array.from({ length: 5 }, () =>
      createHistoryEntry({ kind: 'move', from: 0, to: 1 }, state(), state())
    )
    expect(trimHistory(entries, 3, Number.MAX_SAFE_INTEGER)).toHaveLength(3)
  })

  it('trims oldest entries when byte budget is exceeded but keeps at least one', () => {
    const big = Array.from({ length: 10 }, (_, i) => item(String(i), 'x'.repeat(500)))
    const entries = Array.from({ length: 10 }, () =>
      createHistoryEntry({ kind: 'add', start: 0, items: big }, state(), state())
    )
    const perEntry = estimateEntryBytes({ kind: 'add', start: 0, items: big }, state(), state())
    expect(perEntry).toBeGreaterThan(5000)
    const trimmed = trimHistory(entries, 50, perEntry * 3)
    expect(trimmed.length).toBeGreaterThanOrEqual(1)
    expect(trimmed.length).toBeLessThanOrEqual(3)
    expect(historyBytes(trimmed)).toBeLessThanOrEqual(perEntry * 3)
    const tiny = trimHistory(entries.slice(0, 1), 50, 1)
    expect(tiny).toHaveLength(1)
  })

  it('estimates incremental entries far smaller than full snapshots for moves', () => {
    const move = createHistoryEntry({ kind: 'move', from: 1, to: 2 }, state(), state())
    expect(move.bytes).toBeLessThan(300)
  })
})
