import { readdir, readFile, open, stat, writeFile, rename, mkdir } from 'node:fs/promises'
import { join, extname, basename, dirname } from 'node:path'
import { homedir } from 'node:os'
import { FONT_BYTE_LIMIT, type FontReadErrorCode, type FontReadResult, type SystemFontInfo } from '../shared/ipc'
import { pathKeyFor, uniqueFontFiles } from './pathKey'

export type { SystemFontInfo }

const FONT_EXTS = new Set(['.ttf', '.otf', '.ttc', '.otc'])
// 2: 缓存指纹改为「所有目录 mtime + 每个文件的 size/mtimeMs」，旧缓存直接失效
const CACHE_VERSION = 2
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

interface FontTree {
  files: string[]
  dirs: Record<string, number>
}

/**
 * 枚举字体文件，同时记录每个访问到的目录的 mtime。
 * 目录 mtime 是「新增 / 删除 / 重命名」的指纹，文件 mtime 是「内容替换」的指纹，
 * 两者都存进缓存才能在不读取字体内容的前提下判断缓存是否仍然有效。
 */
async function listFontFiles(
  dir: string,
  tree: FontTree,
  platform: NodeJS.Platform,
  depth = 0
): Promise<void> {
  if (depth > 4) return
  const key = pathKeyFor(platform, dir)
  // 先 stat 再 readdir：若目录在两次调用之间发生变化，记录的是旧 mtime，
  // 下次校验会发现不一致并重新扫描，而不是把新内容挂到旧时间戳上。
  let mtimeMs = -1
  try {
    mtimeMs = (await stat(dir)).mtimeMs
  } catch {
    /* 目录不存在：记 -1，之后被创建时会与缓存不匹配 */
  }
  tree.dirs[key] = mtimeMs
  if (mtimeMs === -1) return
  let entries
  try {
    entries = await readdir(dir, { withFileTypes: true })
  } catch {
    // 存在但读不了（权限 / EMFILE）：强制下次重新扫描，避免静默沿用旧结果
    tree.dirs[key] = -1
    return
  }
  for (const entry of entries) {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) {
      await listFontFiles(full, tree, platform, depth + 1)
    } else if (entry.isFile() && FONT_EXTS.has(extname(entry.name).toLowerCase())) {
      tree.files.push(full)
    }
  }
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

