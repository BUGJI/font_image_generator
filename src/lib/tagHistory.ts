// 标签历史记录：普通操作使用增量命令而不是完整快照，并按条目数 + 估算字节预算裁剪。
// 标签对象按不可变对象共享引用，重命名时创建新对象，避免污染历史记录。

export interface TagItem {
  id: string
  text: string
}

export interface HistoryState {
  selected: number[]
  current: number
  text: string
}

export type TagCommand =
  | { kind: 'add'; start: number; items: TagItem[] }
  | { kind: 'remove'; entries: Array<{ index: number; item: TagItem }> }
  | { kind: 'rename'; index: number; before: TagItem; after: TagItem }
  | { kind: 'move'; from: number; to: number }
  | { kind: 'clear'; items: TagItem[] }

export interface HistoryEntry {
  command: TagCommand
  before: HistoryState
  after: HistoryState
  bytes: number
}

export function createHistoryEntry(
  command: TagCommand,
  before: HistoryState,
  after: HistoryState
): HistoryEntry {
  return { command, before, after, bytes: estimateEntryBytes(command, before, after) }
}

function itemBytes(item: TagItem) {
  return 48 + item.text.length * 2 + item.id.length * 2
}

function stateBytes(state: HistoryState) {
  return 32 + state.selected.length * 8 + state.text.length * 2
}

export function estimateEntryBytes(
  command: TagCommand,
  before: HistoryState,
  after: HistoryState
): number {
  let bytes = 48 + stateBytes(before) + stateBytes(after)
  switch (command.kind) {
    case 'add':
    case 'clear':
      bytes += command.items.length * 16
      for (const item of command.items) bytes += itemBytes(item)
      break
    case 'remove':
      bytes += command.entries.length * 16
      for (const entry of command.entries) bytes += itemBytes(entry.item)
      break
    case 'rename':
      bytes += 32 + (command.before.text.length + command.after.text.length) * 2
      break
    case 'move':
      bytes += 16
      break
  }
  return bytes
}

function moveItem(items: TagItem[], from: number, to: number): TagItem[] {
  if (from === to || from < 0 || to < 0 || from >= items.length || to >= items.length) return items
  const next = items.slice()
  const [moved] = next.splice(from, 1)
  next.splice(to, 0, moved)
  return next
}

/** 返回应用命令后的新数组；不修改传入数组与其中的标签对象 */
export function applyTagCommand(
  items: TagItem[],
  command: TagCommand,
  direction: 'undo' | 'redo'
): TagItem[] {
  switch (command.kind) {
    case 'add': {
      if (direction === 'redo') {
        const next = items.slice()
        next.splice(command.start, 0, ...command.items)
        return next
      }
      const next = items.slice()
      next.splice(command.start, command.items.length)
      return next
    }
    case 'remove': {
      if (direction === 'redo') {
        const next = items.slice()
        const indices = command.entries.map(entry => entry.index).sort((a, b) => b - a)
        for (const index of indices) next.splice(index, 1)
        return next
      }
      const next = items.slice()
      const ascending = command.entries.slice().sort((a, b) => a.index - b.index)
      for (const entry of ascending) next.splice(entry.index, 0, entry.item)
      return next
    }
    case 'rename': {
      const target = direction === 'undo' ? command.before : command.after
      if (command.index < 0 || command.index >= items.length) return items
      const next = items.slice()
      // 保持 id 不变，只替换为新的不可变对象
      next[command.index] = { id: items[command.index].id, text: target.text }
      return next
    }
    case 'move':
      return direction === 'undo'
        ? moveItem(items, command.to, command.from)
        : moveItem(items, command.from, command.to)
    case 'clear':
      return direction === 'undo' ? command.items.slice() : []
  }
}

/** 按条目数和估算内存预算裁剪最旧的历史；返回被保留的数组 */
export function trimHistory(
  entries: HistoryEntry[],
  countLimit: number,
  byteBudget: number
): HistoryEntry[] {
  let total = entries.reduce((sum, entry) => sum + entry.bytes, 0)
  let start = 0
  while (entries.length - start > countLimit || (total > byteBudget && entries.length - start > 1)) {
    total -= entries[start].bytes
    start++
  }
  return start === 0 ? entries : entries.slice(start)
}

export function historyBytes(entries: HistoryEntry[]): number {
  return entries.reduce((sum, entry) => sum + entry.bytes, 0)
}
