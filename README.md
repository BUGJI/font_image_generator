<p align="center">
  <img src="design/logo/icon.svg" width="96" height="96" alt="Font Generate 图标" />
</p>

# 字体生成工具 (Font Image Generator)

基于 **Electron + Vue 3 + Vite + TypeScript** 的桌面应用：将文本批量渲染为字体图片，支持按字符 / 单词 / 行拆分、加载系统字体、自定义 CSS 样式与多种导出格式。

## 功能特性

- **批量文字渲染**：输入一段文本，按「字符 / 单词 / 行」拆分，或逐条添加；字符按字素簇、单词按语言分词，拆分前实时显示将新增/跳过的数量，超大批量拆分前会再次确认；支持严格去重 / 忽略大小写 / 允许重复三种模式
- **系统字体支持**：扫描本机 TTF / OTF 字体（Windows / macOS / Linux），内嵌加载预览与导出；字体列表支持搜索、虚拟滚动和最近使用
- **撤销 / 重做**：添加、拆分、删除、清空、重命名、拖拽排序都可以撤销，支持 `Ctrl+Z` / `Ctrl+Shift+Z`
- **丰富的样式选项**：
  - 画布宽高、文字颜色、背景颜色（支持 RGBA 透明）
  - 字号缩放、字间距、行高、X / Y 偏移
  - 加粗 / 斜体 / 下划线 / 删除线
  - 结构化文字效果器：投影、轮廓投影、外描边、多层描边、发光、霓虹、模糊、3D 变换、渐变填充、图案填充、3D 立体、浮雕、色差分离、混合模式、颜色调整可拖拽叠加；保留自定义 CSS 作为兜底
  - 逐字效果：按字素簇对每个字独立施加波浪、拱形、弹跳、随机抖动 / 旋转、逐字缩放和颜色，支持跨行连续渐变与仅预览的相位动画；随机种子固定后预览与导出结果完全一致
- **实时预览**：默认每 2 秒自动轮播，轮播间隔和默认开启状态可配置，可随时暂停/继续；拖动/缩放/手动切换后会自动暂停一会儿；超出画布范围自动警告，可一键跳转或一键适应文字
- **多种导出方式**：保存到文件夹或打包为 ZIP；支持 PNG / JPG / WEBP 格式；同名文件可自动编号 / 覆盖 / 跳过
- **自定义文件名**：支持 `{timestamp}` `{text}` `{number}` `{ext}` 占位符模板，文字最大长度和编号位数可配置
- **便捷交互**：点击选中（Ctrl 多选 / Shift 连选）、双击编辑、Delete 删除、拖拽排序、F2 重命名；选中后可直接导出选中项；支持方向键在标签间移动
- **桌面体验**：自定义无边框窗口、明暗主题切换、窗口大小记忆、设置面板

<img width="800" height="600" alt="image" src="https://github.com/user-attachments/assets/e3e15abd-b415-4e9d-8535-26e6ffeba2f7" />

## 技术栈

| 层 | 技术 |
| --- | --- |
| 桌面框架 | Electron 43 |
| 前端框架 | Vue 3 (Composition API) |
| 构建工具 | Vite 8 + vue-tsc |
| 语言 | TypeScript |
| 渲染导出 | html-to-image (Canvas) |
| 压缩打包 | JSZip |
| 应用打包 | electron-builder (NSIS / AppImage / dmg) |

## 开发

```bash
# 安装依赖
npm install

# 启动开发模式（Vite + Electron 热更新）
npm run dev

# 类型检查 + 构建 + 打包桌面安装包
npm run build

# 仅预览构建产物
npm run preview

# 运行单元测试（拆分、文件名、CSS 解析、数值限制）
npm test

# 仅做类型检查
npm run typecheck

# 修改 design/logo/icon.svg 后重新生成图标 PNG（使用本机 Chrome / Edge）
npm run icons
```

打包产物输出到 `release/` 目录（如 `Font Generate Setup 1.0.0.exe`）。

## 发布（CI/CD）

仓库已配置 GitHub Actions：

- **CI**（`.github/workflows/ci.yml`）：PR 和推送到 `main` 时运行单元测试、类型检查与打包编译
- **Release**（`.github/workflows/release.yml`）：推送 `v*` 标签时自动构建 Windows NSIS 安装包，创建 GitHub Release 并上传 `release/` 下的安装包、blockmap 和 `latest.yml`

发布新版本：

```bash
npm version patch --no-git-tag-version   # 或 minor / major，也可以手动改 package.json
git commit -am "Bump to v1.0.7"
git tag v1.0.7
git push origin main --tags
```

