import { computed, nextTick, reactive, ref, type ComputedRef, type Ref } from 'vue'
import { toCanvas } from 'html-to-image'
import { useSettings } from '@/composables/useSettings'
import { confirmAction } from '@/composables/useConfirm'
import { useI18n } from '@/i18n'
import { formatTimestamp } from '@/lib/filename'
import {
  estimateExportPeakBytes,
  formatMb,
  isCanvasBlockedByBudget,
  shouldStreamZip,
  shouldWarnExportBudget
} from '@/lib/budget'
import { runExport, type ExportItem, type ExportItemResult, type RunExportResult } from '@/lib/exportRun'
import { createRenderSeedKey } from '@/lib/render'
import type { ToastNotify } from '@/composables/useToast'
import type { FileConflictMode } from '../../electron/shared/ipc'

const SAVE_BATCH_SIZE = 20
// 失败汇总里最多列出几项，其余用「等 N 项」概括
const FAILURE_REPORT_LIMIT = 3

type RenderOptions = NonNullable<Parameters<typeof toCanvas>[1]>

interface ExporterParams {
  tags: Ref<string[]> | ComputedRef<string[]>
  saveIndices: () => number[]
  getActiveIndex: () => number
  getCanvasWidth: () => number
  getCanvasHeight: () => number
  format: () => string
  buildFilename: (tag: string, index: number, timestamp?: string, format?: string) => string
  isCustomFont: Ref<boolean>
  resolveFontEmbedCss: (root: HTMLElement) => Promise<string | undefined>
  notify: ToastNotify
  exportRoot: Ref<HTMLElement | null>
}

interface RetryContext {
  dir: string
  timestamp: string
  conflictMode: FileConflictMode
}

