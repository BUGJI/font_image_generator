import { readdir, readFile, open, stat, writeFile, rename, mkdir } from 'node:fs/promises'
import { join, extname, basename, dirname } from 'node:path'
import { homedir } from 'node:os'
import type { SystemFontInfo } from '../shared/ipc'

export type { SystemFontInfo }

const FONT_EXTS = new Set(['.ttf', '.otf', '.ttc', '.otc'])
const CACHE_VERSION = 1
// 字体目录里通常有几百到几千个文件，限制并发避免 macOS/Linux 上撞 EMFILE
const SCAN_CONCURRENCY = 12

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
    'fr': 0x040c,
    'fr-fr': 0x040c,
    'de': 0x0407,
    'de-de': 0x0407,
    'it': 0x0410,
    'it-it': 0x0410,
    'es': 0x0c0a,
    'es-es': 0x0c0a,
    'ru': 0x0419,
    'ru-ru': 0x0419,
    'pt': 0x0416,
    'pt-br': 0x0416,
    'th': 0x041e,
    'th-th': 0x041e
  }
  const key = locale.toLowerCase()
  return map[key] ?? map[key.split('-')[0]]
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

async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length)
  let next = 0
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    for (;;) {
      const index = next++
      if (index >= items.length) return
      results[index] = await fn(items[index])
    }
  })
  await Promise.all(workers)
  return results
}

function decodeUtf16BE(buf: Buffer): string {
  const out = Buffer.allocUnsafe(buf.length)
  for (let i = 0; i + 1 < buf.length; i += 2) {
    out[i] = buf[i + 1]
    out[i + 1] = buf[i]
  }
  return out.toString('utf16le')
}

let macRomanDecoder: TextDecoder | null | undefined
function decodeMacRoman(buf: Buffer): string {
  if (macRomanDecoder === undefined) {
    try {
      macRomanDecoder = new TextDecoder('macintosh')
    } catch {
      macRomanDecoder = null
    }
  }
  return macRomanDecoder ? macRomanDecoder.decode(buf) : buf.toString('latin1')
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
  if (platformID === 1) return decodeMacRoman(buf.subarray(absOff, absOff + length))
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

interface FontNames {
  familyName: string | null
  localizedName: string | null
  styleName: string | null
}

const EMPTY_NAMES: FontNames = { familyName: null, localizedName: null, styleName: null }

async function readFontNames(path: string, preferredLangId?: number): Promise<FontNames> {
  let fh
  try {
    fh = await open(path, 'r')
    const header = Buffer.alloc(12)
    await fh.read(header, 0, 12, 0)
    const tag = header.toString('latin1', 0, 4)

    let sfntOffsets: number[] = []
    if (tag === 'ttcf') {
      const numFonts = header.readUInt32BE(8)
      if (numFonts === 0 || numFonts > 100) return EMPTY_NAMES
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
    if (fam.length === 0) return EMPTY_NAMES

    const id1 = fam.filter(r => r.nameID === 1)
    const pool = id1.length > 0 ? id1 : fam.filter(r => r.nameID === 16)
    const eng = pool.find(r => r.platformID === 3 && r.languageID === 0x0409)
    const win = pool.find(r => r.platformID === 3)
    const loc = preferredLangId ? pool.find(r => r.languageID === preferredLangId) : undefined
    const fallback = pool[0]

    const stylePool = all.filter(r => (r.nameID === 2 || r.nameID === 17) && r.text.trim())
    const style2 = stylePool.filter(r => r.nameID === 2)
    const styleSource = style2.length > 0 ? style2 : stylePool.filter(r => r.nameID === 17)
    const styleEng = styleSource.find(r => r.platformID === 3 && r.languageID === 0x0409)
    const styleWin = styleSource.find(r => r.platformID === 3)
    const styleLoc = preferredLangId ? styleSource.find(r => r.languageID === preferredLangId) : undefined
    const styleFallback = styleSource[0]

    return {
      familyName: (eng ?? win ?? fallback).text.trim() || null,
      localizedName: (loc ?? eng ?? win ?? fallback).text.trim() || null,
      styleName: (styleLoc ?? styleEng ?? styleWin ?? styleFallback)?.text.trim() || null
    }
  } catch {
    return EMPTY_NAMES
  } finally {
    try {
      await fh?.close()
    } catch {
      /* ignore */
    }
  }
}

interface FontScanCache {
  version: number
  language: number | null
  dirs: Record<string, number>
  fonts: SystemFontInfo[]
}

function isCachedFonts(value: unknown): value is SystemFontInfo[] {
  return Array.isArray(value) && value.every(item => {
    if (!item || typeof item !== 'object') return false
    const record = item as Record<string, unknown>
    return typeof record.path === 'string' && typeof record.name === 'string' && typeof record.familyName === 'string'
  })
}

async function readCache(cacheFile: string): Promise<FontScanCache | null> {
  try {
    const parsed = JSON.parse(await readFile(cacheFile, 'utf8')) as Partial<FontScanCache>
    if (parsed.version !== CACHE_VERSION || !isCachedFonts(parsed.fonts)) return null
    return {
      version: CACHE_VERSION,
      language: typeof parsed.language === 'number' ? parsed.language : null,
      dirs: parsed.dirs && typeof parsed.dirs === 'object' ? parsed.dirs as Record<string, number> : {},
      fonts: parsed.fonts
    }
  } catch {
    return null
  }
}

async function writeCache(cacheFile: string, cache: FontScanCache) {
  try {
    await mkdir(dirname(cacheFile), { recursive: true })
    await writeFile(`${cacheFile}.tmp`, JSON.stringify(cache))
    await rename(`${cacheFile}.tmp`, cacheFile)
  } catch {
    /* 缓存失败不影响主流程 */
  }
}

function sameDirs(a: Record<string, number>, b: Record<string, number>) {
  const aKeys = Object.keys(a)
  const bKeys = Object.keys(b)
  if (aKeys.length !== bKeys.length) return false
  return aKeys.every(key => b[key] === a[key])
}

export async function scanSystemFonts(
  preferredLangId?: number,
  cacheFile?: string
): Promise<SystemFontInfo[]> {
  const language = preferredLangId ?? null
  const dirs = defaultFontDirs()

  // 只 stat 几个字体目录：目录 mtime 变化即认为字体集合变化，避免逐个文件 stat
  const dirStats: Record<string, number> = {}
  const dirFiles = await Promise.all(dirs.map(async dir => {
    try {
      dirStats[dir] = (await stat(dir)).mtimeMs
    } catch {
      dirStats[dir] = -1
    }
    return listFontFiles(dir)
  }))

  const seen = new Set<string>()
  const files: string[] = []
  for (const list of dirFiles) {
    for (const file of list) {
      const key = file.toLowerCase()
      if (seen.has(key)) continue
      seen.add(key)
      files.push(file)
    }
  }

  if (cacheFile) {
    const cached = await readCache(cacheFile)
    if (
      cached &&
      cached.language === language &&
      cached.fonts.length === files.length &&
      sameDirs(cached.dirs, dirStats)
    ) {
      return cached.fonts
    }
  }

  const entries = await mapLimit(files, SCAN_CONCURRENCY, async file => {
    const { familyName, localizedName, styleName } = await readFontNames(file, preferredLangId)
    const displayName = localizedName || familyName || basename(file, extname(file))
    return {
      path: file,
      name: displayName,
      familyName: familyName || displayName,
      styleName: styleName || undefined
    }
  })
  entries.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }))

  if (cacheFile) {
    void writeCache(cacheFile, { version: CACHE_VERSION, language, dirs: dirStats, fonts: entries })
  }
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