`package.json` 的 `version` 必须与标签一致，否则 Release 工作流会直接失败。也可以在 Actions 页面手动触发 Release 工作流，此时只构建并上传 artifact，不创建 Release。安装包目前未做代码签名，Windows 首次运行时可能出现 SmartScreen 提示。

## 使用说明

1. **输入文本**：在左侧文本框中输入内容；空列表时可点击「载入示例文本」快速体验
   - 点击「添加」或按 `Ctrl+Enter` 逐条添加
   - 选择「字符 / 单词 / 行」后点击「拆分」（或按 `Alt+1 / Alt+2 / Alt+3`），下方会实时显示将新增和跳过的数量；一次超过 200 项会先确认
   - 可选择「忽略标点」以及去重模式（严格 / 忽略大小写 / 允许重复）；返回的文本会保留在列表，操作可通过撤销按钮或 `Ctrl+Z` 回退
2. **选择字体**：打开字体选择器搜索系统字体（自动内嵌加载），或使用默认 `sans-serif`
3. **调整样式**：设置画布尺寸、颜色、字号、间距等；在「效果器」中添加或拖拽叠加投影 / 描边 / 发光 / 模糊 / 3D / 渐变 / 图案 / 立体 / 浮雕 / 色差 / 混合模式等效果，需要额外样式时再使用「自定义 CSS」兜底
4. **预览确认**：中间区域轮播预览每个文本，可暂停/继续、切换上一个/下一个，或使用「适应」/「1:1」缩放；红色警告表示有文本超出画布，可一键适应文字
5. **导出图片**：底部可选择导出「全部」或「选中」文本；点击「保存到文件夹」批量保存，点击复制按钮获取当前图片，或展开菜单选择「保存为 ZIP 格式」

### 快捷键

| 快捷键 | 功能 |
| --- | --- |
| `Ctrl+Enter` | 添加当前文本 |
| `Alt+1` | 按字符拆分 |
| `Alt+2` | 按单词拆分 |
| `Alt+3` | 按行拆分 |
| `Delete` | 删除选中的文本 |
| `F2` | 重命名选中的文本 |
| `Ctrl+点击` | 多选 |
| `Shift+点击` | 连选 |
| `Ctrl+Z` | 撤销 |
| `Ctrl+Shift+Z` / `Ctrl+Y` | 重做 |
| `Space` | 选中 / 取消选中聚焦的文本 |
| `Enter` | 编辑聚焦的文本 |
| `↑ / ↓ / ← / →` | 在文本之间移动焦点 |
| `Home` / `End` | 跳到第一个 / 最后一个文本 |
| `Ctrl+滚轮` | 缩放预览 |

### 文件名占位符

| 占位符 | 说明 |
| --- | --- |
| `{timestamp}` | 时间戳（`yyyyMMdd-HHmmss`） |
| `{text}` | 文本内容 |
| `{number}` | 文本编号（默认 8 位补零，可配置 1–8 位） |
| `{ext}` | 扩展名（无点号） |

默认格式：`{timestamp}.{text}.{ext}`，可在「设置 → 文件名偏好」中修改。

> 文本中的 Windows 非法字符（`/ \ : * ? " < > |` 等）会被替换为 `_`；同名文件默认自动追加 `-2`、`-3` 序号，也可在「设置 → 保存」中改为覆盖或跳过。

## 项目结构

```
font_generate/
├── electron/            # Electron 主进程与预加载脚本
│   ├── main/            # 主进程（窗口、系统字体扫描、文件保存 IPC）
│   ├── preload/         # contextBridge 预加载
│   └── shared/          # 主进程 / 渲染进程共用的 IPC 类型
├── shared/              # 两端共用的文件名清洗逻辑
├── design/logo/         # 图标源文件（SVG）
├── build/               # 打包用图标（由 npm run icons 生成）
├── scripts/             # 图标生成脚本
├── public/              # 静态资源（首屏主题恢复脚本、应用图标）
├── src/                 # 渲染进程
│   ├── components/      # 设置、取色器、导出栏；splitter/ 下为文本、标签、字体、检查器、预览舞台；fields/ 下为表单控件
│   ├── composables/     # 设置持久化、工作区、标签、字体、预览、导出与拆分器上下文
│   ├── i18n/            # 多语言文案（zh-CN / en / ko）
│   ├── lib/             # 文件名、CSS 解析等纯函数
│   ├── views/           # 主界面 Splitter
│   └── main.ts          # 应用入口
├── index.html
├── package.json
└── vite.config.ts
```

## 许可证

[MIT](LICENSE) © 2026 BUGJI
