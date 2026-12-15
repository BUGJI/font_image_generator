import { afterEach, describe, expect, it } from 'vitest'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import JSZip from 'jszip'
import { crc32, writeZipFromFiles } from '../zipStream'

const dirs: string[] = []

async function makeTempDir() {
  const dir = await mkdtemp(join(tmpdir(), 'fontgen-zip-test-'))
  dirs.push(dir)
  return dir
}

afterEach(async () => {
  while (dirs.length > 0) {
    const dir = dirs.pop()!
    await rm(dir, { recursive: true, force: true })
  }
})

describe('crc32', () => {
  it('matches known CRC32 values', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926)
    expect(crc32(new TextEncoder().encode(''))).toBe(0)
    // 分段计算与一次性计算一致
    const data = new TextEncoder().encode('font generate')
    const a = crc32(data.slice(0, 4))
    expect(crc32(data.slice(4), a)).toBe(crc32(data))
  })
})

describe('writeZipFromFiles', () => {
  it('writes a valid store-mode archive readable by JSZip', async () => {
    const dir = await makeTempDir()
    const a = join(dir, 'a.png')
    const b = join(dir, 'b.png')
    const bytesA = new Uint8Array([1, 2, 3, 4, 250, 0, 128, 255])
    const bytesB = new TextEncoder().encode('second image')
    await writeFile(a, bytesA)
    await writeFile(b, bytesB)
    const target = join(dir, 'out.zip')

    const size = await writeZipFromFiles(target, [
      { name: '001.png', path: a },
      { name: '文本-002.png', path: b }
    ])
    const raw = await readFile(target)
    expect(raw.length).toBe(size)

    const zip = await JSZip.loadAsync(raw)
    expect(Object.keys(zip.files).sort()).toEqual(['001.png', '文本-002.png'].sort())
    expect(await zip.file('001.png')!.async('uint8array')).toEqual(bytesA)
    expect(await zip.file('文本-002.png')!.async('string')).toBe('second image')
  })

  it('writes a valid empty archive', async () => {
    const dir = await makeTempDir()
    const target = join(dir, 'empty.zip')
    await writeZipFromFiles(target, [])
    const zip = await JSZip.loadAsync(await readFile(target))
    expect(Object.keys(zip.files)).toEqual([])
  })
})
