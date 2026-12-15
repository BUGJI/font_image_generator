// 生成可重复、可自由分发的最小字体 / TTC 样本，供单元测试、E2E 与性能基准共用。
// 不依赖机器上的系统字体，也不包含第三方字体数据。

export interface FixtureFontOptions {
  family: string
  style?: string
  /** 字形的水平步进宽度，不同字体面使用不同值可直观看到渲染差异 */
  advance?: number
  weightClass?: number
}

const UNITS_PER_EM = 1000

function align4(value: number) {
  return (value + 3) & ~3
}

function tableChecksum(buf: Buffer): number {
  let sum = 0
  for (let i = 0; i < buf.length; i += 4) {
    const word = (
      ((buf[i] ?? 0) << 24) |
      ((buf[i + 1] ?? 0) << 16) |
      ((buf[i + 2] ?? 0) << 8) |
      (buf[i + 3] ?? 0)
    ) >>> 0
    sum = (sum + word) >>> 0
  }
  return sum
}

function encodeUtf16Be(text: string): Buffer {
  const buf = Buffer.alloc(text.length * 2)
  for (let i = 0; i < text.length; i++) {
    buf.writeUInt16BE(text.charCodeAt(i), i * 2)
  }
  return buf
}

function buildNameTable(family: string, style: string): Buffer {
  const full = style.toLowerCase() === 'regular' ? family : `${family} ${style}`
  const postscript = full.replace(/[^A-Za-z0-9]/g, '')
  const entries: Array<[number, string]> = [
    [1, family],
    [2, style],
    [3, `${full}:fixture`],
    [4, full],
    [5, 'Version 1.000'],
    [6, postscript || 'FixtureFont'],
    [16, family],
    [17, style]
  ]
  const records = entries
    .map(([nameID, text]) => ({ platformID: 3, encodingID: 1, languageID: 0x0409, nameID, data: encodeUtf16Be(text) }))
    .sort((a, b) =>
      a.platformID - b.platformID ||
      a.encodingID - b.encodingID ||
      a.languageID - b.languageID ||
      a.nameID - b.nameID
    )
  const stringOffset = 6 + records.length * 12
  const table = Buffer.alloc(stringOffset + records.reduce((sum, record) => sum + record.data.length, 0))
  table.writeUInt16BE(0, 0)
  table.writeUInt16BE(records.length, 2)
  table.writeUInt16BE(stringOffset, 4)
  let cursor = stringOffset
  records.forEach((record, index) => {
    const off = 6 + index * 12
    table.writeUInt16BE(record.platformID, off)
    table.writeUInt16BE(record.encodingID, off + 2)
    table.writeUInt16BE(record.languageID, off + 4)
    table.writeUInt16BE(record.nameID, off + 6)
    table.writeUInt16BE(record.data.length, off + 8)
    table.writeUInt16BE(cursor - stringOffset, off + 10)
    record.data.copy(table, cursor)
    cursor += record.data.length
  })
  return table
}

function buildCmapTable(): Buffer {
  const segCount = 2
  const subtableLength = 16 + segCount * 8
  const table = Buffer.alloc(12 + subtableLength)
  // cmap header：一个 Windows Unicode BMP (3,1) 子表
  table.writeUInt16BE(0, 0)
  table.writeUInt16BE(1, 2)
  table.writeUInt16BE(3, 4)
  table.writeUInt16BE(1, 6)
  table.writeUInt32BE(12, 8)

  const off = 12
  table.writeUInt16BE(4, off)
  table.writeUInt16BE(subtableLength, off + 2)
  table.writeUInt16BE(0, off + 4)
  table.writeUInt16BE(segCount * 2, off + 6)
  const searchRange = 4
  const entrySelector = 1
  table.writeUInt16BE(searchRange, off + 8)
  table.writeUInt16BE(entrySelector, off + 10)
  table.writeUInt16BE(segCount * 2 - searchRange, off + 12)

  const endCodes = off + 14
  const startCodes = endCodes + segCount * 2 + 2
  const idDeltas = startCodes + segCount * 2
  const idRangeOffsets = idDeltas + segCount * 2
  // 0x20..0x7E -> glyph 1..95；末尾 0xFFFF 固定段
  table.writeUInt16BE(0x007e, endCodes)
  table.writeUInt16BE(0xffff, endCodes + 2)
  table.writeUInt16BE(0, endCodes + 4)
  table.writeUInt16BE(0x0020, startCodes)
  table.writeUInt16BE(0xffff, startCodes + 2)
  table.writeUInt16BE((1 - 0x20) & 0xffff, idDeltas)
  table.writeUInt16BE(1, idDeltas + 2)
  table.writeUInt16BE(0, idRangeOffsets)
  table.writeUInt16BE(0, idRangeOffsets + 2)
  return table
}

