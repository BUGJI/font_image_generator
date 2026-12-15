// 工作区 → 渲染初始状态：把存档和导入文件里的原始字段一次性规范成 UI 可直接使用的类型。
// 这样 Splitter 与各 composable 不再各自判断 unknown 字段，RenderSpec 的输入只有一套边界。

import { sanitizeEffects, type TextEffect } from '../effects'
import { normalizeFontReference, type FontReference } from '../fontReference'
import { normalizeImageOptions, type ImageOptions } from '../imageOptions'
import { sanitizeLetterEffect, type LetterEffect } from '../letterEffects'
import type { StoredWorkspace } from '../workspace'

export interface WorkspaceTextRenderState {
  customCss: string
  effects: TextEffect[]
  letterEffect: LetterEffect
  underline: boolean
  strikethrough: boolean
}

export interface WorkspaceRenderState {
  tags: string[]
  options: ImageOptions
  text: WorkspaceTextRenderState
  font: FontReference | null
}

/** 空工作区与损坏 / 缺失字段都走同一条默认值路径 */
export function createWorkspaceRenderState(
  saved: StoredWorkspace | null | undefined
): WorkspaceRenderState {
  return {
    tags: Array.isArray(saved?.tags)
      ? saved.tags
        .filter((tag): tag is string => typeof tag === 'string' && tag.trim().length > 0)
        .map(tag => tag)
      : [],
    options: normalizeImageOptions(saved?.options),
    font: normalizeFontReference(saved?.font),
    text: {
      customCss: typeof saved?.customCss === 'string' ? saved.customCss : '',
      effects: sanitizeEffects(saved?.effects),
      letterEffect: sanitizeLetterEffect(saved?.letterEffect),
      underline: saved?.underline === true,
      strikethrough: saved?.strikethrough === true
    }
  }
}