export interface FontNames {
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

interface CachedFont extends SystemFontInfo {
  /** 解析时文件的字节数，用于判断内容是否被替换 */
  size: number
  /** 解析时文件的 mtimeMs，用于判断内容是否被替换 */
  mtimeMs: number
}

interface FontScanCache {
  version: number
  language: number | null
  /** 所有访问过的目录：pathKey -> mtimeMs（不存在 / 不可读记 -1） */
  dirs: Record<string, number>
  fonts: CachedFont[]
}

function isCachedFonts(value: unknown): value is CachedFont[] {
  return Array.isArray(value) && value.every(item => {
    if (!item || typeof item !== 'object') return false
    const record = item as Record<string, unknown>
    return typeof record.path === 'string' &&
      typeof record.name === 'string' &&
      typeof record.familyName === 'string' &&
      typeof record.size === 'number' &&
      typeof record.mtimeMs === 'number'
  })
}

async function readCache(cacheFile: string): Promise<FontScanCache | null> {
  try {
    const parsed = JSON.parse(await readFile(cacheFile, 'utf8')) as Partial<FontScanCache>
    if (parsed.version !== CACHE_VERSION || !isCachedFonts(parsed.fonts)) return null
    if (!parsed.dirs || typeof parsed.dirs !== 'object') return null
    return {
      version: CACHE_VERSION,
      language: typeof parsed.language === 'number' ? parsed.language : null,
      dirs: parsed.dirs as Record<string, number>,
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

interface FileFingerprint {
  size: number
  mtimeMs: number
}

async function statFingerprint(path: string): Promise<FileFingerprint | null> {
  try {
    const info = await stat(path)
    return { size: info.size, mtimeMs: info.mtimeMs }
  } catch {
    return null
  }
}

function toSystemFont(font: CachedFont): SystemFontInfo {
  return {
    path: font.path,
    name: font.name,
    familyName: font.familyName,
    styleName: font.styleName
  }
}

/**
 * 只做 stat 校验缓存：不 readdir、不打开字体、不解析 name 表。
 * 命中时返回 true，可以直接使用缓存里的解析结果。
 */
async function cacheMatchesDisk(
  cache: FontScanCache,
  roots: string[],
  platform: NodeJS.Platform
): Promise<boolean> {
  const checks: (() => Promise<boolean>)[] = []
  // 扫描根目录来自 app 配置而不是磁盘内容，必须逐个确认缓存覆盖了当前配置
  for (const root of roots) {
    const recorded = cache.dirs[pathKeyFor(platform, root)]
    checks.push(async () => {
      const info = await statFingerprint(root)
      return info === null ? recorded === -1 : recorded !== undefined && recorded === info.mtimeMs
    })
  }
  for (const [dir, mtimeMs] of Object.entries(cache.dirs)) {
    checks.push(async () => {
      const info = await statFingerprint(dir)
      return mtimeMs === -1 ? info === null : info !== null && info.mtimeMs === mtimeMs
    })
  }
  for (const font of cache.fonts) {
    checks.push(async () => {
      const info = await statFingerprint(font.path)
      return info !== null && info.size === font.size && info.mtimeMs === font.mtimeMs
    })
  }
  const results = await mapLimit(checks, SCAN_CONCURRENCY, check => check())
  return results.every(Boolean)
}

export interface ScanFontsOptions {
  /** 覆盖平台判断，仅用于测试 */
  platform?: NodeJS.Platform
  /** 覆盖字体名解析，仅用于测试观察增量解析行为 */
  parseFont?: (path: string, preferredLangId?: number) => Promise<FontNames>
}

export async function scanFontDirs(
  dirs: string[],
  preferredLangId?: number,
  cacheFile?: string,
  options: ScanFontsOptions = {}
): Promise<SystemFontInfo[]> {
  const language = preferredLangId ?? null
  const platform = options.platform ?? process.platform
  const parseFont = options.parseFont ?? readFontNames

  const cached = cacheFile ? await readCache(cacheFile) : null
  // 快捷路径：目录和文件指纹都没变，说明解析结果仍然有效
  if (cached && cached.language === language && await cacheMatchesDisk(cached, dirs, platform)) {
    return cached.fonts.map(toSystemFont)
  }

  const tree: FontTree = { files: [], dirs: {} }
  for (const dir of dirs) await listFontFiles(dir, tree, platform)
  const files = uniqueFontFiles(tree.files, platform)

  // 目录或文件有变化：重新枚举，但只重新解析指纹变化的文件
  const previous = new Map<string, CachedFont>()
  if (cached && cached.language === language) {
    for (const font of cached.fonts) previous.set(pathKeyFor(platform, font.path), font)
  }

  const entries = await mapLimit(files, SCAN_CONCURRENCY, async file => {
    const fingerprint = await statFingerprint(file)
    const reuse = previous.get(pathKeyFor(platform, file))
    if (reuse && fingerprint && reuse.size === fingerprint.size && reuse.mtimeMs === fingerprint.mtimeMs) {
      // 命中也用当前枚举到的路径，避免缓存里保存的是重命名前的大小写拼写
      return { ...reuse, path: file }
    }
    const { familyName, localizedName, styleName } = await parseFont(file, preferredLangId)
    const displayName = localizedName || familyName || basename(file, extname(file))
    return {
      path: file,
      name: displayName,
      familyName: familyName || displayName,
      styleName: styleName || undefined,
      size: fingerprint?.size ?? 0,
      mtimeMs: fingerprint?.mtimeMs ?? 0
    } satisfies CachedFont
  })
  entries.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }))

  if (cacheFile) {
    // 等缓存落盘再返回：否则紧接着的扫描（切换语言、重启）可能读到尚未写完的缓存
    await writeCache(cacheFile, { version: CACHE_VERSION, language, dirs: tree.dirs, fonts: entries })
  }
  return entries.map(toSystemFont)
}

export async function scanSystemFonts(
  preferredLangId?: number,
  cacheFile?: string
): Promise<SystemFontInfo[]> {
  return scanFontDirs(defaultFontDirs(), preferredLangId, cacheFile)
}

/** readSystemFont 只需要这几个能力，测试可以直接替换成受控句柄 */
export interface FontFileHandle {
  stat(): Promise<{ size: number; mtimeMs: number }>
  read(buffer: Buffer, offset: number, length: number, position: number): Promise<{ bytesRead: number }>
  close(): Promise<void>
}

export interface ReadFontDeps {
  /** 打开文件，默认使用 fs.open；测试用它模拟权限错误 */
  openFile?: (path: string) => Promise<FontFileHandle>
}

function readErrorCode(err: unknown): FontReadErrorCode {
  const code = (err as NodeJS.ErrnoException | null)?.code
  if (code === 'ENOENT' || code === 'ENOTDIR') return 'not-found'
  if (code === 'EACCES' || code === 'EPERM') return 'permission'
  return 'read-failed'
}

/**
 * 读取系统字体内容。先 fstat 判断大小再读，超限时完全不读取文件内容；
 * 读完后再次 fstat，识别 stat 与 read 之间被替换 / 追加 / 截断的文件。
 */
export async function readSystemFont(
  path: string,
  limitBytes: number = FONT_BYTE_LIMIT,
  deps: ReadFontDeps = {}
): Promise<FontReadResult> {
  const openFile = deps.openFile ?? (file => open(file, 'r'))
  let handle: FontFileHandle | null = null
  try {
    handle = await openFile(path)
    const before = await handle.stat()
    if (before.size <= 0) return { ok: false, code: 'read-failed' }
    if (before.size > limitBytes) {
      return { ok: false, code: 'too-large', limitBytes, sizeBytes: before.size }
    }

    const buffer = Buffer.allocUnsafe(before.size)
    let offset = 0
    while (offset < before.size) {
      const { bytesRead } = await handle.read(buffer, offset, before.size - offset, offset)
      if (bytesRead <= 0) break
      offset += bytesRead
    }
    if (offset !== before.size) {
      return { ok: false, code: 'changed', sizeBytes: before.size }
    }

    // 读完再确认一次：文件在 stat 之后被替换、追加或截断时不返回半新半旧的内容
    const after = await handle.stat()
    if (after.size !== before.size || after.mtimeMs !== before.mtimeMs) {
      return { ok: false, code: 'changed', sizeBytes: after.size }
    }

    return { ok: true, data: new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength) }
  } catch (err) {
    return { ok: false, code: readErrorCode(err) }
  } finally {
    try {
      await handle?.close()
    } catch {
      /* ignore */
    }
  }
}
