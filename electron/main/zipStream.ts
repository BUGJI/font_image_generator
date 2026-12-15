// 流式 ZIP 打包（仅存储，不重新压缩）。
// 导出的 PNG/JPEG/WebP 本身已经压缩，直接 store 可以避免在内存里再复制一份归档数据；
// 每个条目先从磁盘流式读取计算 CRC32，再写入本地文件头 + 文件内容，最后写中央目录。

import { createReadStream, createWriteStream, type WriteStream } from 'node:fs'
import { stat, unlink } from 'node:fs/promises'

export interface ZipFileSource {
  /** ZIP 内条目名 */
  name: string
  /** 临时目录里的源文件路径 */
  path: string
}

const LOCAL_SIG = 0x04034b50
const CENTRAL_SIG = 0x02014b50
const EOCD_SIG = 0x06054b50
const EOCD64_SIG = 0x06064b50
const LOCATOR64_SIG = 0x07064b50
const ZIP64_EXTRA_ID = 0x0001
const UTF8_FLAG = 0x0800
const MAX32 = 0xffffffff
const MAX16 = 0xffff

let crcTable: Uint32Array | null = null

function getCrcTable() {
  if (crcTable) return crcTable
  const table = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) {
      c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1)
    }
    table[n] = c >>> 0
  }
  crcTable = table
  return table
}

export function crc32(data: Uint8Array, seed = 0): number {
  const table = getCrcTable()
  let crc = (seed ^ 0xffffffff) >>> 0
  for (let i = 0; i < data.length; i++) {
    crc = (table[(crc ^ data[i]) & 0xff] ^ (crc >>> 8)) >>> 0
  }
  return (crc ^ 0xffffffff) >>> 0
}

async function crc32File(path: string): Promise<number> {
  let crc = 0
  for await (const chunk of createReadStream(path)) {
    crc = crc32(chunk as Uint8Array, crc)
  }
  return crc >>> 0
}

function dosDateTime(date: Date) {
  const year = Math.max(1980, date.getFullYear())
  const time = ((date.getHours() & 0x1f) << 11)
    | ((date.getMinutes() & 0x3f) << 5)
    | Math.floor(date.getSeconds() / 2)
  const day = (((year - 1980) & 0x7f) << 9)
    | (((date.getMonth() + 1) & 0x0f) << 5)
    | (date.getDate() & 0x1f)
  return { time, day }
}

class ChunkWriter {
  private stream: WriteStream
  private errored: Error | null = null
  offset = 0

  constructor(path: string) {
    this.stream = createWriteStream(path)
    this.stream.on('error', err => {
      this.errored = err
    })
  }

  async write(buffer: Buffer): Promise<void> {
    if (this.errored) throw this.errored
    await new Promise<void>((resolve, reject) => {
      this.stream.write(buffer, err => {
        if (err) reject(err)
        else resolve()
      })
    })
    this.offset += buffer.length
  }

  async writeFile(path: string): Promise<void> {
    for await (const chunk of createReadStream(path)) {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
      if (buf.length === 0) continue
      await this.write(buf)
    }
  }

  async close(): Promise<void> {
    await new Promise<void>((resolve, reject) => {
      this.stream.end(err => {
        if (err) reject(err)
        else resolve()
      })
    })
  }
}

interface EntryRecord {
  name: Buffer
  crc: number
  size: number
  offset: number
  time: number
  day: number
}

/**
 * 将若干临时文件写成 store 模式的 ZIP。
 * 写入失败时会删除目标文件，成功时返回最终文件大小。
 */
