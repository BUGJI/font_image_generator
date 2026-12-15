# 统一 Render Specification（Issue #14）

## 背景与目标

文本内容、字体、效果器、自定义 CSS、逐字效果、随机种子、画布尺寸与边界计算共同决定最终图像。
过去预览与导出各自读取 Vue composable 里的状态并重复推导，长期容易出现规则漂移。

本设计引入三层边界，作为预览与导出的共同输入：

1. **Render Specification**：经过白名单与范围校验的纯数据，描述用户意图和渲染参数。
2. **Resolver**：纯函数，把 Specification 解析成样式、随机结果与几何边界。
3. **Backend**：把解析结果真正绘制成 DOM（预览）或 PNG / JPEG / WEBP（导出）。

迁移遵循增量原则：先建立 Specification / Resolver 并接入现有预览、导出链路，不要求一次性重写 composable。

## 当前进度（Spec / Resolver 与导出 Backend 已落地）

已落地模块：

| 文件 | 职责 |
| --- | --- |
| `src/lib/render/spec.ts` | `RenderSpec` 类型、版本号、`createRenderSpec` 规范化、`createRenderSeedKey` |
| `src/lib/render/resolver.ts` | `resolveRenderSpec`、`resolveRenderLetters`、几何边界 / 自适应辅助函数 |
| `src/lib/render/exportBackend.ts` | `createExportBackend`：按 `ResolvedRenderSpec` 生成 html-to-image 选项、嵌入自定义字体、JPEG 白底合成与 Canvas 编码 |
| `src/lib/render/workspace.ts` | `createWorkspaceRenderState`：把工作区 / 导入文件里的原始字段一次性规范成 UI 与 RenderSpec 共用的初始状态 |
| `src/lib/imageOptions.ts` | 图像选项默认值、范围校验与 `normalizeImageOptions`（`useImageOptions` 保留旧导出路径） |

已接入的现有链路：

- `useTextStyle` 不再手写字号、字体字符串、内联样式、越界外扩与 CSS 冲突逻辑，统一调用 `createRenderSpec` + `resolveRenderSpec`。
- `usePreviewStage` 的越界检查、自适应字号、自动宽度与九宫格对齐全部使用 Resolver 产出的 `layout` 与几何函数。
- `PreviewStage.vue` 与 `Splitter.vue`（隐藏导出节点）都直接消费 Resolver 的 `rootStyle` / `textStyle` / `letter`，DOM 层不再各自拼样式。
- `usePreviewStage` 与 `useExporter` 共用 `createRenderSeedKey(index, text)`，逐字随机结果由 Resolver 统一解析后传给 `LetterText`。
- 预览动画只通过 `resolveRenderLetters({ letterPhaseOffset })` 重算逐字相位，不改写规范本身，也不会每帧重复解析 CSS / 效果器。
- `useExporter` 只负责批量调度、进度与 IO：隐藏导出节点与 `ExportBackend` 共用 `resolvedExport` 这一份解析结果，画布尺寸、输出格式与自定义字体判断全部取自 `resolvedExport.spec`，不再读取 UI 状态拼 `toCanvas` 选项。
- 临时输出格式通过 `resolveText(..., { format })` 覆盖并重新解析 Spec（例如复制到剪贴板强制 PNG），不会修改工作区选项。
- `Splitter.vue` 只把 `createWorkspaceRenderState(saved)` 的结果交给 `useImageOptions` / `useTextStyle` / `useSplitterTags`，不再让各 composable 各自判断 `unknown` 存档字段；空工作区与损坏字段走同一条默认值路径。
- `useTextStyle` 只接收规范化后的 `WorkspaceTextRenderState`，并移除了不再被组件使用的 `previewRootStyle` / `previewTextStyle` / `hasCustomTransform` / `getTextExtraBounds` 兼容接口。

## Spec 字段

`RenderSpec` 带 `version: 1`，所有输入先经 `createRenderSpec` 规范化：

- `item`: `index`、`text`、`seedKey`（缺省按 `` `${index}:${text}` `` 生成）
- `canvas`: 规范化后的宽高（16–8192）与输出格式（PNG / JPEG / WEBP）
- `text`: 文字色、背景色、字间距、行高、X/Y 偏移、下划线 / 删除线
- `font`: 字体族、是否自定义字体、粗体 / 斜体、字号模式（scale / fixed）、字号与缩放
- `effects`: 经 `sanitizeEffects` 白名单校验的效果器列表
- `letterEffect`: 经 `sanitizeLetterEffect` 校验的逐字效果
- `customCss`: 自定义 CSS 声明文本

`createRenderSpec` 不读取 DOM、Vue 状态或时间；同一份输入永远得到同一个 Spec。

## Resolver 规则

### 字体与字号

1. 自定义 CSS 的 `font-size` 是正数时优先，否则按 `fontSizeMode` 计算：
   - `fixed`: `clampFontSize(fontSize)`；
   - `scale`: `canvas.height * 0.8 * scale`。
2. 字体字符串（Canvas 度量用）与内联样式来自同一份解析结果：
   - `font-style` / `font-weight` 优先取自定义 CSS，否则取粗体 / 斜体开关；
   - 家族名优先取自定义 CSS 的 `font-family`，否则取规范字体族；
   - 内联样式中自定义 CSS 最后覆盖，保持“兜底”语义。
