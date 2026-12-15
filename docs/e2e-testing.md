# Electron 端到端测试（Issue #12）

关键跨模块流程由 Playwright 驱动真实 Electron 应用验证，测试位于 `e2e/`，配置在 `playwright.config.ts`。

## 运行方式

```powershell
# 先构建 dist / dist-electron，再运行 E2E
npm run test:e2e

# CI 中已经执行过 npm run bundle，可直接运行
npm run test:e2e:ci
```

注意：E2E 不需要下载 Playwright 浏览器（使用项目已安装的 Electron），但需要先构建主进程与渲染进程产物。

## 隔离与确定性

- 每个测试使用独立临时目录作为 `FONT_GENERATE_USER_DATA`，隔离 localStorage、字体扫描缓存与窗口状态。
- 通过 `FONT_GENERATE_FONT_DIRS` 指向存放测试字体的临时目录，不依赖开发者机器上的系统字体。测试字体由 `tests/helpers/fontFixture.ts` 现场生成：一个包含两个字体面的 TTC（`FontGen Fixture Sans` / `FontGen Fixture Serif`，步进宽度不同）和一个普通 TTF（`FontGen Fixture Solo`）。
- `FONT_GENERATE_E2E=1` 会跳过单实例锁，避免连续启动/重启测试时相互退出。
- 文件对话框在主进程通过 `electronApp.evaluate` 替换为返回临时目录/文件的 stub，导出测试与工作区备份测试可以完全无人工操作运行。

## 视觉基线更新

`e2e/baselines/` 下的 PNG 是固定字体夹具生成的像素基线，统一保存为 PNG（即使被测导出是 JPEG / WebP）。正常测试中导出基线要求单通道差值 > 24 的像素占比 < 1%、平均通道差 < 2；1:1 预览截图受窗口合成与 GPU 抗锯齿影响，阈值放宽为占比 < 5%、平均通道差 < 4。

只有渲染规则有意变化时才更新基线，并在提交前人工检查变更后的图片：

```powershell
$env:UPDATE_VISUAL_BASELINES='1'; npx playwright test e2e/visual-regression.spec.ts
```

```bash
UPDATE_VISUAL_BASELINES=1 npx playwright test e2e/visual-regression.spec.ts
```

这些环境变量只用于测试与基准，正常启动应用时不会生效。

## 覆盖范围

| 测试文件 | 覆盖工作流 |
| --- | --- |
| `e2e/font-and-render.spec.ts` | 扫描固定字体目录 → 字体列表区分 TTC 字体面 → 选择不同 faceIndex 真正切换 @font-face 渲染 → 普通 TTF 无回归 |
| `e2e/workspace-and-tags.spec.ts` | 标签单击 / Ctrl 多选、拖拽排序、Undo/Redo 与操作分支；工作区自动保存、关闭重启后恢复；损坏 localStorage 时的提示、原始数据导出与继续编辑 |
| `e2e/export.spec.ts` | 单张保存到目录；批量导出中单项写入失败隔离与失败提示；ZIP 批量导出内容；预览与导出 PNG 的尺寸及像素一致性 |
| `e2e/render-spec.spec.ts` | 统一 Render Specification 下带效果与随机种子的预览 / 导出像素一致性；分割词随机结果独立；重载后同种子逐字节复现；预览动画不污染导出静态相位 |
| `e2e/visual-regression.spec.ts` | 固定字体夹具的导出 / 预览 PNG 基线回归：自定义 CSS + 效果器、tag / text 逐字种子、JPEG 白底合成、WebP 固定字号与偏移；基线图位于 `e2e/baselines/`，按阈值比较像素 |

## 失败时会保留什么

- Playwright 自动保留失败截图、`trace.zip` 与 `error-context.md` 到 `e2e-results/`，并生成 `e2e-report/` HTML 报告。
- 自定义 fixture 还会写入：
  - `failure.png`：失败时的页面截图；
  - `app.log`：测试步骤记录、渲染进程 console 与主进程 stdout/stderr；
  - `storage.json`：失败时的 localStorage 快照，便于复现工作区与设置状态。
- CI 在 E2E 失败时会通过 `actions/upload-artifact` 上传 `e2e-results/` 与 `e2e-report/`（保留 14 天）。

## CI

`.github/workflows/ci.yml` 在单元测试、类型检查和 `npm run bundle` 之后执行 `npm run test:e2e:ci`，并仅在工作流失败时上传 E2E 产物。

## 库单元测试与 E2E 的分工

- `src/**/__tests__` 与 `electron/main/__tests__` 覆盖纯函数、IPC 处理逻辑、字体面解析/抽取、缓存失效、导出失败隔离等快速测试。
- E2E 覆盖真实 Electron 窗口中的字体加载、渲染、持久化、文件写入和预览/导出一致性，避免单元测试与真实运行环境脱节。
