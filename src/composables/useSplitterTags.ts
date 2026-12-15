import { computed, reactive, ref, watch } from 'vue'
import { useI18n } from '@/i18n'
import { useSettings } from '@/composables/useSettings'
import { confirmAction } from '@/composables/useConfirm'
import { dismissActionToasts, type ToastNotify } from '@/composables/useToast'
import {
  isDuplicateText,
  partitionNewTexts,
  splitText,
  type SplitMode
} from '@/lib/split'
import {
  applyTagCommand,
  createHistoryEntry,
  historyBytes,
  trimHistory,
  type HistoryEntry,
  type HistoryState,
  type TagCommand,
  type TagItem
} from '@/lib/tagHistory'

const HISTORY_LIMIT = 50
// 历史记录总内存预算，避免 10k 标签连续操作时历史无限膨胀
const HISTORY_BYTE_BUDGET = 8 * 1024 * 1024
const LARGE_SPLIT_THRESHOLD = 200
// 首次使用时可一键载入的示例，长度控制在默认画布里不会溢出
const SAMPLE_TEXTS = ['Hello', '字体生成', 'OpenCode', 'Aa Bb', '设计 26']
let tagIdSeq = 0

interface SplitterTagsParams {
  initialTags?: unknown
  notify: ToastNotify
  onChange?: () => void
}

function createTag(text: string): TagItem {
  tagIdSeq += 1
  return { id: `tag-${Date.now().toString(36)}-${tagIdSeq}`, text }
}

