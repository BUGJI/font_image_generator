import { readdir, readFile, open } from 'node:fs/promises'
import { join, extname, basename } from 'node:path'
import { homedir } from 'node:os'

export interface SystemFontInfo {
  path: string
  name: string
  familyName: string
}

const FONT_EXTS = new Set(['.ttf', '.otf', '.ttc', '.otc'])

function defaultFontDirs(): string[] {
  const home = homedir()
  if (process.platform === 'win32') {
    return [
      join(process.env.WINDIR || 'C:\\Windows', 'Fonts'),
      join(process.env.LOCALAPPDATA || join(home, 'AppData', 'Local'), 'Microsoft', 'Windows', 'Fonts')
    ]
  }
  if (process.platform === 'darwin') {
    return [
      '/System/Library/Fonts',
      '/Library/Fonts',
      '/System/Library/Fonts/Supplemental',
      join(home, 'Library', 'Fonts')
    ]
  }
  return [
    '/usr/share/fonts',
    '/usr/local/share/fonts',
    join(home, '.fonts'),
    join(home, '.local', 'share', 'fonts')
  ]
}

async function listFontFiles(dir: string, depth = 0, out: string[] = []): Promise<string[]> {
  if (depth > 4) return out
  let entries
  try {
    entries = await readdir(dir, { withFileTypes: true })
  } catch {
    return out
  }
  for (const entry of entries) {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) {
      await listFontFiles(full, depth + 1, out)
    } else if (entry.isFile() && FONT_EXTS.has(extname(entry.name).toLowerCase())) {
      out.push(full)
    }
  }
  return out
}

function decodeUtf16BE(buf: Buffer): string {
  const out = Buffer.allocUnsafe(buf.length)
  for (let i = 0; i + 1 < buf.length; i += 2) {
    out[i] = buf[i + 1]
    out[i + 1] = buf[i]
  }
  return out.toString('utf16le')
}

function parseNameTable(buf: Buffer): string | null {
  const format = buf.readUInt16BE(0)
  if (format !== 0 && format !== 1) return null
  const count = buf.readUInt16BE(2)
  const stringOffset = buf.readUInt16BE(4)
  let best: { order: number; name: string } | null = null
  for (let i = 0; i < count; i++) {
    const recOff = (format === 0 ? 6 : 8) + i * 12
    if (recOff + 12 > buf.length) break
    const platformID = buf.readUInt16BE(recOff)
    const languageID = buf.readUInt16BE(recOff + 4)
    const nameID = buf.readUInt16BE(recOff + 6)
    const length = buf.readUInt16BE(recOff + 8)
    const strOff = buf.readUInt16BE(recOff + 10)
    const absOff = stringOffset + strOff
    if (nameID !== 1) continue
    if (absOff + length > buf.length) continue
    let order: number
    let name: string
    if (platformID === 3) {
      if (length % 2 !== 0) continue
      name = decodeUtf16BE(buf.subarray(absOff, absOff + length)).replace(/^\uFEFF/, '')
      order = languageID === 0x0409 ? 0 : 1
    } else {
      name = buf.toString('latin1', absOff, absOff + length)
      order = platformID === 1 ? 2 : 3
    }
    if (!best || order < best.order) best = { order, name }
  }
  const result = best?.name.trim()
  return result || null
}

async function readFontFamilyName(path: string): Promise<string | null> {
  let fh
  try {
    fh = await open(path, 'r')
    const header = Buffer.alloc(12)
    await fh.read(header, 0, 12, 0)
    const tag = header.toString('latin1', 0, 4)

    let sfntOffsets: number[] = []
    if (tag === 'ttcf') {
      const numFonts = header.readUInt32BE(8)
      if (numFonts > 100) return null
      const offBuf = Buffer.alloc(numFonts * 4)
      await fh.read(offBuf, 0, offBuf.length, 12)
      for (let i = 0; i < numFonts; i++) sfntOffsets.push(offBuf.readUInt32BE(i * 4))
    } else {
      sfntOffsets = [0]
    }

    const names = new Set<string>()
    for (const sfntOffset of sfntOffsets) {
      const sfntHeader = Buffer.alloc(12)
      await fh.read(sfntHeader, 0, 12, sfntOffset)
      const numTables = sfntHeader.readUInt16BE(4)
      if (numTables === 0 || numTables > 4096) continue
      const recBuf = Buffer.alloc(numTables * 16)
      await fh.read(recBuf, 0, recBuf.length, sfntOffset + 12)
      let tableOffset = -1
      let tableLength = -1
      for (let i = 0; i < numTables; i++) {
        if (recBuf.toString('latin1', i * 16, i * 16 + 4) === 'name') {
          tableOffset = recBuf.readUInt32BE(i * 16 + 8)
          tableLength = recBuf.readUInt32BE(i * 16 + 12)
          break
        }
      }
      if (tableOffset < 0 || tableLength <= 0 || tableLength > 65536) continue
      const nameBuf = Buffer.alloc(tableLength)
      await fh.read(nameBuf, 0, tableLength, tableOffset)
      const name = parseNameTable(nameBuf)
      if (name && !names.has(name)) names.add(name)
    }
    return names.size > 0 ? Array.from(names)[0] : null
  } catch {
    return null
  } finally {
    try {
      await fh?.close()
    } catch {
      /* ignore */
    }
  }
}

export async function scanSystemFonts(): Promise<SystemFontInfo[]> {
  const seen = new Set<string>()
  const files: string[] = []
  for (const dir of defaultFontDirs()) {
    for (const file of await listFontFiles(dir)) {
      const key = file.toLowerCase()
      if (seen.has(key)) continue
      seen.add(key)
      files.push(file)
    }
  }
  const entries = await Promise.all(files.map(async file => {
    const familyName = await readFontFamilyName(file)
    const displayName = familyName || basename(file, extname(file))
    return { path: file, name: displayName, familyName: familyName || displayName }
  }))
  entries.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }))
  return entries
}

export async function readSystemFont(path: string): Promise<Uint8Array | null> {
  try {
    const data = await readFile(path)
    return new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
  } catch {
    return null
  }
}
