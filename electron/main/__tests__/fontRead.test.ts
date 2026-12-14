import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { readSystemFont, type FontFileHandle } from '../fonts'
import { FONT_BYTE_LIMIT } from '../../shared/ipc'

let root: string

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), 'fontgen-read-'))
})

afterAll(async () => {
  await rm(root, { recursive: true, force: true })
})

interface FakeOptions {
  /** fstat 报告的大小 */
  size: number
  content?: Buffer
  mtimeMs?: number
  /** 第二次 stat（读完后的确认）返回的结果 */
  after?: { size: number; mtimeMs: number }
  /** 单次 read 最多返回多少字节，用于模拟分片读取 */
  readLimitPerCall?: number
}

function fakeHandle(options: FakeOptions) {
  const reads: number[] = []
  let statCalls = 0
  let closed = false
  const content = options.content ?? Buffer.alloc(options.size)
  const mtimeMs = options.mtimeMs ?? 1
  const handle: FontFileHandle = {
    async stat() {
      statCalls++
      if (statCalls > 1 && options.after) return options.after
      return { size: options.size, mtimeMs }
    },
    async read(buffer, offset, length, position) {
      reads.push(length)
      const available = Math.max(0, content.length - position)
      const count = Math.min(length, available, options.readLimitPerCall ?? Number.POSITIVE_INFINITY)
      content.copy(buffer, offset, position, position + count)
      return { bytesRead: count }
    },
    async close() {
      closed = true
    }
  }
  return { handle, reads, isClosed: () => closed }
}

describe('readSystemFont', () => {
  it('正常大小的字体可以读取', async () => {
    const file = join(root, 'ok.ttf')
    const content = Buffer.from('0123456789'.repeat(10))
    await writeFile(file, content)

    const result = await readSystemFont(file)

    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(Buffer.from(result.data)).toEqual(content)
  })

  it('按 fstat 大小分片读满整个文件', async () => {
    const content = Buffer.from('abcdefghij')
    const fake = fakeHandle({ size: content.length, content, readLimitPerCall: 3 })

    const result = await readSystemFont('/fake/slow.ttf', FONT_BYTE_LIMIT, {
      openFile: async () => fake.handle
    })

    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(Buffer.from(result.data).toString()).toBe('abcdefghij')
    expect(fake.reads.length).toBeGreaterThan(1)
    expect(fake.reads.reduce((sum, n) => sum + n, 0)).toBeGreaterThanOrEqual(content.length)
  })

  it('超限文件在读取内容前被拒绝，并且关闭句柄', async () => {
    const fake = fakeHandle({ size: 4096 })

    const result = await readSystemFont('/fake/big.ttf', 1024, {
      openFile: async () => fake.handle
    })

    expect(result).toEqual({
      ok: false,
      code: 'too-large',
      limitBytes: 1024,
      sizeBytes: 4096
    })
    // 关键点：没有发生任何 read
    expect(fake.reads).toEqual([])
    expect(fake.isClosed()).toBe(true)
  })

  it('真实文件中超限的字体也会被拒绝', async () => {
    const file = join(root, 'big-real.ttf')
    await writeFile(file, Buffer.alloc(2048, 1))

    const result = await readSystemFont(file, 1024)

    expect(result).toEqual({ ok: false, code: 'too-large', limitBytes: 1024, sizeBytes: 2048 })
  })

  it('大小刚好等于上限时允许读取', async () => {
    const content = Buffer.alloc(64, 7)
    const fake = fakeHandle({ size: 64, content })

    const result = await readSystemFont('/fake/edge.ttf', 64, {
      openFile: async () => fake.handle
    })

    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.data.byteLength).toBe(64)
  })

  it('文件不存在时返回 not-found', async () => {
    const result = await readSystemFont(join(root, 'missing.ttf'))
    expect(result).toEqual({ ok: false, code: 'not-found' })
  })

  it('没有读取权限时返回 permission', async () => {
    const denied = Object.assign(new Error('EACCES: permission denied'), { code: 'EACCES' })
    const result = await readSystemFont('/fake/locked.ttf', FONT_BYTE_LIMIT, {
      openFile: async () => {
        throw denied
      }
    })
    expect(result).toEqual({ ok: false, code: 'permission' })
  })

  it('读取期间文件被截断时不返回半截内容', async () => {
    const fake = fakeHandle({ size: 100, content: Buffer.alloc(40, 1) })

    const result = await readSystemFont('/fake/truncated.ttf', 1024, {
      openFile: async () => fake.handle
    })

    expect(result).toMatchObject({ ok: false, code: 'changed' })
    expect(fake.isClosed()).toBe(true)
  })

  it('读完发现文件大小或 mtime 变了时不返回内容', async () => {
    const fake = fakeHandle({
      size: 16,
      content: Buffer.alloc(16, 1),
      mtimeMs: 100,
      after: { size: 17, mtimeMs: 200 }
    })

    const result = await readSystemFont('/fake/swapped.ttf', 1024, {
      openFile: async () => fake.handle
    })

    expect(result).toEqual({ ok: false, code: 'changed', sizeBytes: 17 })
  })

  it('空文件返回 read-failed', async () => {
    const file = join(root, 'empty.ttf')
    await writeFile(file, '')
    const result = await readSystemFont(file)
    expect(result).toEqual({ ok: false, code: 'read-failed' })
  })
})
