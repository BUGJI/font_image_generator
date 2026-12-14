// 导出编排：把「渲染」和「写入」拆成可注入的两步，失败只影响当前项。
// 这里不依赖 DOM / Electron，便于用单元测试覆盖失败隔离、重试和取消行为。

export type ExportStage = 'render' | 'write'

export type ExportStatus = 'saved' | 'skipped' | 'failed'

export interface ExportItem {
  index: number
  tag: string
}

export interface RenderedFile<T> {
  name: string
  data: T
}

export interface WriteOutcome {
  name: string
  status: ExportStatus
  error?: string
}

export interface WriteBatchResult {
  /** 主进程拒绝了整批写入（例如保存目录不在白名单内），后续批次不再尝试 */
  canceled?: boolean
  outcomes: WriteOutcome[]
}

export interface ExportItemResult extends ExportItem {
  name?: string
  status: ExportStatus
  /** 失败阶段：渲染（含编码）或写入 */
  stage?: ExportStage
  error?: string
}

export interface RunExportOptions<T> {
  items: ExportItem[]
  batchSize: number
  render: (item: ExportItem) => Promise<RenderedFile<T>>
  writeBatch: (files: RenderedFile<T>[]) => Promise<WriteBatchResult>
  /** 处理同批内重名，默认原样返回 */
  uniqueName?: (name: string) => string
  onProgress?: (done: number, total: number) => void
  isCanceled?: () => boolean
  /** 每批之间让出主线程，避免大批量导出时界面卡死 */
  yieldToUi?: () => Promise<void>
}

export interface RunExportResult {
  results: ExportItemResult[]
  saved: number
  skipped: number
  failed: number
  /** 用户取消（渲染下一项前发现取消标记） */
  canceled: boolean
}

function errorText(err: unknown) {
  return err instanceof Error ? err.message : String(err)
}

export async function runExport<T>(options: RunExportOptions<T>): Promise<RunExportResult> {
  const items = options.items
  const batchSize = Math.max(1, Math.floor(options.batchSize))
  const uniqueName = options.uniqueName ?? ((name: string) => name)

  const results: ExportItemResult[] = []
  let saved = 0
  let skipped = 0
  let failed = 0
  let canceled = false
  let rendered = 0

  function record(result: ExportItemResult) {
    results.push(result)
    if (result.status === 'saved') saved++
    else if (result.status === 'skipped') skipped++
    else failed++
  }

  for (let offset = 0; offset < items.length; offset += batchSize) {
    if (canceled || options.isCanceled?.()) {
      canceled = true
      break
    }

    const batch = items.slice(offset, offset + batchSize)
    const pending: RenderedFile<T>[] = []
    const pendingItems: ExportItem[] = []

    for (const item of batch) {
      if (options.isCanceled?.()) {
        canceled = true
        break
      }
      try {
        const file = await options.render(item)
        pending.push({ name: uniqueName(file.name), data: file.data })
        pendingItems.push(item)
        rendered++
        options.onProgress?.(rendered, items.length)
      } catch (err) {
        // 单张渲染 / 编码失败只记录到该项，不中断本批和后续批次
        record({ ...item, status: 'failed', stage: 'render', error: errorText(err) })
      }
    }

    if (pending.length > 0) {
      let outcomes: WriteOutcome[] | null = null
      let writeError: string | null = null
      let writeRejected = false
      try {
        const write = await options.writeBatch(pending)
        outcomes = write.outcomes
        writeRejected = Boolean(write.canceled)
      } catch (err) {
        // IPC / 磁盘整体失败：本批都算写入失败，但继续尝试后续批次
        writeError = errorText(err)
      }

      const byName = new Map((outcomes ?? []).map(outcome => [outcome.name, outcome]))
      pending.forEach((file, i) => {
        const item = pendingItems[i]
        if (writeError !== null) {
          record({ ...item, name: file.name, status: 'failed', stage: 'write', error: writeError })
          return
        }
        const outcome = byName.get(file.name)
        if (!outcome) {
          record({ ...item, name: file.name, status: 'failed', stage: 'write', error: 'write result missing' })
          return
        }
        if (outcome.status === 'failed') {
          record({ ...item, name: file.name, status: 'failed', stage: 'write', error: outcome.error })
          return
        }
        record({ ...item, name: file.name, status: outcome.status })
      })

      if (writeRejected) break
    }

    if (canceled) break
    await options.yieldToUi?.()
  }

  return { results, saved, skipped, failed, canceled }
}