export function useExporter(params: ExporterParams) {
  const { rememberSaveLocation, lastSaveDir, fileConflictMode, ignorePixelBudget } = useSettings()
  const { t } = useI18n()

  const saving = ref(false)
  const cancelRequested = ref(false)
  const exportText = ref('')
  const exportIndex = ref(0)
  const exportSeedKey = ref('')
  const exportProgress = reactive({
    active: false,
    done: 0,
    total: 0,
    phase: 'render' as 'render' | 'zip'
  })

  // 最近一次导出的失败项，用于「只重试失败项」
  const failedItems = ref<ExportItemResult[]>([])
  let retryContext: RetryContext | null = null

  const canCancel = computed(() => exportProgress.active && exportProgress.phase === 'render')

  function collectItems() {
    const indices = params.saveIndices()
    return indices.map(index => ({ index, tag: params.tags.value[index] }))
  }

  function canvasOverBudget() {
    return isCanvasBlockedByBudget(
      params.getCanvasWidth(),
      params.getCanvasHeight(),
      ignorePixelBudget.value
    )
  }

  function rejectOverBudgetCanvas() {
    if (!canvasOverBudget()) return false
    params.notify(t('status.canvasOverBudget'), { tone: 'error', duration: 8000 })
    return true
  }

  // 导出前按规模估算，明显超出预算时提示但允许继续；开启「忽略像素预算限制」后不再提示
  async function confirmExportScale(count: number) {
    const width = params.getCanvasWidth()
    const height = params.getCanvasHeight()
    if (!shouldWarnExportBudget(width, height, count, ignorePixelBudget.value)) return true
    const peak = formatMb(estimateExportPeakBytes(width, height, count))
    return confirmAction({
      title: t('status.exportBudgetTitle'),
      message: t('status.exportBudgetDesc', { count, width, height, peak }),
      confirmLabel: t('status.exportBudgetContinue'),
      cancelLabel: t('status.exportBudgetCancel'),
      tone: 'primary'
    })
  }

  function streamingZipSupported() {
    const api = window.electronAPI as Partial<NonNullable<typeof window.electronAPI>> | undefined
    return typeof api?.beginZipStream === 'function'
      && typeof api.appendZipFiles === 'function'
      && typeof api.finishZipStream === 'function'
      && typeof api.abortZipStream === 'function'
  }

  function beginProgress(total: number) {
    exportProgress.active = true
    exportProgress.done = 0
    exportProgress.total = total
    exportProgress.phase = 'render'
    setTaskbarProgress(0)
  }

  function endProgress() {
    exportProgress.active = false
    exportProgress.done = 0
    exportProgress.phase = 'render'
    cancelRequested.value = false
    clearTaskbarProgress()
  }

  function setTaskbarProgress(value: number, mode?: 'normal' | 'indeterminate') {
    window.electronAPI?.setExportProgress?.(value, mode)
  }

  function clearTaskbarProgress() {
    window.electronAPI?.setExportProgress?.(-1)
  }

  const exportProgressView = computed(() => {
    if (!exportProgress.active) return null
    if (exportProgress.phase === 'zip') {
      return { percent: 100, text: t('splitter.zipPacking') }
    }
    return {
      percent: exportProgress.total > 0
        ? Math.round(exportProgress.done / exportProgress.total * 100)
        : 0,
      text: t('splitter.exportingProgress', {
        done: exportProgress.done,
        total: exportProgress.total
      })
    }
  })

  async function renderImage(
    tag: string,
    index: number,
    timestamp: string,
    format = params.format()
  ): Promise<{ name: string; blob: Blob }> {
    // 防御性拦截：任何渲染入口都不允许超出总像素预算的画布真正生成图像
    if (canvasOverBudget()) throw new Error('canvas exceeds pixel budget')
    const root = params.exportRoot.value
    if (!root) throw new Error('export root not ready')

    exportText.value = tag
    exportIndex.value = index
    // 与预览的 seedKey 规则保持一致：同一分割词每次导出得到同一组静态随机值
    exportSeedKey.value = createRenderSeedKey(index, tag)
    await nextTick()

    const renderOptions: RenderOptions = {
      width: params.getCanvasWidth(),
      height: params.getCanvasHeight(),
      pixelRatio: 1,
      cacheBust: false
    }

    if (params.isCustomFont.value) {
      const css = await params.resolveFontEmbedCss(root)
      if (css !== undefined) renderOptions.fontEmbedCSS = css
    } else {
      renderOptions.skipFonts = true
    }

    const canvas = await toCanvas(root, renderOptions)
    // JPEG 不支持透明通道，透明背景会被编码成黑色，这里先合成到白底
    const output = format === 'image/jpeg' ? flattenOnWhite(canvas) : canvas
    const blob = await canvasToBlob(output, format)
    return { name: params.buildFilename(tag, index, timestamp, format), blob }
  }

  function flattenOnWhite(source: HTMLCanvasElement) {
    const out = document.createElement('canvas')
    out.width = source.width
    out.height = source.height
    const ctx = out.getContext('2d')
    if (!ctx) return source
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, out.width, out.height)
    ctx.drawImage(source, 0, 0)
    return out
  }

  function canvasToBlob(canvas: HTMLCanvasElement, type: string) {
    return new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(blob => {
        if (blob) resolve(blob)
        else reject(new Error(`image encode failed: ${type}`))
      }, type)
    })
  }

  function uniqueName(name: string, used: Set<string>) {
    if (!used.has(name)) return name
    const dot = name.lastIndexOf('.')
    const base = dot > 0 ? name.slice(0, dot) : name
    const ext = dot > 0 ? name.slice(dot) : ''
    let i = 2
    let candidate = `${base}-${i}${ext}`
    while (used.has(candidate)) {
      i++
      candidate = `${base}-${i}${ext}`
    }
    return candidate
  }

  function downloadBlob(blob: Blob, filename: string) {
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = filename
    document.body.appendChild(link)
    link.click()
    link.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  function yieldToUi() {
    return new Promise<void>(resolve => setTimeout(resolve, 0))
  }

  function failedOf(run: RunExportResult) {
    return run.results.filter(item => item.status === 'failed')
  }

  function failureDetails(failures: ExportItemResult[]) {
    const parts = failures.slice(0, FAILURE_REPORT_LIMIT).map(item => t('status.exportItemFailed', {
      tag: item.tag,
      stage: item.stage === 'write' ? t('status.exportStageWrite') : t('status.exportStageRender')
    }))
    if (failures.length > FAILURE_REPORT_LIMIT) {
      parts.push(t('status.exportMoreFailures', { count: failures.length - FAILURE_REPORT_LIMIT }))
    }
    return parts.join(' / ')
  }

  function logFailures(run: RunExportResult) {
    const failures = failedOf(run)
    if (failures.length === 0) return
    // 完整清单（含 stage 与错误原因）留给开发者定位，界面上只展示摘要
    console.error('[export] failed items', failures.map(item => ({
      index: item.index,
      tag: item.tag,
      name: item.name,
      stage: item.stage,
      error: item.error
    })))
  }

  async function runFolderItems(
    items: ExportItem[],
    dir: string,
    timestamp: string,
    conflictMode: FileConflictMode
  ) {
    const used = new Set<string>()
    return runExport<Uint8Array>({
      items,
      batchSize: SAVE_BATCH_SIZE,
      render: async item => {
        const img = await renderImage(item.tag, item.index, timestamp)
        return { name: img.name, data: new Uint8Array(await img.blob.arrayBuffer()) }
      },
      writeBatch: async files => {
        const result = await window.electronAPI?.saveFiles(dir, files, conflictMode)
        if (!result || result.canceled) {
          return {
            canceled: true,
            outcomes: files.map(file => ({
              name: file.name,
              status: 'failed' as const,
              error: 'write rejected'
            }))
          }
        }
        return { outcomes: result.outcomes ?? [] }
      },
      uniqueName: name => uniqueName(name, used),
      onProgress: (done, total) => {
        exportProgress.done = done
        setTaskbarProgress(done / Math.max(1, total))
      },
      isCanceled: () => cancelRequested.value,
      yieldToUi
    })
  }

  function reportFolderRun(run: RunExportResult, context: RetryContext) {
    const failures = failedOf(run)
    failedItems.value = failures
    retryContext = failures.length > 0 ? context : null
    logFailures(run)

    if (run.canceled) {
      params.notify(t('status.exportCanceled', { count: run.saved }), { tone: 'warning' })
      return
    }
    if (failures.length > 0) {
      params.notify(t('status.savedPartial', {
        ok: run.saved,
        skipped: run.skipped,
        failed: run.failed,
        details: failureDetails(failures)
      }), {
        tone: 'error',
        duration: 15000,
        action: { label: t('status.retryFailedItems'), handler: () => { void retryFailedItems() } }
      })
      return
    }
    if (run.skipped > 0) {
      params.notify(t('status.savedSkipped', {
        count: run.saved,
        skipped: run.skipped,
        path: context.dir
      }), { tone: 'warning' })
      return
    }
    params.notify(t('status.saved', { count: run.saved, path: context.dir }), { tone: 'success' })
  }

  async function retryFailedItems() {
    if (saving.value || !retryContext) return
    const context = retryContext
    const items = failedItems.value.map(item => ({ index: item.index, tag: item.tag }))
    if (items.length === 0) return

    saving.value = true
    cancelRequested.value = false
    beginProgress(items.length)
    try {
      const run = await runFolderItems(items, context.dir, context.timestamp, context.conflictMode)
      reportFolderRun(run, context)
    } catch (err) {
      console.error(err)
      params.notify(t('status.saveFailed'), { tone: 'error' })
    } finally {
      endProgress()
      saving.value = false
    }
  }

  async function saveToFolder() {
    if (saving.value) return
    if (params.tags.value.length === 0) {
      params.notify(t('status.addTextFirst'), { tone: 'error' })
      return
    }
    if (rejectOverBudgetCanvas()) return
    const items = collectItems()
    if (!(await confirmExportScale(items.length))) return
    saving.value = true
    cancelRequested.value = false
    try {
      const defaultPath = rememberSaveLocation.value ? lastSaveDir.value || undefined : undefined
      const folder = await window.electronAPI?.chooseFolder(defaultPath, t('status.chooseFolderTitle'))
      if (!folder || folder.canceled || !folder.path) return
      const context: RetryContext = {
        dir: folder.path,
        timestamp: formatTimestamp(),
        conflictMode: fileConflictMode.value
      }

      beginProgress(items.length)
      const run = await runFolderItems(items, context.dir, context.timestamp, context.conflictMode)

      if (rememberSaveLocation.value) lastSaveDir.value = context.dir
      reportFolderRun(run, context)
    } catch (err) {
      console.error(err)
      params.notify(t('status.saveFailed'), { tone: 'error' })
    } finally {
      endProgress()
      saving.value = false
    }
  }

  function reportZipRun(run: RunExportResult, result: { path?: string }) {
    const failures = failedOf(run)
    params.notify(t('status.zipSaved', { count: run.saved, path: result.path ?? '' }), { tone: 'success' })
    if (failures.length > 0) {
      params.notify(t('status.zipPartial', {
        ok: run.saved,
        failed: run.failed,
        details: failureDetails(failures)
      }), { tone: 'warning', duration: 15000 })
    }
  }

  async function saveZipStreaming(
    items: ExportItem[],
    timestamp: string,
    zipName: string
  ) {
    const api = window.electronAPI!
    let sessionId: string | undefined
    try {
      const begun = await api.beginZipStream(zipName)
      if (!begun || begun.canceled || !begun.id) return
      sessionId = begun.id

      const used = new Set<string>()
      beginProgress(items.length)
      const run = await runExport<Blob>({
        items,
        batchSize: SAVE_BATCH_SIZE,
        render: async item => {
          const img = await renderImage(item.tag, item.index, timestamp)
          return { name: img.name, data: img.blob }
        },
        writeBatch: async files => {
          const result = await api.appendZipFiles(
            sessionId!,
            await Promise.all(files.map(async file => ({
              name: file.name,
              data: new Uint8Array(await file.data.arrayBuffer())
            })))
          )
          if (!result || result.canceled) {
            return {
              canceled: true,
              outcomes: files.map(file => ({
                name: file.name,
                status: 'failed' as const,
                error: 'write rejected'
              }))
            }
          }
          return { outcomes: result.outcomes ?? [] }
        },
        uniqueName: name => uniqueName(name, used),
        onProgress: (done, total) => {
          exportProgress.done = done
          setTaskbarProgress(done / Math.max(1, total))
        },
        isCanceled: () => cancelRequested.value,
        yieldToUi
      })

      logFailures(run)
      if (run.canceled) {
        params.notify(t('status.zipCanceled'), { tone: 'warning' })
        return
      }
      if (run.saved === 0) {
        params.notify(t('status.generateFailed'), { tone: 'error' })
        return
      }

      // 渲染完成，由主进程从临时目录流式打包 ZIP
      exportProgress.phase = 'zip'
      exportProgress.done = items.length
      setTaskbarProgress(0, 'indeterminate')

      const result = await api.finishZipStream(sessionId)
      sessionId = undefined
      if (!result || result.canceled) return
      reportZipRun(run, result)
    } finally {
      if (sessionId) await api.abortZipStream(sessionId).catch(() => {})
    }
  }

  async function saveToZip() {
    if (saving.value) return
    if (params.tags.value.length === 0) {
      params.notify(t('status.addTextFirst'), { tone: 'error' })
      return
    }
    if (rejectOverBudgetCanvas()) return
    const items = collectItems()
    const timestamp = formatTimestamp()
    const zipName = `font-images-${formatTimestamp()}.zip`
    if (!(await confirmExportScale(items.length))) return
    saving.value = true
    cancelRequested.value = false
    try {
      const width = params.getCanvasWidth()
      const height = params.getCanvasHeight()
      if (shouldStreamZip(width, height, items.length) && streamingZipSupported()) {
        await saveZipStreaming(items, timestamp, zipName)
        return
      }

      const used = new Set<string>()
      // JSZip 只在打包 ZIP 时加载，避免首屏解析不必要的代码
      const { default: JSZip } = await import('jszip')
      const zip = new JSZip()

      beginProgress(items.length)

      const run = await runExport<Blob>({
        items,
        batchSize: SAVE_BATCH_SIZE,
        render: async item => {
          const img = await renderImage(item.tag, item.index, timestamp)
          return { name: img.name, data: img.blob }
        },
        writeBatch: async files => {
          for (const file of files) {
            zip.file(file.name, await file.data.arrayBuffer())
          }
          return {
            outcomes: files.map(file => ({ name: file.name, status: 'saved' as const }))
          }
        },
        uniqueName: name => uniqueName(name, used),
        onProgress: (done, total) => {
          exportProgress.done = done
          setTaskbarProgress(done / Math.max(1, total))
        },
        isCanceled: () => cancelRequested.value,
        yieldToUi
      })

      logFailures(run)
      if (run.canceled) {
        params.notify(t('status.zipCanceled'), { tone: 'warning' })
        return
      }
      if (run.saved === 0) {
        params.notify(t('status.generateFailed'), { tone: 'error' })
        return
      }

      // 渲染完成，进入压缩阶段（压缩本身不可中断）
      exportProgress.phase = 'zip'
      exportProgress.done = items.length
      setTaskbarProgress(0, 'indeterminate')

      const content = await zip.generateAsync({ type: 'blob' })
      const saveZip = window.electronAPI?.saveZip
      if (saveZip) {
        const result = await saveZip(zipName, new Uint8Array(await content.arrayBuffer()))
        if (!result || result.canceled) return
        params.notify(t('status.zipSaved', { count: run.saved, path: result.path ?? '' }), { tone: 'success' })
      } else {
        downloadBlob(content, zipName)
        params.notify(t('status.zipGenerated', { count: run.saved }), { tone: 'success' })
      }

      const failures = failedOf(run)
      if (failures.length > 0) {
        params.notify(t('status.zipPartial', {
          ok: run.saved,
          failed: run.failed,
          details: failureDetails(failures)
        }), { tone: 'warning', duration: 15000 })
      }
    } catch (err) {
      console.error(err)
      params.notify(t('status.generateFailed'), { tone: 'error' })
    } finally {
      endProgress()
      saving.value = false
    }
  }

  async function copyCurrentImage() {
    if (saving.value) return
    const count = params.tags.value.length
    if (count === 0) {
      params.notify(t('status.addTextFirst'), { tone: 'error' })
      return
    }
    if (rejectOverBudgetCanvas()) return
    saving.value = true
    setTaskbarProgress(0, 'indeterminate')
    try {
      const index = params.getActiveIndex() % count
      const tag = params.tags.value[index]
      // 剪贴板统一用 PNG，避免部分格式（如 JPEG/WebP）不被 ClipboardItem 支持
      const img = await renderImage(tag, index, formatTimestamp(), 'image/png')
      await navigator.clipboard.write([new ClipboardItem({ [img.blob.type]: img.blob })])
      params.notify(t('status.copied'), { tone: 'success' })
    } catch (err) {
      console.error(err)
      params.notify(t('status.copyFailed'), { tone: 'error' })
    } finally {
      saving.value = false
      clearTaskbarProgress()
    }
  }

  function requestCancelExport() {
    if (exportProgress.active) cancelRequested.value = true
  }

  return {
    saving,
    cancelRequested,
    canCancel,
    exportProgressView,
    exportText,
    exportIndex,
    exportSeedKey,
    failedItems,
    saveToFolder,
    saveToZip,
    copyCurrentImage,
    requestCancelExport,
    retryFailedItems
  }
}

export type ExporterApi = ReturnType<typeof useExporter>
