# Font Image Generator (폰트 생성 도구)

**Languages:** [简体中文](README.md) · [English](README.en.md) · [한국어](README.ko.md)

A desktop app built with **Electron + Vue 3 + Vite + TypeScript** that renders text into font images in batches. Supports splitting by character / word / line, loading system fonts, custom CSS styles, and multiple export formats. The UI is available in **Simplified Chinese, English, and Korean**.

## Features

- **Batch text rendering**: Enter a block of text and split it by "character / word / line" with one click, or add items one by one — images are generated for each item automatically
- **System font support**: Scans local TTF / OTF fonts (Windows / macOS / Linux) and embeds them for preview and export
- **Rich style options**:
  - Canvas width / height, text color, background color (RGBA transparency supported)
  - Font scale, letter spacing, line height, X / Y offset
  - Bold / italic / underline / strikethrough
  - Custom CSS styles with built-in presets: font stroke, anaglyph, 3D rotation, blur, glow
- **Live preview**: Auto-cycles preview of every text every 1 second; warns when text exceeds canvas bounds and lets you jump to it
- **Multiple export methods**: Save to folder or bundle as ZIP; PNG / JPG / WEBP formats
- **Custom filenames**: `{timestamp}` `{text}` `{number}` `{ext}` placeholder templates
- **Convenient interactions**: Click to select (Ctrl multi-select / Shift range-select), click selected item to edit, Delete to remove, drag to reorder, F2 to rename
- **Desktop experience**: Frameless window, light/dark theme, window size memory, settings panel

<img width="800" height="600" alt="image" src="https://github.com/user-attachments/assets/e3e15abd-b415-4e9d-8535-26e6ffeba2f7" />

## Tech Stack

| Layer | Technology |
| --- | --- |
| Desktop framework | Electron 43 |
| Frontend framework | Vue 3 (Composition API) + Vue Router |
| Build tool | Vite 8 + vue-tsc |
| Language | TypeScript |
| Rendering / export | html-to-image (Canvas) |
| Compression | JSZip |
| App packaging | electron-builder (NSIS / AppImage / dmg) |

## Development

```bash
# Install dependencies
npm install

# Start dev mode (Vite + Electron hot reload)
npm run dev

# Type-check + build + package desktop installer
npm run build

# Preview the build output only
npm run preview
```

Build artifacts are output to the `release/` directory (e.g. `Font Generate Setup 1.0.0.exe`).

## Usage

1. **Enter text**: Type content in the left text box
   - Click **Add** or press `Ctrl+Enter` to add items one by one
   - Click **Split by char / word / line** or press `Alt+1 / Alt+2 / Alt+3` to split in batch
2. **Choose a font**: Pick a font file from the system font list (embedded automatically) or use the default `sans-serif`
3. **Adjust styles**: Set canvas size, colors, font size, spacing, etc.; for fancier effects write CSS directly in the **Custom CSS** box or use the preset buttons
4. **Preview**: The center area cycles through every text every 1 second; a red warning means some text exceeds the canvas
5. **Export**: Click **Save to folder** at the bottom right to save in batch, or expand the menu to choose **Save as ZIP**

### Language Settings

Open **Settings → General → Language** to switch between 简体中文 / English / 한국어. Your choice is remembered locally.

### Shortcuts

| Shortcut | Action |
| --- | --- |
| `Ctrl+Enter` | Add current text |
| `Alt+1` | Split by character |
| `Alt+2` | Split by word |
| `Alt+3` | Split by line |
| `Delete` | Delete selected texts |
| `F2` | Rename selected text |
| `Ctrl+Click` | Multi-select |
| `Shift+Click` | Range-select |

### Filename Placeholders

| Placeholder | Description |
| --- | --- |
| `{timestamp}` | Timestamp (`yyyyMMdd-HHmmss`) |
| `{text}` | Text content |
| `{number}` | Text number (zero-padded to 8 digits) |
| `{ext}` | Extension (without dot) |

Default format: `{timestamp}.{text}.{ext}`, configurable under **Settings → Filename preference**.

## Project Structure

```
font_generate/
├── electron/            # Electron main process & preload scripts
│   ├── main/            # Main process (window, system font scan, file-save IPC)
│   └── preload/         # contextBridge preload
├── src/                 # Renderer process
│   ├── components/      # Settings panel, RGBA color picker, etc.
│   ├── composables/     # Settings persistence (theme, filename format, window memory)
│   ├── i18n/            # Locale messages (zh-CN / en / ko)
│   ├── router/          # Router (hash mode)
│   ├── views/           # Main Splitter view
│   └── main.ts          # App entry
├── index.html
├── package.json
└── vite.config.ts
```

## License

[MIT](LICENSE) © 2026 BUGJI
