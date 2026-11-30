import { computed, nextTick, reactive, ref, type ComputedRef, type Ref } from 'vue'
import { toCanvas } from 'html-to-image'
import { useSettings } from '@/composables/useSettings'
import { useI18n } from '@/i18n'
import { formatTimestamp } from '@/lib/filename'
import type { ToastNotify } from '@/composables/useToast'

const SAVE_BATCH_SIZE = 20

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

export function useExporter(params: ExporterParams) {
  const { rememberSaveLocation, lastSaveDir, fileConflictMode } = useSettings()
  const { t } = useI18n()

  const saving = ref(false)
  const cancelRequested = ref(false)
  const exportText = ref('')
  const exportSeedKey = ref('')
  const exportProgress = reactive({
    active: false,
    done: 0,
    total: 0,
    phase: 'render' as 'render' | 'zip'
  })

  const canCancel = computed(() => exportProgress.active && exportProgress.phase === 'render')

  function collectItems() {
    const indices = params.saveIndices()
    return indices.map(index => ({ index, tag: params.tags.value[index] }))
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
    const root = params.exportRoot.value
    if (!root) throw new Error('export root not ready')

    exportText.value = tag
    // 与预览的 seedKey 规则保持一致：同一分割词每次导出得到同一组静态随机值
    exportSeedKey.value = `${index}:${tag}`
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

  async function saveToFolder() {
    if (saving.value) return
    if (params.tags.value.length === 0) {
      params.notify(t('status.addTextFirst'), { tone: 'error' })
      return
    }
    saving.value = true
    cancelRequested.value = false
    try {
      const defaultPath = rememberSaveLocation.value ? lastSaveDir.value || undefined : undefined
      const folder = await window.electronAPI?.chooseFolder(defaultPath, t('status.chooseFolderTitle'))
      if (!folder || folder.canceled) return
      const dir = folder.path
      if (!dir) return

      const items = collectItems()
      const timestamp = formatTimestamp()
      const conflictMode = fileConflictMode.value
      const used = new Set<string>()
      let saved = 0
      let skipped = 0
      let failed = 0
      let rendered = 0
      let canceled = false

      beginProgress(items.length)

      // 每批只发一次 IPC，避免几百张图产生几百次进程间往返
      for (let offset = 0; offset < items.length; offset += SAVE_BATCH_SIZE) {
        if (cancelRequested.value) {
          canceled = true
          break
        }
        const batch = items.slice(offset, offset + SAVE_BATCH_SIZE)
        const files: { name: string; data: Uint8Array }[] = []
        for (const { index, tag } of batch) {
          if (cancelRequested.value) {
            canceled = true
            break
          }
          const img = await renderImage(tag, index, timestamp)
          rendered++
          exportProgress.done = rendered
          setTaskbarProgress(rendered / Math.max(1, items.length))
          const name = uniqueName(img.name, used)
          used.add(name)
          files.push({ name, data: new Uint8Array(await img.blob.arrayBuffer()) })
        }
        if (canceled) break
        const result = await window.electronAPI?.saveFiles(dir, files, conflictMode)
        const ok = result && !result.canceled ? result.count ?? 0 : 0
        const skip = result && !result.canceled ? result.skipped ?? 0 : 0
        saved += ok
        skipped += skip
        failed += files.length - ok - skip
        // 让出主线程，避免大批量导出时界面完全卡死
        await yieldToUi()
      }

      if (rememberSaveLocation.value) lastSaveDir.value = dir
      if (canceled) {
        params.notify(t('status.exportCanceled', { count: saved }), { tone: 'warning' })
      } else if (failed > 0) {
        params.notify(t('status.savedPartial', { ok: saved, failed }), { tone: 'error' })
      } else if (skipped > 0) {
        params.notify(t('status.savedSkipped', { count: saved, skipped, path: dir }), { tone: 'warning' })
      } else {
        params.notify(t('status.saved', { count: saved, path: dir }), { tone: 'success' })
      }
    } catch (err) {
      console.error(err)
      params.notify(t('status.saveFailed'), { tone: 'error' })
    } finally {
      endProgress()
      saving.value = false
    }
  }

  async function saveToZip() {
    if (saving.value) return
    if (params.tags.value.length === 0) {
      params.notify(t('status.addTextFirst'), { tone: 'error' })
      return
    }
    saving.value = true
    cancelRequested.value = false
    try {
      const items = collectItems()
      const timestamp = formatTimestamp()
      const used = new Set<string>()
      // JSZip 只在打包 ZIP 时加载，避免首屏解析不必要的代码
      const { default: JSZip } = await import('jszip')
      const zip = new JSZip()

      beginProgress(items.length)

      for (let i = 0; i < items.length; i++) {
        if (cancelRequested.value) {
          params.notify(t('status.zipCanceled'), { tone: 'warning' })
          return
        }
        const { index, tag } = items[i]
        const img = await renderImage(tag, index, timestamp)
        const name = uniqueName(img.name, used)
        used.add(name)
        zip.file(name, await img.blob.arrayBuffer())
        exportProgress.done = i + 1
        setTaskbarProgress((i + 1) / Math.max(1, items.length))
        await yieldToUi()
      }

      // 渲染完成，进入压缩阶段（压缩本身不可中断）
      exportProgress.phase = 'zip'
      exportProgress.done = items.length
      setTaskbarProgress(0, 'indeterminate')

      const content = await zip.generateAsync({ type: 'blob' })
      const zipName = `font-images-${formatTimestamp()}.zip`
      const saveZip = window.electronAPI?.saveZip
      if (saveZip) {
        const result = await saveZip(zipName, new Uint8Array(await content.arrayBuffer()))
        if (!result || result.canceled) {
          return
        }
        params.notify(t('status.zipSaved', { count: items.length, path: result.path ?? '' }), { tone: 'success' })
      } else {
        downloadBlob(content, zipName)
        params.notify(t('status.zipGenerated', { count: items.length }), { tone: 'success' })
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
    exportSeedKey,
    saveToFolder,
    saveToZip,
    copyCurrentImage,
    requestCancelExport
  }
}

export type ExporterApi = ReturnType<typeof useExporter>