export async function writeZipFromFiles(target: string, files: ZipFileSource[]): Promise<number> {
  const writer = new ChunkWriter(target)
  const records: EntryRecord[] = []
  const now = new Date()

  try {
    for (const file of files) {
      const info = await stat(file.path)
      const size = info.size
      const crc = await crc32File(file.path)
      const name = Buffer.from(file.name, 'utf8')
      const { time, day } = dosDateTime(now)
      const offset = writer.offset
      const needZip64 = size > MAX32

      const extra = Buffer.alloc(needZip64 ? 20 : 0)
      if (needZip64) {
        extra.writeUInt16LE(ZIP64_EXTRA_ID, 0)
        extra.writeUInt16LE(16, 2)
        extra.writeBigUInt64LE(BigInt(size), 4)
        extra.writeBigUInt64LE(BigInt(size), 12)
      }

      const header = Buffer.alloc(30)
      header.writeUInt32LE(LOCAL_SIG, 0)
      header.writeUInt16LE(needZip64 ? 45 : 20, 4)
      header.writeUInt16LE(UTF8_FLAG, 6)
      header.writeUInt16LE(0, 8)
      header.writeUInt16LE(time, 10)
      header.writeUInt16LE(day, 12)
      header.writeUInt32LE(crc, 14)
      header.writeUInt32LE(needZip64 ? MAX32 : size, 18)
      header.writeUInt32LE(needZip64 ? MAX32 : size, 22)
      header.writeUInt16LE(name.length, 26)
      header.writeUInt16LE(extra.length, 28)

      await writer.write(header)
      if (extra.length > 0) await writer.write(extra)
      await writer.write(name)
      await writer.writeFile(file.path)

      records.push({ name, crc, size, offset, time, day })
    }

    const centralOffset = writer.offset
    for (const record of records) {
      const sizeOverflow = record.size > MAX32
      const offsetOverflow = record.offset > MAX32
      const extraParts: Buffer[] = []
      if (sizeOverflow) {
        const buf = Buffer.alloc(16)
        buf.writeBigUInt64LE(BigInt(record.size), 0)
        buf.writeBigUInt64LE(BigInt(record.size), 8)
        extraParts.push(buf)
      }
      if (offsetOverflow) {
        const buf = Buffer.alloc(8)
        buf.writeBigUInt64LE(BigInt(record.offset), 0)
        extraParts.push(buf)
      }
      const extraBody = extraParts.length > 0 ? Buffer.concat(extraParts) : null
      const extra = extraBody
        ? Buffer.concat([Buffer.from([ZIP64_EXTRA_ID & 0xff, ZIP64_EXTRA_ID >> 8, extraBody.length & 0xff, extraBody.length >> 8]), extraBody])
        : Buffer.alloc(0)
      const needZip64 = sizeOverflow || offsetOverflow

      const header = Buffer.alloc(46)
      header.writeUInt32LE(CENTRAL_SIG, 0)
      header.writeUInt16LE(45, 4)
      header.writeUInt16LE(needZip64 ? 45 : 20, 6)
      header.writeUInt16LE(UTF8_FLAG, 8)
      header.writeUInt16LE(0, 10)
      header.writeUInt16LE(record.time, 12)
      header.writeUInt16LE(record.day, 14)
      header.writeUInt32LE(record.crc, 16)
      header.writeUInt32LE(sizeOverflow ? MAX32 : record.size, 20)
      header.writeUInt32LE(sizeOverflow ? MAX32 : record.size, 24)
      header.writeUInt16LE(record.name.length, 28)
      header.writeUInt16LE(extra.length, 30)
      header.writeUInt16LE(0, 32)
      header.writeUInt16LE(0, 34)
      header.writeUInt16LE(0, 36)
      header.writeUInt32LE(0, 38)
      header.writeUInt32LE(offsetOverflow ? MAX32 : record.offset, 42)

      await writer.write(header)
      if (extra.length > 0) await writer.write(extra)
      await writer.write(record.name)
    }

    const centralSize = writer.offset - centralOffset
    const centralOffsetOverflow = centralOffset > MAX32
    const centralSizeOverflow = centralSize > MAX32
    const countOverflow = records.length > MAX16
    const needZip64End = centralOffsetOverflow || centralSizeOverflow || countOverflow

    if (needZip64End) {
      const zip64Offset = writer.offset
      const record = Buffer.alloc(56)
      record.writeUInt32LE(EOCD64_SIG, 0)
      record.writeBigUInt64LE(BigInt(44), 4)
      record.writeUInt16LE(45, 12)
      record.writeUInt16LE(45, 14)
      record.writeUInt32LE(0, 16)
      record.writeUInt32LE(0, 20)
      record.writeBigUInt64LE(BigInt(records.length), 24)
      record.writeBigUInt64LE(BigInt(records.length), 32)
      record.writeBigUInt64LE(BigInt(centralSize), 40)
      record.writeBigUInt64LE(BigInt(centralOffset), 48)
      await writer.write(record)

      const locator = Buffer.alloc(20)
      locator.writeUInt32LE(LOCATOR64_SIG, 0)
      locator.writeUInt32LE(0, 4)
      locator.writeBigUInt64LE(BigInt(zip64Offset), 8)
      locator.writeUInt32LE(1, 16)
      await writer.write(locator)
    }

    const eocd = Buffer.alloc(22)
    eocd.writeUInt32LE(EOCD_SIG, 0)
    eocd.writeUInt16LE(0, 4)
    eocd.writeUInt16LE(0, 6)
    eocd.writeUInt16LE(countOverflow ? MAX16 : records.length, 8)
    eocd.writeUInt16LE(countOverflow ? MAX16 : records.length, 10)
    eocd.writeUInt32LE(centralSizeOverflow ? MAX32 : centralSize, 12)
    eocd.writeUInt32LE(centralOffsetOverflow ? MAX32 : centralOffset, 16)
    eocd.writeUInt16LE(0, 20)
    await writer.write(eocd)

    await writer.close()
    return writer.offset
  } catch (err) {
    try {
      await new Promise<void>(resolve => writer.close().then(resolve, resolve))
    } catch {
      /* 忽略关闭时的二次错误 */
    }
    await unlink(target).catch(() => {})
    throw err
  }
}
