import { readdir, readFile, open } from 'node:fs/promises'
import { join, extname, basename } from 'node:path'
import { homedir } from 'node:os'

export interface SystemFontInfo {
  path: string
  name: string
  familyName: string
}

const FONT_EXTS = new Set(['.ttf', '.otf', '.ttc', '.otc'])

export function localeToLanguageID(locale: string): number | undefined {
  const map: Record<string, number> = {
    'zh': 0x0804,
    'zh-cn': 0x0804,
    'zh-tw': 0x0404,
    'zh-hk': 0x0c04,
    'zh-sg': 0x1004,
    'en': 0x0409,
    'en-us': 0x0409,
    'en-gb': 0x0809,
    'ja': 0x0411,
    'ja-jp': 0x0411,
    'ko': 0x0412,
    'ko-kr': 0x0412,
    'fr-fr': 0x040c,
    'de-de': 0x0407,
    'it-it': 0x0410,
    'es-es': 0x0c0a,
    'ru-ru': 0x0419,
    'pt-br': 0x0416,
    'th-th': 0x041e
  }
  return map[locale.toLowerCase()]
}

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

function decodeNameRecord(buf: Buffer, platformID: number, encodingID: number, absOff: number, length: number): string {
  if (platformID === 3 && (encodingID === 1 || encodingID === 2 || encodingID === 10)) {
    if (length % 2 !== 0) return ''
    return decodeUtf16BE(buf.subarray(absOff, absOff + length)).replace(/^\uFEFF/, '')
  }
  if (platformID === 0) {
    if (length % 2 !== 0) return ''
    return decodeUtf16BE(buf.subarray(absOff, absOff + length)).replace(/^\uFEFF/, '')
  }
  return buf.toString('latin1', absOff, absOff + length)
}

interface NameRecord {
  nameID: number
  platformID: number
  languageID: number
  text: string
}

function parseNameRecords(buf: Buffer): NameRecord[] {
  const format = buf.readUInt16BE(0)
  if (format !== 0 && format !== 1) return []
  const count = buf.readUInt16BE(2)
  const stringOffset = buf.readUInt16BE(4)
  const records: NameRecord[] = []
  for (let i = 0; i < count; i++) {
    const recOff = 6 + i * 12
    if (recOff + 12 > buf.length) break
    const platformID = buf.readUInt16BE(recOff)
    const encodingID = buf.readUInt16BE(recOff + 2)
    const languageID = buf.readUInt16BE(recOff + 4)
    const nameID = buf.readUInt16BE(recOff + 6)
    const length = buf.readUInt16BE(recOff + 8)
    const strOff = buf.readUInt16BE(recOff + 10)
    const absOff = stringOffset + strOff
    if (absOff + length > buf.length) continue
    records.push({
      nameID,
      platformID,
      languageID,
      text: decodeNameRecord(buf, platformID, encodingID, absOff, length)
    })
  }
  return records
}

async function readFontNames(
  path: string,
  preferredLangId?: number
): Promise<{ familyName: string | null; localizedName: string | null }> {
  let fh
  try {
    fh = await open(path, 'r')
    const header = Buffer.alloc(12)
    await fh.read(header, 0, 12, 0)
    const tag = header.toString('latin1', 0, 4)

    let sfntOffsets: number[] = []
    if (tag === 'ttcf') {
      const numFonts = header.readUInt32BE(8)
      if (numFonts > 100) return { familyName: null, localizedName: null }
      const offBuf = Buffer.alloc(numFonts * 4)
      await fh.read(offBuf, 0, offBuf.length, 12)
      for (let i = 0; i < numFonts; i++) sfntOffsets.push(offBuf.readUInt32BE(i * 4))
    } else {
      sfntOffsets = [0]
    }

    const all: NameRecord[] = []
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
      all.push(...parseNameRecords(nameBuf))
    }

    const fam = all.filter(r => (r.nameID === 1 || r.nameID === 16) && r.text.trim())
    if (fam.length === 0) return { familyName: null, localizedName: null }

    const id1 = fam.filter(r => r.nameID === 1)
    const pool = id1.length > 0 ? id1 : fam.filter(r => r.nameID === 16)
    const eng = pool.find(r => r.platformID === 3 && r.languageID === 0x0409)
    const win = pool.find(r => r.platformID === 3)
    const loc = preferredLangId ? pool.find(r => r.languageID === preferredLangId) : undefined
    const fallback = pool[0]

    return {
      familyName: (eng ?? win ?? fallback).text.trim() || null,
      localizedName: (loc ?? eng ?? win ?? fallback).text.trim() || null
    }
  } catch {
    return { familyName: null, localizedName: null }
  } finally {
    try {
      await fh?.close()
    } catch {
      /* ignore */
    }
  }
}

export async function scanSystemFonts(preferredLangId?: number): Promise<SystemFontInfo[]> {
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
    const { familyName, localizedName } = await readFontNames(file, preferredLangId)
    const displayName = localizedName || familyName || basename(file, extname(file))
    return {
      path: file,
      name: displayName,
      familyName: familyName || displayName
    }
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
