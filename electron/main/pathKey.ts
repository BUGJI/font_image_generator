import { posix, win32 } from 'node:path'

/**
 * 生成用于比较 / 去重的路径键。
 *
 * 规则必须与目标文件系统的大小写语义一致：
 * - Windows：大小写不敏感，统一小写后再比较。
 * - Linux：大小写敏感，保留原始大小写做精确比较，避免把 `A.ttf` 和 `a.ttf` 当成同一个文件。
 * - macOS：默认 APFS/HFS+ 不区分大小写，但可以格式化为区分大小写卷。字体路径都来自目录枚举，
 *   已经带上了磁盘上的真实大小写；在不区分大小写的卷上同一目录只会存在一种拼写，
 *   因此保留原始大小写做精确比较在不区分大小写卷上同样正确，在区分大小写卷上则是必须的。
 *
 * 字体扫描去重与主进程读取白名单都必须使用这个函数，避免两边规则不一致。
 */
export function pathKeyFor(platform: NodeJS.Platform, path: string): string {
  if (platform === 'win32') return win32.resolve(path).toLowerCase()
  return posix.resolve(path)
}

/** 当前平台的路径键 */
export function pathKey(path: string): string {
  return pathKeyFor(process.platform, path)
}

/** 按平台规则去重，保留每个文件的第一个出现顺序 */
export function uniqueFontFiles(files: string[], platform: NodeJS.Platform = process.platform): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const file of files) {
    const key = pathKeyFor(platform, file)
    if (seen.has(key)) continue
    seen.add(key)
    out.push(file)
  }
  return out
}