3. 最终内联样式再计算一次外扩边界，效果器与自定义 CSS 共用同一套 Geom 规则。

### 随机种子

- 分割词种子键统一由 `createRenderSeedKey(index, text)` 生成，预览与导出传入同一个 `seedKey`。
- 逐字效果：
  - `seedScope = 'text'`：同一参数下所有文本共用 `seed`；
  - `seedScope = 'tag'`：`seed` 与 `seedKey` 哈希混合，同一分割词稳定、不同分割词独立。
- Resolver 返回 `letter.seed`、`letter.seedKey` 与解析后的 `letter.lines`，便于测试与排查。
- 预览相位动画属于展示层临时偏移，仅通过 `resolveRenderLetters(spec, { letterPhaseOffset })` 生效；导出的相位偏移恒为 0。

### 几何边界

`ResolvedRenderSpec.layout` 统一提供：

- `canvasWidth` / `canvasHeight`、`centerX` / `centerY`
- `letterSpacing`、`lineHeightRatio`、`lineHeightPx`、`fontSize`
- `extra`: 文本内联样式外扩 + 逐字效果外扩
- `unsupportedFilters`: 无法精确估算而按保守值处理的滤镜（供界面提示）

基于 `layout` 的纯函数：

- `computeTextHalfSize` / `isTextOverflowing`
- `computeFitFontSize`
- `computeAutoFitWidth`
- `computeAlignmentOffsets`

这些函数同时服务预览越界提示、自适应字号、自动宽度与九宫格对齐。

### 自定义 CSS 冲突

Resolver 输出 `customCssConflicts`，标记被自定义 CSS 覆盖的设置项，以及自定义 CSS 的 `errors` / `warnings`。
效果器自身单值通道冲突仍由 `resolvedEffects.conflicts` 提供。

## 测试

- 单元测试 `src/lib/__tests__/renderSpec.test.ts`
  - Spec 规范化、非法值回退、seedKey 规则
  - 字体 / 自定义 CSS / 效果器合并与冲突
  - JPEG 白底合成与导出一致
  - 预览与导出同一 Spec 解析结果一致
  - 相同 seed 复现、tag / text 作用域种子分离
  - 预览动画只重算逐字相位
  - 几何边界、自适应字号、自动宽度、对齐偏移
- 单元测试 `src/lib/__tests__/exportBackend.test.ts`
  - 从 ResolvedRenderSpec 生成画布选项与自定义字体嵌入分支
  - 仅 JPEG 做白底合成、PNG / WebP 直接编码、编码或抓取失败处理
  - 目标格式覆盖重新解析 Spec 且不修改工作区选项
- 单元测试 `src/lib/__tests__/workspaceRenderState.test.ts`
  - 空工作区默认值、损坏字段回退、标签过滤
  - 工作区选项 / 效果器 / 逐字效果 / 装饰线一次性规范化
- E2E 视觉回归 `e2e/render-spec.spec.ts`
  - 带阴影 / 描边 / 随机抖动的工作区：预览与导出 PNG 像素一致
  - 不同分割词得到不同随机结果
  - 重新加载同一工作区再次导出，结果逐字节一致
  - 预览逐字动画持续推进时，导出仍使用静态相位且两次导出逐字节一致
- E2E 固定基线 `e2e/visual-regression.spec.ts` + `e2e/baselines/`
  - 使用固定测试字体 `FontGen Fixture Sans`，避免依赖机器系统字体
  - 覆盖自定义 CSS 覆盖（固定字号 / 颜色 / 字间距 / 旋转）+ 阴影与描边、`seedScope: 'tag'` 抖动、`seedScope: 'text'` 波浪渐变、JPEG 白底合成、WebP 固定字号 / 偏移 / 行距
  - 每个场景比较导出结果与 PNG 基线（跨格式统一解码为 PNG 像素比较）；`custom-css-effects` 额外比较 1:1 预览节点截图基线
  - 导出基线允许差异像素（单通道差值 > 24）占比 < 1%、平均通道差 < 2；预览截图受浏览器合成 / GPU 抗锯齿影响，允许占比 < 5%、平均通道差 < 4
  - 渲染规则有意变化时更新基线并人工审视 diff：

```powershell
# PowerShell
$env:UPDATE_VISUAL_BASELINES='1'; npx playwright test e2e/visual-regression.spec.ts
```

```bash
# bash
UPDATE_VISUAL_BASELINES=1 npx playwright test e2e/visual-regression.spec.ts
```

## 后续阶段（增量推进）

1. **项目文件边界（与 #15 联动）**
   - 项目文件可以携带字体选择与完整 `RenderSpec`，导入后直接恢复预览 / 导出输入；当前 `createWorkspaceRenderState` 已统一了工作区初始状态，可作为项目文件 schema 的输入层。
   - 将剩余的可视化派生（例如预览缩放）与渲染规范解耦。
   - 如后续出现更多预览宿主，可再按需抽出 `PreviewBackend` 接口；当前 Vue 模板直接绑定 `ResolvedRenderSpec` 即预览 DOM 后端。
