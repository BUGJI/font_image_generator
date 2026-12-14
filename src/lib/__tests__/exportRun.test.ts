import { describe, expect, it, vi } from 'vitest'
import { runExport, type ExportItem } from '../exportRun'

function items(tags: string[]): ExportItem[] {
  return tags.map((tag, index) => ({ index, tag }))
}

function savedOutcomes(files: { name: string }[]) {
  return files.map(file => ({ name: file.name, status: 'saved' as const }))
}

describe('runExport', () => {
  it('单张渲染失败不影响同批其它图片和后续批次', async () => {
    const rendered: string[] = []
    const writes: string[][] = []

    const run = await runExport<string>({
      items: items(['a', 'b', 'c', 'd', 'e']),
      batchSize: 2,
      render: async item => {
        rendered.push(item.tag)
        if (item.tag === 'c') throw new Error('render boom')
        return { name: `${item.tag}.png`, data: item.tag }
      },
      writeBatch: async files => {
        writes.push(files.map(file => file.name))
        return { outcomes: savedOutcomes(files) }
      }
    })

    expect(rendered).toEqual(['a', 'b', 'c', 'd', 'e'])
    expect(writes).toEqual([['a.png', 'b.png'], ['d.png'], ['e.png']])
    expect(run.results.find(result => result.tag === 'c')).toMatchObject({
      status: 'failed',
      stage: 'render',
      error: 'render boom'
    })
    expect(run.saved).toBe(4)
    expect(run.failed).toBe(1)
    expect(run.skipped).toBe(0)
    expect(run.canceled).toBe(false)
  })

  it('写入失败与渲染失败分别归类，并统计跳过项', async () => {
    const run = await runExport<string>({
      items: items(['a', 'b', 'c']),
      batchSize: 3,
      render: async item => {
        if (item.tag === 'a') throw new Error('render boom')
        return { name: `${item.tag}.png`, data: item.tag }
      },
      writeBatch: async files => ({
        outcomes: files.map(file => {
          if (file.name === 'b.png') return { name: file.name, status: 'failed', error: 'disk full' }
          return { name: file.name, status: 'skipped' }
        })
      })
    })

    expect(run.results).toMatchObject([
      { tag: 'a', status: 'failed', stage: 'render', error: 'render boom' },
      { tag: 'b', status: 'failed', stage: 'write', error: 'disk full' },
      { tag: 'c', status: 'skipped' }
    ])
    expect(run).toMatchObject({ saved: 0, skipped: 1, failed: 2 })
  })

  it('整批写入抛错时本批记为写入失败，后续批次继续', async () => {
    const writes: string[][] = []
    const run = await runExport<string>({
      items: items(['a', 'b', 'c']),
      batchSize: 1,
      render: async item => ({ name: `${item.tag}.png`, data: item.tag }),
      writeBatch: async files => {
        writes.push(files.map(file => file.name))
        if (files.some(file => file.name === 'a.png')) throw new Error('ipc down')
        return { outcomes: savedOutcomes(files) }
      }
    })

    expect(writes).toEqual([['a.png'], ['b.png'], ['c.png']])
    expect(run.results[0]).toMatchObject({ tag: 'a', status: 'failed', stage: 'write', error: 'ipc down' })
    expect(run.saved).toBe(2)
  })

  it('主进程缺少对应写入结果时按写入失败处理', async () => {
    const run = await runExport<string>({
      items: items(['a']),
      batchSize: 1,
      render: async item => ({ name: `${item.tag}.png`, data: item.tag }),
      writeBatch: async () => ({ outcomes: [] })
    })

    expect(run.results[0]).toMatchObject({ status: 'failed', stage: 'write' })
  })

  it('用户取消时保留并写入本批已渲染的图片，不再处理后续项', async () => {
    const rendered: string[] = []
    const writes: string[][] = []
    const run = await runExport<string>({
      items: items(['a', 'b', 'c']),
      batchSize: 5,
      render: async item => {
        rendered.push(item.tag)
        return { name: `${item.tag}.png`, data: item.tag }
      },
      writeBatch: async files => {
        writes.push(files.map(file => file.name))
        return { outcomes: savedOutcomes(files) }
      },
      isCanceled: () => rendered.includes('b')
    })

    expect(rendered).toEqual(['a', 'b'])
    expect(writes).toEqual([['a.png', 'b.png']])
    expect(run.results.map(result => result.tag)).toEqual(['a', 'b'])
    expect(run.canceled).toBe(true)
    expect(run.saved).toBe(2)
  })

  it('处理同批重名，并把最终文件名反馈给写入阶段', async () => {
    const used = new Set<string>()
    const writes: string[][] = []
    const run = await runExport<string>({
      items: items(['a', 'a']),
      batchSize: 2,
      render: async () => ({ name: 'same.png', data: 'x' }),
      writeBatch: async files => {
        writes.push(files.map(file => file.name))
        return { outcomes: savedOutcomes(files) }
      },
      uniqueName: name => {
        if (!used.has(name)) {
          used.add(name)
          return name
        }
        let i = 2
        while (used.has(`same-${i}.png`)) i++
        const next = `same-${i}.png`
        used.add(next)
        return next
      }
    })

    expect(writes).toEqual([['same.png', 'same-2.png']])
    expect(run.results.map(result => result.name)).toEqual(['same.png', 'same-2.png'])
  })

  it('只对渲染成功的项上报进度', async () => {
    const progress = vi.fn()
    await runExport<string>({
      items: items(['a', 'b', 'c']),
      batchSize: 2,
      render: async item => {
        if (item.tag === 'b') throw new Error('nope')
        return { name: `${item.tag}.png`, data: item.tag }
      },
      writeBatch: async files => ({ outcomes: savedOutcomes(files) }),
      onProgress: progress
    })

    expect(progress.mock.calls).toEqual([[1, 3], [2, 3]])
  })

  it('没有任务时不渲染也不写入', async () => {
    const render = vi.fn()
    const writeBatch = vi.fn()
    const run = await runExport<string>({ items: [], batchSize: 20, render, writeBatch })

    expect(render).not.toHaveBeenCalled()
    expect(writeBatch).not.toHaveBeenCalled()
    expect(run).toEqual({ results: [], saved: 0, skipped: 0, failed: 0, canceled: false })
  })
})
