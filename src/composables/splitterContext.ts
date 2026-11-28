import { inject, provide, type ComputedRef, type InjectionKey } from 'vue'
import type { ImageOptionsApi } from './useImageOptions'
import type { FontLibraryApi } from './useFontLibrary'
import type { TextStyleApi } from './useTextStyle'
import type { SplitterTagsApi } from './useSplitterTags'
import type { PreviewStageApi } from './usePreviewStage'
import type { ExporterApi } from './useExporter'

export interface SplitterContext {
  image: ImageOptionsApi
  fonts: FontLibraryApi
  style: TextStyleApi
  tags: SplitterTagsApi
  preview: PreviewStageApi
  exporter: ExporterApi
  exportCount: ComputedRef<number>
}

const key: InjectionKey<SplitterContext> = Symbol('splitter-context')

export function provideSplitterContext(context: SplitterContext) {
  provide(key, context)
}

export function useSplitterContext(): SplitterContext {
  const context = inject(key)
  if (!context) throw new Error('splitter context is not provided')
  return context
}
