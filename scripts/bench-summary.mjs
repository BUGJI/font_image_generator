// 把 benchmark-results.json 汇总成 Markdown，写入 GitHub Actions Job Summary。
import { readFile } from 'node:fs/promises'

const file = process.argv[2] || 'benchmark-results.json'
const report = JSON.parse(await readFile(file, 'utf8'))

const lines = []
lines.push('## 性能基准结果')
lines.push('')
lines.push(`- 时间：${report.generatedAt}`)
lines.push(`- 环境：${report.environment.platform} / Node ${report.environment.node} / ${report.environment.cpu} / 内存 ${report.environment.totalMemGb} GB`)
lines.push('')

const grouped = new Map()
for (const row of report.rows ?? []) {
  const list = grouped.get(row.suite) ?? []
  list.push(row)
  grouped.set(row.suite, list)
}

for (const [suite, rows] of grouped) {
  lines.push(`### ${suite}`)
  lines.push('')
  const keys = Array.from(new Set(rows.flatMap(row => Object.keys(row.metrics))))
  lines.push(`| 场景 | ${keys.join(' | ')} |`)
  lines.push(`| --- | ${keys.map(() => '---').join(' | ')} |`)
  for (const row of rows) {
    lines.push(`| ${row.name} | ${keys.map(key => row.metrics[key] ?? '-').join(' | ')} |`)
  }
  lines.push('')
}

const checks = report.checks ?? []
if (checks.length > 0) {
  const failed = checks.filter(check => !check.ok)
  lines.push(`### 阈值检查：${checks.length - failed.length}/${checks.length} 通过`)
  lines.push('')
  if (failed.length === 0) {
    lines.push('全部关键指标在允许范围内。')
  } else {
    lines.push('| 场景 | 指标 | 实际值 | 阈值 |')
    lines.push('| --- | --- | --- | --- |')
    for (const check of failed) {
      lines.push(`| ${check.id} | ${check.metric} | ${check.actual} | ${check.rule} ${check.limit} |`)
    }
  }
  lines.push('')
}

console.log(lines.join('\n'))
