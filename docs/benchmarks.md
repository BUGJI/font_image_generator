# 性能基准（Issue #13）

统一的性能基准入口是 `npm run bench`，覆盖字体扫描、标签列表、历史记录和导出链路。所有基准都使用固定参数生成的可重复数据集，不读取系统字体，也不依赖机器上的其他文件。

## 运行方式

```powershell
# 运行全部场景（约 1~2 分钟，包含 Electron 导出基准）
npm run bench

# 只运行 Node 侧的 font / tags / history 场景
npm run bench -- --suite=core

# 只运行某一类场景
npm run bench -- --suite=fonts
npm run bench -- --suite=tags
npm run bench -- --suite=history
npm run bench -- --suite=export

# 输出 JSON 结果到文件（便于对比或保存）
npm run bench -- --json --out=benchmark-results.json

# 跳过阈值检查（只做本地观测）
npm run bench -- --no-check

# 调整导出场景的画布尺寸与张数
npm run bench -- --suite=export --export-sizes=256,512 --export-counts=100,1000
```

旧有的内存专项基线仍保留：

```powershell
npm run bench:export
```

## 固定测试数据集

| 场景 | 数据集 | 测量指标 |
| --- | --- | --- |
| 字体扫描 (`fonts`) | 由 `tests/helpers/fontFixture.ts` 确定性生成的 100 / 1,000 / 5,000 个最小 TTF 文件 | 冷扫描耗时、缓存命中耗时、文件/秒、RSS 峰值增量（取 3 次中位数） |
| 标签列表 (`tags`) | 100 / 1,000 / 10,000 项确定性标签文本（混合中英文长度） | 每次虚拟列表布局耗时、布局吞吐、估算峰值堆增量 |
| 历史记录 (`history`) | 10,000 项标签，连续 120 次移动操作后撤销/重做（历史上限 50 条、8 MiB 预算） | 操作耗时、撤销/重做耗时与吞吐、历史估算字节数、峰值堆增量 |
| 导出 (`export`) | 隐藏 Chromium 窗口内按真实批量 (20) 用 OffscreenCanvas 渲染并编码 PNG：画布 256 / 512 / 1024，张数 100 / 500 / 1,000 | 总耗时、图片/秒、编码后体积、渲染进程工作集峰值增量、主进程 RSS 峰值增量 |

数据集由固定规则生成，不包含随机种子，重复运行得到相同输入；字体样本可以在单元测试、E2E 和基准之间共用。

## 结果与回归阈值

- 每次运行都会输出人类可读表格，或用 `--json` 输出机器可读 JSON（同时可用 `--out` 写文件）。
- 关键指标阈值定义在 `scripts/bench-thresholds.json`，默认会执行检查；超过阈值时进程以非零码退出。
- 阈值刻意留出约 10~20 倍余量，主要捕获数量级退化（例如算法复杂度退化、内存泄漏、缓存失效导致每次冷扫描），避免 Windows CI runner 与开发机之间的性能差异造成误报。如果某项指标持续接近阈值，应先扩充基线数据再调整。
- 详细指标定义见上表；`scripts/bench-export.mjs` 的峰值采样来自 Electron `app.getAppMetrics()` 与主进程 RSS，和真实导出的内存路径一致（仅不包含 html-to-image 的 DOM→SVG 序列化环节）。

## 持续集成

`.github/workflows/benchmark.yml` 在每周一定时运行（也支持手动 `workflow_dispatch`）：

1. 安装依赖并执行 `npm run bench -- --json --out=benchmark-results.json`；
2. 通过 `scripts/bench-summary.mjs` 把结果与阈值检查写入 GitHub Actions Job Summary；
3. 上传 `benchmark-results.json` 作为 artifact（保留 30 天）用于对比历史基线；
4. 若关键指标超过阈值，任务失败以提醒排查回归。

## 相关文件

- `scripts/bench.ts`：统一入口与 Node 侧场景
- `scripts/bench-export.mjs`：Electron 导出吞吐/内存场景
- `scripts/bench-thresholds.json`：回归阈值
- `scripts/bench-summary.mjs`：CI Summary 生成
- `tests/helpers/fontFixture.ts`：确定性字体 / TTC 样本生成器