function buildGlyph(advance: number, empty: boolean): Buffer {
  if (empty) return Buffer.alloc(0)
  const left = Math.round(advance * 0.12)
  const right = Math.round(advance * 0.88)
  const bottom = 0
  const top = 700
  const buf = Buffer.alloc(36)
  buf.writeInt16BE(1, 0) // numberOfContours
  buf.writeInt16BE(left, 2)
  buf.writeInt16BE(bottom, 4)
  buf.writeInt16BE(right, 6)
  buf.writeInt16BE(top, 8)
  buf.writeUInt16BE(3, 10) // endPtsOfContours[0]
  buf.writeUInt16BE(0, 12) // instructionLength
  // 4 个 on-curve 点，均使用 16 位坐标增量
  buf.writeUInt8(0x01, 14)
  buf.writeUInt8(0x01, 15)
  buf.writeUInt8(0x01, 16)
  buf.writeUInt8(0x01, 17)
  let off = 18
  const xCoords = [left, left, right, right]
  let prev = 0
  for (const x of xCoords) {
    buf.writeInt16BE(x - prev, off)
    off += 2
    prev = x
  }
  const yCoords = [bottom, top, top, bottom]
  prev = 0
  for (const y of yCoords) {
    buf.writeInt16BE(y - prev, off)
    off += 2
    prev = y
  }
  return buf
}

