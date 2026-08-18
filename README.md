# 字体生成工具 (Font Image Generator)

**Languages:** [简体中文](README.md) · [English](README.en.md) · [한국어](README.ko.md)

基于 **Electron + Vue 3 + Vite + TypeScript** 的桌面应用：将文本批量渲染为字体图片，支持按字符 / 单词 / 行拆分、加载系统字体、自定义 CSS 样式与多种导出格式。界面支持 **简体中文 / English / 한국어** 三种语言。

## 功能特性

- **批量文字渲染**：输入一段文本，按「字符 / 单词 / 行」一键拆分，或逐条添加，自动生成对应数量的图片
- **系统字体支持**：扫描本机 TTF / OTF 字体（Windows / macOS / Linux），内嵌加载预览与导出
- **丰富的样式选项**：
  - 画布宽高、文字颜色、背景颜色（支持 RGBA 透明）
  - 字号缩放、字间距、行高、X / Y 偏移
  - 加粗 / 斜体 / 下划线 / 删除线
  - 自定义 CSS 样式，内置预设：字体描边、像差、3D 旋转、模糊、外发光
- **实时预览**：每 1 秒自动轮播预览所有文本，超出画布范围自动警告并一键跳转
- **多种导出方式**：保存到文件夹或打包为 ZIP；支持 PNG / JPG / WEBP 格式
- **自定义文件名**：支持 `{timestamp}` `{text}` `{number}` `{ext}` 占位符模板
- **便捷交互**：点击选中（Ctrl 多选 / Shift 连选）、双击编辑、Delete 删除、拖拽排序、F2 重命名
- **桌面体验**：自定义无边框窗口、明暗主题切换、窗口大小记忆、设置面板
- **多语言界面**：简体中文 / English / 한국어 一键切换（设置 → 常规 → 语言）

<img width="800" height="600" alt="image" src="https://github.com/user-attachments/assets/e3e15abd-b415-4e9d-8535-26e6ffeba2f7" />

<img width="800" height="600" alt="image" src="https://github.com/user-attachments/assets/e3e15abd-b415-4e9d-8535-26e6ffeba2f7" />


## 技术栈

| 层 | 技术 |
| --- | --- |
| 桌面框架 | Electron 43 |
| 前端框架 | Vue 3 (Composition API) + Vue Router |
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
```

打包产物输出到 `release/` 目录（如 `Font Generate Setup 1.0.0.exe`）。

## 使用说明

1. **输入文本**：在左侧文本框中输入内容
   - 点击「添加」或按 `Ctrl+Enter` 逐条添加
   - 点击「按字符拆分 / 按单词拆分 / 按行拆分」或按 `Alt+1 / Alt+2 / Alt+3` 批量拆分
2. **选择字体**：从系统字体列表中选择字体文件（自动内嵌加载），或使用默认 `sans-serif`
3. **调整样式**：设置画布尺寸、颜色、字号、间距等；需要更复杂的效果时在「自定义 CSS 样式」中直接写 CSS，或使用预设按钮
4. **预览确认**：中间区域每 1 秒轮播预览每个文本，红色警告表示有文本超出画布
5. **导出图片**：点击右下角「保存到文件夹」批量保存，或展开菜单选择「保存为 ZIP 格式」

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

### 文件名占位符

| 占位符 | 说明 |
| --- | --- |
| `{timestamp}` | 时间戳（`yyyyMMdd-HHmmss`） |
| `{text}` | 文本内容 |
| `{number}` | 文本编号（8 位补零） |
| `{ext}` | 扩展名（无点号） |

默认格式：`{timestamp}.{text}.{ext}`，可在「设置 → 文件名偏好」中修改。

## 项目结构

```
font_generate/
├── electron/            # Electron 主进程与预加载脚本
│   ├── main/            # 主进程（窗口、系统字体扫描、文件保存 IPC）
│   └── preload/         # contextBridge 预加载
├── src/                 # 渲染进程
│   ├── components/      # 设置面板、RGBA 取色器等组件
│   ├── composables/     # 设置持久化（主题、文件名格式、窗口记忆）
│   ├── router/          # 路由（哈希模式）
│   ├── views/           # 主界面 Splitter
│   └── main.ts          # 应用入口
├── index.html
├── package.json
└── vite.config.ts
```

## 许可证

[MIT](LICENSE) © 2026 BUGJI
