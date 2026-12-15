import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { extractFontFace, readFontFaces, readSystemFontFace, scanFontDirs } from '../fonts'
import {
  FIXTURE_COLLECTION,
  FIXTURE_SANS,
  FIXTURE_SERIF,
  buildFontCollection,
  buildMinimalFont
} from '../../../tests/helpers/fontFixture'

let root: string
let fontsDir: string

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'fontgen-faces-'))
  fontsDir = join(root, 'fonts')
  await mkdir(fontsDir, { recursive: true })
})

afterEach(async () => {
  await rm(root, { recursive: true, force: true })
})

describe('TTC/OTC 多字体面解析', () => {
  it('按 faceIndex 分别读取 name 表，不把多个字体的名称合并', async () => {
    const file = join(fontsDir, 'fixture.ttc')
    await writeFile(file, FIXTURE_COLLECTION())

    const faces = await readFontFaces(file, 0x0409)

    expect(faces).toHaveLength(2)
    expect(faces[0]).toMatchObject({
      faceIndex: 0,
      familyName: 'FontGen Fixture Sans',
      localizedName: 'FontGen Fixture Sans',
      styleName: 'Regular'
    })
    expect(faces[1]).toMatchObject({
      faceIndex: 1,
      familyName: 'FontGen Fixture Serif',
      localizedName: 'FontGen Fixture Serif',
      styleName: 'Bold'
    })
  })

  it('普通 TTF 仍返回单个 face 0', async () => {
    const file = join(fontsDir, 'single.ttf')
    await writeFile(file, FIXTURE_SANS())

    const faces = await readFontFaces(file)

    expect(faces).toHaveLength(1)
    expect(faces[0]).toMatchObject({
      faceIndex: 0,
      familyName: 'FontGen Fixture Sans',
      styleName: 'Regular'
    })
  })

  it('扫描结果为每个字体面生成独立条目和稳定 id，并支持增量缓存', async () => {
    const ttc = join(fontsDir, 'multi.ttc')
    const ttf = join(fontsDir, 'single.ttf')
    await writeFile(ttc, FIXTURE_COLLECTION())
    await writeFile(ttf, FIXTURE_SANS())
    const cacheFile = join(root, 'cache.json')

    const cold = await scanFontDirs([fontsDir], 0x0409, cacheFile)

    expect(cold).toHaveLength(3)
    const collectionFaces = cold.filter(font => font.path === ttc)
    expect(collectionFaces).toHaveLength(2)
    expect(collectionFaces[0]).toMatchObject({
      id: `${ttc}#0`,
      faceIndex: 0,
      familyName: 'FontGen Fixture Sans',
      styleName: 'Regular'
    })
    expect(collectionFaces[1]).toMatchObject({
      id: `${ttc}#1`,
      faceIndex: 1,
      familyName: 'FontGen Fixture Serif',
      styleName: 'Bold'
    })
    const single = cold.find(font => font.path === ttf)
    expect(single).toMatchObject({ id: `${ttf}#0`, faceIndex: 0 })

    // 第二次命中缓存，结果和 id 完全一致
    const warm = await scanFontDirs([fontsDir], 0x0409, cacheFile)
    expect(warm).toEqual(cold)

    // 缓存文件是版本 3，并保存了每个字体面
    const rawCache = JSON.parse(await readFile(cacheFile, 'utf8'))
    expect(rawCache.version).toBe(3)
    expect(rawCache.fonts.filter((font: { path: string }) => font.path === ttc)).toHaveLength(2)
  })

  it('无 name 表的容器也回退为单条记录，不丢文件', async () => {
    const broken = join(fontsDir, 'broken.ttc')
    await writeFile(broken, Buffer.from('not-a-font'))
    const result = await scanFontDirs([fontsDir])
    expect(result).toHaveLength(1)
    expect(result[0]).toMatchObject({ path: broken, faceIndex: 0, name: 'broken' })
  })
})

describe('从 TTC/OTC 抽取可独立加载的字体面', () => {
  it('抽取每个 face 后都是独立 sfnt，且包含对应的 name 表', async () => {
    const file = join(fontsDir, 'fixture.otc')
    await writeFile(file, FIXTURE_COLLECTION())

    for (const [index, family, style] of [
      [0, 'FontGen Fixture Sans', 'Regular'],
      [1, 'FontGen Fixture Serif', 'Bold']
    ] as const) {
      const result = await readSystemFontFace(file, index)
      expect(result.ok).toBe(true)
      if (!result.ok) continue
      const buf = Buffer.from(result.data)
      expect(buf.toString('latin1', 0, 4)).not.toBe('ttcf')
      // 独立字体的第一个 sfnt 版本应为 TrueType 0x00010000
      expect(buf.readUInt32BE(0)).toBe(0x00010000)
      const numTables = buf.readUInt16BE(4)
      expect(buf.toString('latin1', 12, 16)).not.toBe('')
      // 表目录中的 offset/length 必须都在抽取结果内
      for (let i = 0; i < numTables; i++) {
        const rec = 12 + i * 16
        const offset = buf.readUInt32BE(rec + 8)
        const length = buf.readUInt32BE(rec + 12)
        expect(offset + length).toBeLessThanOrEqual(buf.length)
      }
      // 用抽取出的字体再解析一次，确认是所选字体面
      const roundTrip = join(fontsDir, `face-${index}.ttf`)
      await writeFile(roundTrip, buf)
      const [face] = await readFontFaces(roundTrip)
      expect(face).toMatchObject({
        faceIndex: 0,
        familyName: family,
        styleName: style
      })
    }
  })

  it('普通 TTF 在 faceIndex=0 时原样返回，无效字体面索引返回失败', async () => {
    const file = join(fontsDir, 'single.ttf')
    const content = Buffer.from(FIXTURE_SANS())
    await writeFile(file, content)

    const single = await readSystemFontFace(file, 0)
    expect(single.ok).toBe(true)
    if (single.ok) expect(Buffer.from(single.data)).toEqual(content)

    expect(await readSystemFontFace(file, 1)).toEqual({ ok: false, code: 'read-failed' })

    const ttc = join(fontsDir, 'multi.ttc')
    await writeFile(ttc, FIXTURE_COLLECTION())
    expect(await readSystemFontFace(ttc, 2)).toEqual({ ok: false, code: 'read-failed' })
    expect(await readSystemFontFace(ttc, -1)).toEqual({ ok: false, code: 'read-failed' })
  })

  it('extractFontFace 拒绝截断的表数据', () => {
    const collection = FIXTURE_COLLECTION()
    const truncated = collection.subarray(0, methodLength(collection))
    expect(extractFontFace(truncated, 0)).toBeNull()
    expect(extractFontFace(collection, 0)).not.toBeNull()
  })

  it('支持仅含单面的集合容器', () => {
    const collection = buildFontCollection([
      buildMinimalFont({ family: 'Solo Fixture', style: 'Regular', advance: 500 }),
      FIXTURE_SERIF()
    ])
    const extracted = extractFontFace(collection, 0)
    expect(extracted).not.toBeNull()
    expect(extracted!.toString('latin1', 0, 4)).not.toBe('ttcf')
  })
})

function methodLength(collection: Buffer) {
  // 找到第一个字体面的表目录结束位置并截断到那里，模拟损坏文件
  const sfntOffset = collection.readUInt32BE(12)
  const numTables = collection.readUInt16BE(sfntOffset + 4)
  return sfntOffset + 12 + numTables * 16 - 1
}
