import { readdir, readFile } from 'node:fs/promises'
import { join, extname, basename } from 'node:path'
import { homedir } from 'node:os'

export interface SystemFontInfo {
  path: string
  name: string
}

const FONT_EXTS = new Set(['.ttf', '.otf'])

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

export async function scanSystemFonts(): Promise<SystemFontInfo[]> {
  const seen = new Set<string>()
  const result: SystemFontInfo[] = []
  for (const dir of defaultFontDirs()) {
    for (const file of await listFontFiles(dir)) {
      const key = file.toLowerCase()
      if (seen.has(key)) continue
      seen.add(key)
      result.push({ path: file, name: basename(file, extname(file)) })
    }
  }
  result.sort((a, b) => a.name.localeCompare(b.name))
  return result
}

export async function readSystemFont(path: string): Promise<Uint8Array | null> {
  try {
    const data = await readFile(path)
    return new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
  } catch {
    return null
  }
}