export function buildMinimalFont(options: FixtureFontOptions): Buffer {
  const family = options.family
  const style = options.style ?? 'Regular'
  const advance = options.advance ?? 600
  const weightClass = options.weightClass ?? (style.toLowerCase().includes('bold') ? 700 : 400)
  const charCount = 0x7e - 0x20 + 1 // 95 个可打印 ASCII 字符
  const numGlyphs = charCount + 1 // .notdef + 0x20..0x7E

  const glyphs: Buffer[] = []
  glyphs.push(buildGlyph(advance, false)) // .notdef
  for (let cp = 0x20; cp <= 0x7e; cp++) {
    glyphs.push(buildGlyph(advance, cp === 0x20))
  }
  const glyf = Buffer.concat(glyphs)
  const loca = Buffer.alloc((numGlyphs + 1) * 2)
  let glyphOffset = 0
  glyphs.forEach((glyph, index) => {
    loca.writeUInt16BE(glyphOffset / 2, index * 2)
    glyphOffset += glyph.length
  })
  loca.writeUInt16BE(glyphOffset / 2, numGlyphs * 2)

  const maxp = Buffer.alloc(32)
  maxp.writeUInt32BE(0x00010000, 0)
  maxp.writeUInt16BE(numGlyphs, 4)
  maxp.writeUInt16BE(4, 6) // maxPoints
  maxp.writeUInt16BE(1, 8) // maxContours
  maxp.writeUInt16BE(1, 12) // maxZones
  maxp.writeUInt16BE(0, 28) // maxComponentDepth

  const hmtx = Buffer.alloc(numGlyphs * 4)
  for (let i = 0; i < numGlyphs; i++) {
    const glyphAdvance = i === 1 ? Math.round(advance * 0.5) : advance
    hmtx.writeUInt16BE(glyphAdvance, i * 4)
    hmtx.writeInt16BE(i === 1 ? 0 : Math.round(advance * 0.12), i * 4 + 2)
  }

  const hhea = Buffer.alloc(36)
  hhea.writeUInt32BE(0x00010000, 0)
  hhea.writeInt16BE(800, 4) // ascender
  hhea.writeInt16BE(-200, 6) // descender
  hhea.writeInt16BE(0, 8) // lineGap
  hhea.writeUInt16BE(advance, 10) // advanceWidthMax
  hhea.writeInt16BE(0, 12)
  hhea.writeInt16BE(0, 14)
  hhea.writeInt16BE(advance, 16)
  hhea.writeInt16BE(1, 18) // caretSlopeRise
  hhea.writeInt16BE(0, 20)
  hhea.writeInt16BE(0, 22)
  hhea.writeInt16BE(0, 24)
  hhea.writeInt16BE(0, 26)
  hhea.writeInt16BE(0, 28)
  hhea.writeInt16BE(0, 30)
  hhea.writeInt16BE(0, 32)
  hhea.writeUInt16BE(numGlyphs, 34) // numberOfHMetrics

  const head = Buffer.alloc(54)
  head.writeUInt32BE(0x00010000, 0)
  head.writeUInt32BE(0x00010000, 4)
  head.writeUInt32BE(0, 8) // checkSumAdjustment，稍后回填
  head.writeUInt32BE(0x5f0f3cf5, 12)
  head.writeUInt16BE(0x000b, 16)
  head.writeUInt16BE(UNITS_PER_EM, 18)
  head.writeUInt32BE(0, 20)
  head.writeUInt32BE(0, 24)
  const left = Math.round(advance * 0.12)
  const right = Math.round(advance * 0.88)
  head.writeInt16BE(left, 36)
  head.writeInt16BE(0, 38)
  head.writeInt16BE(right, 40)
  head.writeInt16BE(700, 42)
  head.writeUInt16BE(weightClass >= 700 ? 0x0020 : 0x0040, 44) // macStyle
  head.writeUInt16BE(8, 46)
  head.writeInt16BE(2, 48)
  head.writeInt16BE(0, 50) // indexToLocFormat = short
  head.writeInt16BE(0, 52)

  const os2 = Buffer.alloc(96)
  os2.writeUInt16BE(4, 0)
  os2.writeInt16BE(advance, 2)
  os2.writeUInt16BE(weightClass, 4)
  os2.writeUInt16BE(5, 6)
  os2.writeUInt16BE(0, 8)
  os2.writeInt16BE(650, 10)
  os2.writeInt16BE(600, 12)
  os2.writeInt16BE(0, 14)
  os2.writeInt16BE(75, 16)
  os2.writeInt16BE(650, 18)
  os2.writeInt16BE(600, 20)
  os2.writeInt16BE(0, 22)
  os2.writeInt16BE(350, 24)
  os2.writeInt16BE(50, 26)
  os2.writeInt16BE(250, 28)
  os2.writeInt16BE(0, 30)
  os2.writeUInt32BE(1, 42)
  os2.write('E2EF', 58, 4, 'latin1')
  os2.writeUInt16BE(weightClass >= 700 ? 0x0020 : 0x0040, 62)
  os2.writeUInt16BE(0x0020, 64)
  os2.writeUInt16BE(0x007e, 66)
  os2.writeInt16BE(800, 68)
  os2.writeInt16BE(-200, 70)
  os2.writeInt16BE(0, 72)
  os2.writeUInt16BE(800, 74)
  os2.writeUInt16BE(200, 76)
  os2.writeUInt32BE(1, 78)
  os2.writeUInt32BE(0, 82)
  os2.writeInt16BE(500, 86)
  os2.writeInt16BE(700, 88)
  os2.writeUInt16BE(0, 90)
  os2.writeUInt16BE(0x0020, 92)
  os2.writeUInt16BE(0, 94)

  const post = Buffer.alloc(32)
  post.writeUInt32BE(0x00030000, 0)
  post.writeInt32BE(0, 4)
  post.writeInt16BE(-100, 8)
  post.writeInt16BE(50, 10)
  post.writeUInt32BE(0, 12)
  post.writeUInt32BE(0, 16)
  post.writeUInt32BE(0, 20)
  post.writeUInt32BE(0, 24)
  post.writeUInt32BE(0, 28)

  const tables: Array<{ tag: string; data: Buffer }> = [
    { tag: 'OS/2', data: os2 },
    { tag: 'cmap', data: buildCmapTable() },
    { tag: 'glyf', data: glyf },
    { tag: 'head', data: head },
    { tag: 'hhea', data: hhea },
    { tag: 'hmtx', data: hmtx },
    { tag: 'loca', data: loca },
    { tag: 'maxp', data: maxp },
    { tag: 'name', data: buildNameTable(family, style) },
    { tag: 'post', data: post }
  ]
  tables.sort((a, b) => Buffer.compare(Buffer.from(a.tag, 'latin1'), Buffer.from(b.tag, 'latin1')))

  const numTables = tables.length
  const headerSize = 12 + numTables * 16
  const offsets: number[] = []
  let cursor = headerSize
  for (const table of tables) {
    cursor = align4(cursor)
    offsets.push(cursor)
    cursor += table.data.length
  }
  const font = Buffer.alloc(align4(cursor))
  // sfnt header
  font.writeUInt32BE(0x00010000, 0)
  font.writeUInt16BE(numTables, 4)
  let entrySelector = 0
  while ((1 << (entrySelector + 1)) <= numTables) entrySelector++
  const searchRange = (1 << entrySelector) * 16
  font.writeUInt16BE(searchRange, 6)
  font.writeUInt16BE(entrySelector, 8)
  font.writeUInt16BE(numTables * 16 - searchRange, 10)

  tables.forEach((table, index) => {
    const recOff = 12 + index * 16
    font.write(table.tag, recOff, 4, 'latin1')
    font.writeUInt32BE(tableChecksum(table.data), recOff + 4)
    font.writeUInt32BE(offsets[index], recOff + 8)
    font.writeUInt32BE(table.data.length, recOff + 12)
    table.data.copy(font, offsets[index])
  })

  const headIndex = tables.findIndex(table => table.tag === 'head')
  const adjustment = (0xb1b0afba - tableChecksum(font)) >>> 0
  font.writeUInt32BE(adjustment, offsets[headIndex] + 8)
  return font
}