export function useSplitterTags(params: SplitterTagsParams) {
  const { t, locale } = useI18n()
  const { dedupeMode, splitMode, ignorePunctuation } = useSettings()

  const text = ref('')
  const items = ref<TagItem[]>([])
  const selectedIndices = reactive(new Set<number>())
  let lastSelectedIndex = -1
  const currentCharIndex = ref(0)

  const isEditing = ref(false)
  const editingIndex = ref(-1)
  const editValue = ref('')
  const draggingIndex = ref<number | null>(null)
  const dropIndex = ref<number | null>(null)
  // 「全部 / 仅选中」显式控制导出范围，避免选中标签只用于预览时误改导出结果
  const exportScope = ref<'all' | 'selected'>('all')

  // 选择被清空后自动回到「全部」，避免导出范围停在空集合上
  watch(() => selectedIndices.size, size => {
    if (size === 0) exportScope.value = 'all'
  })

  const undoStack = ref<HistoryEntry[]>([])
  const redoStack = ref<HistoryEntry[]>([])
  const canUndo = computed(() => undoStack.value.length > 0)
  const canRedo = computed(() => redoStack.value.length > 0)
  const historyMemoryBytes = computed(() =>
    historyBytes(undoStack.value) + historyBytes(redoStack.value)
  )

  if (Array.isArray(params.initialTags)) {
    const restored = params.initialTags.filter(
      (tag): tag is string => typeof tag === 'string' && tag.trim().length > 0
    )
    // 工作区中的重复文本原样保留；去重只影响后续新增
    items.value = restored.map(createTag)
  }

  const tagTexts = computed(() => items.value.map(item => item.text))

  const tagItems = computed(() => items.value.map((item, index) => ({
    id: item.id,
    tag: item.text,
    index,
    selected: selectedIndices.has(index)
  })))

  function captureState(): HistoryState {
    return {
      selected: Array.from(selectedIndices).sort((a, b) => a - b),
      current: currentCharIndex.value,
      text: text.value
    }
  }

  function restoreState(state: HistoryState) {
    selectedIndices.clear()
    state.selected
      .filter(index => index >= 0 && index < items.value.length)
      .forEach(index => selectedIndices.add(index))
    lastSelectedIndex = -1
    currentCharIndex.value = Math.min(
      Math.max(0, state.current),
      Math.max(0, items.value.length - 1)
    )
    text.value = state.text
    isEditing.value = false
    editingIndex.value = -1
  }

  function record(command: TagCommand, before: HistoryState) {
    // 历史一旦变化，之前 toast 上的「撤销」就不再指向那次操作
    dismissActionToasts()
    const entry = createHistoryEntry(command, before, captureState())
    undoStack.value = trimHistory(
      [...undoStack.value, entry],
      HISTORY_LIMIT,
      HISTORY_BYTE_BUDGET
    )
    redoStack.value = []
  }

  function undo() {
    const previous = undoStack.value[undoStack.value.length - 1]
    if (!previous) return
    dismissActionToasts()
    undoStack.value = undoStack.value.slice(0, -1)
    redoStack.value = [...redoStack.value, previous]
    items.value = applyTagCommand(items.value, previous.command, 'undo')
    restoreState(previous.before)
    params.onChange?.()
    params.notify(t('status.undone'), { tone: 'info' })
  }

  function redo() {
    const next = redoStack.value[redoStack.value.length - 1]
    if (!next) return
    dismissActionToasts()
    redoStack.value = redoStack.value.slice(0, -1)
    undoStack.value = trimHistory(
      [...undoStack.value, next],
      HISTORY_LIMIT,
      HISTORY_BYTE_BUDGET
    )
    items.value = applyTagCommand(items.value, next.command, 'redo')
    restoreState(next.after)
    params.onChange?.()
    params.notify(t('status.redone'), { tone: 'info' })
  }

  function notifyUndo(message: string) {
    params.notify(message, {
      tone: 'info',
      action: { label: t('common.undo'), handler: () => undo() }
    })
  }

  function addSampleTags() {
    const { newTags } = partitionNewTexts(
      SAMPLE_TEXTS,
      tagTexts.value,
      dedupeMode.value,
      locale.value
    )
    if (newTags.length === 0) {
      params.notify(t('status.allTextsExist'), { tone: 'error' })
      return
    }
    const before = captureState()
    const start = items.value.length
    const added = newTags.map(createTag)
    selectedIndices.clear()
    lastSelectedIndex = -1
    items.value.push(...added)
    record({ kind: 'add', start, items: added }, before)
    params.onChange?.()
    notifyUndo(t('status.splitAddedOnly', { count: newTags.length }))
  }

  function addSplitTag() {
    const val = text.value.trim()
    if (!val) return
    if (isDuplicateText(val, tagTexts.value, dedupeMode.value, locale.value)) {
      params.notify(t('status.duplicateText'), { tone: 'error' })
      return
    }
    const before = captureState()
    const start = items.value.length
    const added = createTag(val)
    items.value.push(added)
    text.value = ''
    record({ kind: 'add', start, items: [added] }, before)
    params.onChange?.()
  }

  async function splitBy(mode: SplitMode) {
    const raw = text.value
    if (!raw.trim()) return
    splitMode.value = mode
    const parts = splitText(raw, mode, locale.value, {
      ignorePunctuation: ignorePunctuation.value
    })
    if (parts.length === 0) {
      params.notify(t('status.nothingToSplit'), { tone: 'error' })
      return
    }
    const { newTags, skipped } = partitionNewTexts(
      parts,
      tagTexts.value,
      dedupeMode.value,
      locale.value
    )
    if (newTags.length === 0) {
      // 全部重复时保留输入框内容，避免用户输入被静默清空
      params.notify(t('status.allTextsExist'), { tone: 'error' })
      return
    }
    // 长文本按字符拆分可能一次生成数千项，先确认再执行
    if (newTags.length > LARGE_SPLIT_THRESHOLD) {
      const confirmed = await confirmAction({
        title: t('status.confirmLargeSplit'),
        message: t('status.confirmLargeSplitDesc', { count: newTags.length }),
        tone: 'primary'
      })
      if (!confirmed) return
    }
    const before = captureState()
    const start = items.value.length
    const added = newTags.map(createTag)
    selectedIndices.clear()
    lastSelectedIndex = -1
    items.value.push(...added)
    text.value = ''
    record({ kind: 'add', start, items: added }, before)
    params.onChange?.()
    notifyUndo(skipped > 0
      ? t('status.splitAdded', { count: newTags.length, skipped })
      : t('status.splitAddedOnly', { count: newTags.length }))
  }

  function handleTextKeydown(e: KeyboardEvent) {
    if (e.key === 'Enter' && e.ctrlKey) {
      e.preventDefault()
      addSplitTag()
    } else if (e.altKey && e.key === '1') {
      e.preventDefault()
      splitBy('char')
    } else if (e.altKey && e.key === '2') {
      e.preventDefault()
      splitBy('word')
    } else if (e.altKey && e.key === '3') {
      e.preventDefault()
      splitBy('line')
    }
  }

  function deleteSelectedTags() {
    if (isEditing.value) return
    if (selectedIndices.size === 0) return
    const before = captureState()
    const indices = Array.from(selectedIndices).sort((a, b) => b - a)
    const entries = indices
      .slice()
      .sort((a, b) => a - b)
      .map(index => ({ index, item: items.value[index] }))
    indices.forEach(idx => items.value.splice(idx, 1))
    selectedIndices.clear()
    lastSelectedIndex = -1
    currentCharIndex.value = 0
    record({ kind: 'remove', entries }, before)
    params.onChange?.()
    notifyUndo(t('status.tagsDeleted', { count: indices.length }))
  }

  async function clearAllTags() {
    if (items.value.length === 0) return
    const count = items.value.length
    const confirmed = await confirmAction({
      title: t('status.confirmClear'),
      message: t('status.confirmClearDesc', { count }),
      tone: 'danger'
    })
    if (!confirmed) return
    const before = captureState()
    const removedItems = items.value.slice()
    items.value = []
    selectedIndices.clear()
    lastSelectedIndex = -1
    currentCharIndex.value = 0
    record({ kind: 'clear', items: removedItems }, before)
    params.onChange?.()
    notifyUndo(t('status.tagsCleared', { count }))
  }

  function toggleSelection(index: number) {
    if (selectedIndices.has(index)) selectedIndices.delete(index)
    else {
      selectedIndices.add(index)
      lastSelectedIndex = index
    }
    if (selectedIndices.has(index)) currentCharIndex.value = index
    params.onChange?.()
  }

  function onTagClick(index: number, e: MouseEvent) {
    e.stopPropagation()
    if (isEditing.value) return
    const active = document.activeElement as HTMLElement | null
    if (active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA')) {
      active.blur()
    }

    if (e.ctrlKey) {
      toggleSelection(index)
      return
    }
    if (e.shiftKey && lastSelectedIndex !== -1) {
      selectedIndices.clear()
      const start = Math.min(lastSelectedIndex, index)
      const end = Math.max(lastSelectedIndex, index)
      for (let i = start; i <= end; i++) selectedIndices.add(i)
    } else {
      // 单击只负责选中和切换预览；编辑走双击 / Enter / F2，避免误触
      selectedIndices.clear()
      selectedIndices.add(index)
      lastSelectedIndex = index
    }

    if (selectedIndices.size > 0 && selectedIndices.has(index)) {
      currentCharIndex.value = index
    }
    params.onChange?.()
  }

  function onContainerClick(e: MouseEvent) {
    if (e.target === e.currentTarget) {
      selectedIndices.clear()
      lastSelectedIndex = -1
      params.onChange?.()
    }
  }

  function clearSelection() {
    if (selectedIndices.size === 0) return
    selectedIndices.clear()
    lastSelectedIndex = -1
    params.onChange?.()
  }

  function onDragStart(index: number, e: DragEvent) {
    if (isEditing.value) return
    if (!e.dataTransfer) return
    e.dataTransfer.effectAllowed = 'move'
    e.dataTransfer.setData('text/plain', String(index))
    draggingIndex.value = index
  }

  function onDragEnd() {
    draggingIndex.value = null
    dropIndex.value = null
  }

  function onDragOver(index: number, e: DragEvent) {
    e.preventDefault()
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'move'
    if (!isEditing.value) dropIndex.value = index
  }

  function onDragLeave(index: number) {
    if (dropIndex.value === index) dropIndex.value = null
  }

  function onDrop(index: number, e: DragEvent) {
    e.preventDefault()
    const from = Number.parseInt(e.dataTransfer?.getData('text/plain') ?? '', 10)
    draggingIndex.value = null
    dropIndex.value = null
    if (!Number.isFinite(from) || from === index || from < 0 || from >= items.value.length) return
    const before = captureState()
    const [moved] = items.value.splice(from, 1)
    items.value.splice(index, 0, moved)
    selectedIndices.clear()
    lastSelectedIndex = -1
    record({ kind: 'move', from, to: index }, before)
    params.onChange?.()
    notifyUndo(t('status.tagsReordered'))
  }

  function startEdit(index: number) {
    if (isEditing.value) return
    const item = items.value[index]
    if (!item) return
    editingIndex.value = index
    editValue.value = item.text
    isEditing.value = true
    // focus/全选交给 TagBoard 在 editingIndex 变化后执行，避免每次渲染重复聚焦
  }

  function saveEdit() {
    if (editingIndex.value === -1) return
    const idx = editingIndex.value
    const val = editValue.value.trim()
    const original = items.value[idx]?.text
    isEditing.value = false
    editingIndex.value = -1
    if (original === undefined) return
    // 允许重复时不校验；去重模式下比较其他项，排除当前项自身
    if (
      val &&
      val !== original &&
      isDuplicateText(val, tagTexts.value, dedupeMode.value, locale.value, idx)
    ) {
      params.notify(t('status.duplicateText'), { tone: 'error' })
      params.onChange?.()
      return
    }
    if (val) {
      if (val !== original) {
        const before = captureState()
        const previousItem = items.value[idx]
        const nextItem: TagItem = { id: previousItem.id, text: val }
        const nextItems = items.value.slice()
        nextItems[idx] = nextItem
        items.value = nextItems
        record({ kind: 'rename', index: idx, before: previousItem, after: nextItem }, before)
      }
    } else {
      const before = captureState()
      const removedItem = items.value[idx]
      items.value.splice(idx, 1)
      selectedIndices.clear()
      lastSelectedIndex = -1
      record({ kind: 'remove', entries: [{ index: idx, item: removedItem }] }, before)
      if (original) notifyUndo(t('status.tagRemoved', { tag: original }))
    }
    params.onChange?.()
  }

  function cancelEdit() {
    isEditing.value = false
    editingIndex.value = -1
  }

  function saveIndices(): number[] {
    if (exportScope.value === 'selected' && selectedIndices.size > 0) {
      return Array.from(selectedIndices)
        .filter(i => i < items.value.length)
        .sort((a, b) => a - b)
    }
    return items.value.map((_, i) => i)
  }

  return {
    text,
    items,
    tagTexts,
    selectedIndices,
    currentCharIndex,
    isEditing,
    editingIndex,
    editValue,
    draggingIndex,
    dropIndex,
    exportScope,
    tagItems,
    canUndo,
    canRedo,
    historyMemoryBytes,
    addSplitTag,
    addSampleTags,
    splitBy,
    handleTextKeydown,
    deleteSelectedTags,
    clearAllTags,
    clearSelection,
    toggleSelection,
    onTagClick,
    onContainerClick,
    onDragStart,
    onDragEnd,
    onDragOver,
    onDragLeave,
    onDrop,
    startEdit,
    saveEdit,
    cancelEdit,
    undo,
    redo,
    saveIndices
  }
}

export type SplitterTagsApi = ReturnType<typeof useSplitterTags>
