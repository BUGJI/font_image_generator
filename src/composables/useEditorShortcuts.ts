import { onMounted, onUnmounted } from 'vue'
import type { SplitterTagsApi } from './useSplitterTags'

/** 全局编辑快捷键：撤销/重做、删除选中标签、F2 重命名 */
export function useEditorShortcuts(tags: SplitterTagsApi) {
  function onDocumentKeydown(e: KeyboardEvent) {
    if (e.isComposing) return
    const target = e.target
    if (target instanceof HTMLElement) {
      // 只有真正的文本输入目标才让出快捷键；按钮/链接获得焦点时 Ctrl+Z、Delete 仍然有效
      const tag = target.tagName
      if (tag === 'TEXTAREA' || tag === 'INPUT' || tag === 'SELECT' || target.isContentEditable) return
      // 弹窗 / 菜单（设置、确认、字体选择、导出菜单）打开时不触发标签快捷键
      if (target.closest('[role="dialog"], [role="alertdialog"], [role="menu"]')) return
      if (document.querySelector('.settings-overlay, .confirm-overlay')) return
    }
    const modifier = e.ctrlKey || e.metaKey
    if (modifier && e.key.toLowerCase() === 'z') {
      e.preventDefault()
      if (e.shiftKey) tags.redo()
      else tags.undo()
    } else if (modifier && e.key.toLowerCase() === 'y') {
      e.preventDefault()
      tags.redo()
    } else if (e.key === 'Delete') {
      // 只有焦点在标签区或页面空白处时才删除，避免在工具栏按钮上按 Delete 误删
      const inTagBoard = !(target instanceof HTMLElement)
        || target === document.body
        || Boolean(target.closest('.tag-board'))
      if (inTagBoard) tags.deleteSelectedTags()
    } else if (e.key === 'F2') {
      if (tags.selectedIndices.size === 1) {
        const idx = tags.selectedIndices.values().next().value
        if (idx !== undefined) tags.startEdit(idx)
      }
    }
  }

  onMounted(() => document.addEventListener('keydown', onDocumentKeydown))
  onUnmounted(() => document.removeEventListener('keydown', onDocumentKeydown))

  return { onDocumentKeydown }
}