/** 把多个独立 sfnt 打包成 TTC/OTC 容器；每个字体面保留自己的表数据 */
export function buildFontCollection(fonts: Buffer[]): Buffer {
  if (fonts.length === 0) throw new Error('collection needs at least one face')
  const headerSize = 12 + fonts.length * 4
  const faceBuffers: Buffer[] = []
  const offsets: number[] = []
  let cursor = align4(headerSize)
  for (const font of fonts) {
    const copy = Buffer.from(font)
    const numTables = copy.readUInt16BE(4)
    const baseOffset = cursor
    for (let i = 0; i < numTables; i++) {
      const recOff = 12 + i * 16
      const oldOffset = copy.readUInt32BE(recOff + 8)
      copy.writeUInt32BE(oldOffset + baseOffset, recOff + 8)
    }
    offsets.push(baseOffset)
    faceBuffers.push(copy)
    cursor = align4(baseOffset + copy.length)
  }
  const out = Buffer.alloc(cursor)
  out.write('ttcf', 0, 4, 'latin1')
  out.writeUInt32BE(0x00010000, 4)
  out.writeUInt32BE(fonts.length, 8)
  offsets.forEach((offset, index) => out.writeUInt32BE(offset, 12 + index * 4))
  faceBuffers.forEach((buffer, index) => buffer.copy(out, offsets[index]))
  return out
}

export const FIXTURE_SANS = () => buildMinimalFont({ family: 'FontGen Fixture Sans', style: 'Regular', advance: 600 })
export const FIXTURE_SERIF = () => buildMinimalFont({ family: 'FontGen Fixture Serif', style: 'Bold', advance: 820, weightClass: 700 })
export const FIXTURE_COLLECTION = () => buildFontCollection([FIXTURE_SANS(), FIXTURE_SERIF()])
