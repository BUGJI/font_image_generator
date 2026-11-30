import type { MessageKey } from '@/i18n'

export type InspectorTab = 'font' | 'appearance' | 'canvas'

export const INSPECTOR_TABS: Array<{ key: InspectorTab; labelKey: MessageKey }> = [
  { key: 'font', labelKey: 'splitter.inspector.font' },
  { key: 'appearance', labelKey: 'splitter.inspector.appearance' },
  { key: 'canvas', labelKey: 'splitter.inspector.canvas' }
]

export const INSPECTOR_TAB_STORAGE_KEY = 'fontgen.inspectorTab.v1'
