import { mkdir, mkdtemp, readFile, rename, rm, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { scanFontDirs, type FontNames } from '../fonts'

let root: string
let fontsDir: string
let cacheFile: string
let clock: number

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'fontgen-scan-'))
  fontsDir = join(root, 'fonts')
  cacheFile = join(root, 'cache', 'fonts-cache.json')
  await mkdir(fontsDir, { recursive: true })
  clock = 1_700_000_000
})

afterEach(async () => {
  await rm(root, { recursive: true, force: true })
})

interface Parser {
  parse: (path: string, lang?: number) => Promise<FontNames>
  calls: string[]
}

/** 用文件内容冒充 name 表：内容变了，解析结果就必须跟着变 */
function contentParser(): Parser {
  const calls: string[] = []
  const parse = async (path: string, _lang?: number): Promise<FontNames> => {
    calls.push(path)
    const content = (await readFile(path, 'utf8')).trim()
    return { familyName: `family:${content}`, localizedName: null, styleName: null }
  }
  return { parse, calls }
}

async function putFont(relative: string, content: string): Promise<string> {
  const file = join(fontsDir, relative)
  await mkdir(dirname(file), { recursive: true })
  await writeFile(file, content)
  await utimes(file, clock, clock)
  clock += 1
  return file
}

describe('scanFontDirs 增量扫描缓存', () => {
  it('冷扫描解析所有字体并写入缓存', async () => {
    const a = await putFont('a.ttf', 'aaaa')
    const b = await putFont('sub/b.otf', 'bbbb')
    const parser = contentParser()

    const result = await scanFontDirs([fontsDir], undefined, cacheFile, { parseFont: parser.parse })

    expect(result).toEqual([
      {
        id: `${a}#0`,
        path: a,
        faceIndex: 0,
        name: 'family:aaaa',
        familyName: 'family:aaaa',
        styleName: undefined
      },
      {
        id: `${b}#0`,
        path: b,
        faceIndex: 0,
        name: 'family:bbbb',
        familyName: 'family:bbbb',
        styleName: undefined
      }
    ])
    expect(parser.calls.sort()).toEqual([a, b].sort())
    expect(await readFile(cacheFile, 'utf8')).toContain('family:aaaa')
  })

  it('没有变化时命中缓存，不重新解析任何字体', async () => {
    await putFont('a.ttf', 'aaaa')
    await putFont('sub/b.otf', 'bbbb')
    const first = contentParser()
    const cold = await scanFontDirs([fontsDir], undefined, cacheFile, { parseFont: first.parse })

    const second = contentParser()
    const warm = await scanFontDirs([fontsDir], undefined, cacheFile, { parseFont: second.parse })

    expect(second.calls).toEqual([])
    expect(warm).toEqual(cold)
  })

  it('同路径替换文件内容后（数量与目录 mtime 都不变）重新解析该文件', async () => {
    const a = await putFont('a.ttf', 'aaaa')
    const b = await putFont('sub/b.otf', 'bbbb')
    await scanFontDirs([fontsDir], undefined, cacheFile, { parseFont: contentParser().parse })

    await writeFile(a, 'zzzz')
    await utimes(a, clock, clock)
    clock += 1

    const parser = contentParser()
    const result = await scanFontDirs([fontsDir], undefined, cacheFile, { parseFont: parser.parse })

    expect(parser.calls).toEqual([a])
    expect(result.find(font => font.path === a)?.name).toBe('family:zzzz')
    expect(result.find(font => font.path === b)?.name).toBe('family:bbbb')
  })

  it('子目录新增字体时只解析新文件', async () => {
    await putFont('a.ttf', 'aaaa')
    await scanFontDirs([fontsDir], undefined, cacheFile, { parseFont: contentParser().parse })

    const c = await putFont('sub/deep/c.ttf', 'cccc')
    const parser = contentParser()
    const result = await scanFontDirs([fontsDir], undefined, cacheFile, { parseFont: parser.parse })

    expect(parser.calls).toEqual([c])
    expect(result.map(font => font.path)).toContain(c)
    expect(result).toHaveLength(2)
  })

  it('文件重命名（数量不变）后更新路径且不沿用旧条目', async () => {
    const a = await putFont('a.ttf', 'aaaa')
    const b = await putFont('sub/b.otf', 'bbbb')
    await scanFontDirs([fontsDir], undefined, cacheFile, { parseFont: contentParser().parse })

    const renamed = join(fontsDir, 'sub', 'renamed.otf')
    await rename(b, renamed)

    const parser = contentParser()
    const result = await scanFontDirs([fontsDir], undefined, cacheFile, { parseFont: parser.parse })

    expect(parser.calls).toEqual([renamed])
    expect(result.map(font => font.path).sort()).toEqual([a, renamed].sort())
    expect(result.some(font => font.path === b)).toBe(false)
  })

  it('删除字体后从结果中移除', async () => {
    const a = await putFont('a.ttf', 'aaaa')
    const b = await putFont('sub/b.otf', 'bbbb')
    await scanFontDirs([fontsDir], undefined, cacheFile, { parseFont: contentParser().parse })

    await rm(b)
    const parser = contentParser()
    const result = await scanFontDirs([fontsDir], undefined, cacheFile, { parseFont: parser.parse })

    expect(parser.calls).toEqual([])
    expect(result.map(font => font.path)).toEqual([a])
  })

  it('缓存命中结果与冷扫描结果一致', async () => {
    await putFont('a.ttf', 'aaaa')
    await putFont('sub/b.otf', 'bbbb')
    const warmSource = contentParser()
    const warm = await scanFontDirs([fontsDir], undefined, cacheFile, { parseFont: warmSource.parse })

    await rm(cacheFile)
    const coldSource = contentParser()
    const cold = await scanFontDirs([fontsDir], undefined, cacheFile, { parseFont: coldSource.parse })

    expect(coldSource.calls.sort()).toEqual(warmSource.calls.sort())
    expect(cold).toEqual(warm)
  })

  it('切换语言后重新解析（本地化名称与语言相关）', async () => {
    await putFont('a.ttf', 'aaaa')
    await scanFontDirs([fontsDir], 0x0804, cacheFile, { parseFont: contentParser().parse })

    const parser = contentParser()
    await scanFontDirs([fontsDir], 0x0411, cacheFile, { parseFont: parser.parse })

    expect(parser.calls).toHaveLength(1)
  })

  it('忽略旧版本缓存并重新扫描', async () => {
    const a = await putFont('a.ttf', 'aaaa')
    await mkdir(dirname(cacheFile), { recursive: true })
    await writeFile(cacheFile, JSON.stringify({ version: 1, language: null, dirs: {}, fonts: [] }))

    const parser = contentParser()
    const result = await scanFontDirs([fontsDir], undefined, cacheFile, { parseFont: parser.parse })

    expect(parser.calls).toEqual([a])
    expect(result).toHaveLength(1)
  })

  it('目录扫描时不存在、之后被创建的情况也能发现', async () => {
    const extraDir = join(root, 'extra')
    const parser = contentParser()
    expect(await scanFontDirs([extraDir], undefined, cacheFile, { parseFont: parser.parse })).toEqual([])

    await mkdir(extraDir, { recursive: true })
    const extra = join(extraDir, 'x.ttf')
    await writeFile(extra, 'xxxx')
    await utimes(extra, clock, clock)

    const result = await scanFontDirs([extraDir], undefined, cacheFile, { parseFont: parser.parse })
    expect(result.map(font => font.path)).toEqual([extra])
  })

  it('扫描根目录配置变化时不会命中旧缓存', async () => {
    await putFont('a.ttf', 'aaaa')
    await scanFontDirs([fontsDir], undefined, cacheFile, { parseFont: contentParser().parse })

    const extraDir = join(root, 'extra')
    await mkdir(extraDir, { recursive: true })
    const extra = join(extraDir, 'x.ttf')
    await writeFile(extra, 'xxxx')
    await utimes(extra, clock, clock)

    const parser = contentParser()
    const result = await scanFontDirs(
      [fontsDir, extraDir],
      undefined,
      cacheFile,
      { parseFont: parser.parse }
    )

    expect(result.map(font => font.path)).toContain(extra)
    // 未变化的字体仍然走增量复用
    expect(parser.calls).toEqual([extra])
  })
})
