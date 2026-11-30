import { computed, ref, watch } from 'vue'
import {
  INSPECTOR_TABS,
  INSPECTOR_TAB_STORAGE_KEY,
  type InspectorTab
} from '@/components/splitter/inspectorTabs'
import { useI18n } from '@/i18n'
import { readStorage, writeStorage } from '@/lib/storage'

const SIDE_TAB_STORAGE_KEY = 'fontgen.sideTab.v1'
const SIDE_TAB_KEYS = ['text', 'font', 'appearance', 'canvas'] as const
export type SideTab = typeof SIDE_TAB_KEYS[number]

function isInspectorTab(value: unknown): value is InspectorTab {
  return value === 'font' || value === 'appearance' || value === 'canvas'
}

function isSideTab(value: unknown): value is SideTab {
  return typeof value === 'string' && (SIDE_TAB_KEYS as readonly string[]).includes(value)
}

function loadSideTab(): SideTab {
  const saved = readStorage(SIDE_TAB_STORAGE_KEY)
  return isSideTab(saved) ? saved : 'text'
}

function loadInspectorTab(): InspectorTab {
  const saved = readStorage(INSPECTOR_TAB_STORAGE_KEY)
  return isInspectorTab(saved) ? saved : 'font'
}

/**
 * 宽屏检查器页签和窄屏侧栏页签共用同一份状态。
 * onSwitch 由调用方负责滚动复位等副作用。
 */
export function usePanelTabs(onSwitch?: () => void) {
  const { t } = useI18n()
  const sideTab = ref<SideTab>(loadSideTab())
  const inspectorTab = ref<InspectorTab>(
    isInspectorTab(sideTab.value) ? sideTab.value : loadInspectorTab()
  )

  // 只记录检查器自己的标签；窄屏的「文本/字体/外观/画布」由 switchSideTab 控制，
  // 避免宽屏切一次标签就把窄屏的文本面板顶掉
  watch(inspectorTab, value => writeStorage(INSPECTOR_TAB_STORAGE_KEY, value))
  watch(sideTab, value => writeStorage(SIDE_TAB_STORAGE_KEY, value))

  const sideTabs = computed(() => [
    { key: 'text', label: t('splitter.tabText') },
    ...INSPECTOR_TABS.map(tab => ({ key: tab.key, label: t(tab.labelKey) }))
  ])

  function switchSideTab(value: string) {
    if (isSideTab(value)) sideTab.value = value
    if (isInspectorTab(value)) inspectorTab.value = value
    onSwitch?.()
  }

  function setInspectorTab(value: InspectorTab) {
    inspectorTab.value = value
  }

  return {
    sideTab,
    inspectorTab,
    sideTabs,
    switchSideTab,
    setInspectorTab
  }
}
