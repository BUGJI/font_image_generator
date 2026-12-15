import { afterAll, describe, expect, it, vi } from 'vitest'

const store = new Map<string, string>()
const localStorageStub = {
  getItem: (key: string) => (store.has(key) ? store.get(key)! : null),
  setItem: (key: string, value: string) => {
    store.set(key, String(value))
  },
  removeItem: (key: string) => {
    store.delete(key)
  }
}
vi.stubGlobal('localStorage', localStorageStub)
vi.stubGlobal('navigator', { language: 'en-US' })
vi.stubGlobal('document', {
  documentElement: { lang: '' },
  title: '',
  activeElement: null,
  body: { appendChild: () => {} },
  createElement: () => ({})
})
vi.stubGlobal('window', {
  localStorage: localStorageStub,
  matchMedia: () => ({
    matches: false,
    addEventListener: () => {},
    removeEventListener: () => {}
  })
})

afterAll(() => {
  vi.unstubAllGlobals()
})

const notify = vi.fn()

async function createTags(initialTags: string[]) {
  const mod = await import('../../composables/useSplitterTags')
  return mod.useSplitterTags({ initialTags, notify })
}

function dropEvent(from: number): DragEvent {
  return {
    preventDefault: () => {},
    dataTransfer: { getData: () => String(from) }
  } as unknown as DragEvent
}

describe('splitter tags history integration', () => {
  it('supports continuous undo/redo and discards redo after a new branch', async () => {
    const api = await createTags(['A', 'B', 'C'])
    api.toggleSelection(1)
    api.deleteSelectedTags()
    expect(api.tagTexts.value).toEqual(['A', 'C'])

    api.undo()
    expect(api.tagTexts.value).toEqual(['A', 'B', 'C'])
    api.redo()
    expect(api.tagTexts.value).toEqual(['A', 'C'])
    api.undo()
    expect(api.tagTexts.value).toEqual(['A', 'B', 'C'])

    api.text.value = 'D'
    api.addSplitTag()
    expect(api.tagTexts.value).toEqual(['A', 'B', 'C', 'D'])
    expect(api.canRedo.value).toBe(false)
    api.redo()
    expect(api.tagTexts.value).toEqual(['A', 'B', 'C', 'D'])
  })

  it('handles batch split, clear, sorting, rename, deletion and restores selection', async () => {
    const lines = Array.from({ length: 250 }, (_, index) => `line-${index}`)
    const splitApi = await createTags([])
    splitApi.text.value = lines.join('\n')
    const splitPending = splitApi.splitBy('line')
    const { settleConfirm } = await import('../../composables/useConfirm')
    settleConfirm(true)
    await splitPending
    expect(splitApi.tagTexts.value).toHaveLength(250)
    splitApi.undo()
    expect(splitApi.tagTexts.value).toHaveLength(0)
    splitApi.redo()
    expect(splitApi.tagTexts.value).toHaveLength(250)

    const api = await createTags(['A', 'B', 'C', 'D'])
    api.toggleSelection(0)
    api.toggleSelection(2)
    api.deleteSelectedTags()
    expect(api.tagTexts.value).toEqual(['B', 'D'])
    api.undo()
    expect(api.tagTexts.value).toEqual(['A', 'B', 'C', 'D'])
    expect(Array.from(api.selectedIndices).sort((a, b) => a - b)).toEqual([0, 2])

    api.onDrop(2, dropEvent(0))
    expect(api.tagTexts.value).toEqual(['B', 'C', 'A', 'D'])
    api.undo()
    expect(api.tagTexts.value).toEqual(['A', 'B', 'C', 'D'])

    const originalRef = api.items.value[0]
    api.startEdit(0)
    api.editValue.value = 'Alpha'
    api.saveEdit()
    expect(api.tagTexts.value[0]).toBe('Alpha')
    // 历史记录保存的是不可变副本，原对象不会被后续编辑污染
    expect(originalRef.text).toBe('A')
    api.undo()
    expect(api.tagTexts.value[0]).toBe('A')

    const clearPending = api.clearAllTags()
    settleConfirm(true)
    await clearPending
    expect(api.tagTexts.value).toEqual([])
    api.undo()
    expect(api.tagTexts.value).toEqual(['A', 'B', 'C', 'D'])
  })

  it('keeps history bounded and fast for 10,000 tags', async () => {
    const tags = Array.from({ length: 10000 }, (_, index) => `Tag ${index}`)
    const started = performance.now()
    const api = await createTags(tags)
    for (let i = 0; i < 60; i++) {
      api.onDrop(1, dropEvent(0))
    }
    const elapsed = performance.now() - started

    expect(api.items.value).toHaveLength(10000)
    expect(api.canUndo.value).toBe(true)
    // 50 条上限下，增量 move 命令只占几 KB，而不是 50 份 10k 标签全量快照
    expect(api.historyMemoryBytes.value).toBeLessThan(64 * 1024)
    expect(elapsed).toBeLessThan(3000)

    for (let i = 0; i < 50; i++) api.undo()
    expect(api.canUndo.value).toBe(false)
    expect(api.items.value).toHaveLength(10000)
  })
})
