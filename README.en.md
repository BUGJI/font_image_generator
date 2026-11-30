<p align="center">
  <img src="design/logo/icon.svg" width="96" height="96" alt="Font Generate icon" />
</p>

# Font Image Generator

**Languages:** [简体中文](README.md) · [English](README.en.md) · [한국어](README.ko.md)

A desktop app built with **Electron + Vue 3 + Vite + TypeScript** that renders text into font images in batches. Supports splitting by character / word / line, loading system fonts, custom CSS styles, and multiple export formats. The UI is available in **Simplified Chinese, English, and Korean**.

## Features

- **Batch text rendering**: Split by "character / word / line" (grapheme-aware characters, locale-aware words) with a live count of what will be added or skipped, or add items one by one; very large splits ask for confirmation first; supports strict / ignore-case / allow-duplicates dedupe modes
- **System font support**: Scans local TTF / OTF fonts (Windows / macOS / Linux), embeds them for preview and export; the font list supports search, virtual scrolling and recent items
- **Undo / redo**: Add, split, delete, clear, rename and drag-reorder can be undone with `Ctrl+Z` / `Ctrl+Shift+Z`
- **Rich style options**:
  - Canvas width / height, text color, background color (RGBA transparency supported)
  - Font scale, letter spacing, line height, X / Y offset
  - Bold / italic / underline / strikethrough
  - Structured text effects: shadow, contour shadow, outline, multi-stroke, glow, neon, blur, 3D transform, gradient fill, pattern fill, 3D extrusion, emboss, chromatic split, blend mode and color grading stack by drag-and-drop; custom CSS remains as a fallback
  - Per-letter effects: wave, arch, bounce, random jitter / rotation, per-character scale and colors applied per grapheme cluster; continuous multi-line gradients and a preview-only phase animation, with a fixed random seed keeping preview and export identical
- **Live preview**: Auto-cycles texts with a configurable interval (default 2 seconds) and play/pause; pauses briefly after dragging, zooming or manually switching; warns when text exceeds canvas bounds and lets you jump to it or fit the text with one click
- **Multiple export methods**: Save to folder or bundle as ZIP; PNG / JPG / WEBP formats; existing files can be renamed, overwritten or skipped
- **Custom filenames**: `{timestamp}` `{text}` `{number}` `{ext}` placeholder templates; text length and number padding are configurable
- **Convenient interactions**: Click to select (Ctrl multi-select / Shift range-select), double-click to edit, Delete to remove, drag to reorder, F2 to rename; export the selected items directly; arrow keys move focus between texts
- **Desktop experience**: Frameless window, light/dark theme, window size memory, settings panel

<img width="800" height="600" alt="image" src="https://github.com/user-attachments/assets/e3e15abd-b415-4e9d-8535-26e6ffeba2f7" />

## Tech Stack

| Layer | Technology |
| --- | --- |
| Desktop framework | Electron 43 |
| Frontend framework | Vue 3 (Composition API) |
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

# Run unit tests (splitting, filenames, CSS parsing, clamps)
npm test

# Type-check only
npm run typecheck

# Regenerate icon PNGs after editing design/logo/icon.svg (uses local Chrome / Edge)
npm run icons
```

Build artifacts are output to the `release/` directory (e.g. `Font Generate Setup 1.0.0.exe`).

## Release (CI/CD)

GitHub Actions workflows are configured:

- **CI** (`.github/workflows/ci.yml`): runs unit tests, type checking and the bundle build on pull requests and pushes to `main`
- **Release** (`.github/workflows/release.yml`): on a `v*` tag push, builds the Windows NSIS installer, creates a GitHub Release and uploads the installer, blockmap and `latest.yml` from `release/`

To publish a new version:

```bash
npm version patch --no-git-tag-version   # or minor / major, or edit package.json manually
git commit -am "Bump to v1.0.7"
git tag v1.0.7
git push origin main --tags
```

The `version` in `package.json` must match the tag, otherwise the Release workflow fails. You can also trigger the Release workflow manually from the Actions tab; it then only builds and uploads an artifact without creating a Release. The installer is not code-signed yet, so Windows may show a SmartScreen warning on first run.

## Usage

1. **Enter text**: Type content in the left text box; when the list is empty, click **Load sample texts** to try it out
   - Click **Add** or press `Ctrl+Enter` to add items one by one
   - Choose **Chars / Words / Lines** and click **Split** (or press `Alt+1 / Alt+2 / Alt+3`); the live preview shows how many items will be added or skipped, and splits over 200 items ask for confirmation
   - **Ignore punctuation** and the dedupe mode (strict / ignore case / allow duplicates) are optional; use the undo button or `Ctrl+Z` to revert
2. **Choose a font**: Open the font picker and search system fonts (embedded automatically) or use the default `sans-serif`
3. **Adjust styles**: Set canvas size, colors, font size, spacing, etc.; add or drag effects (shadow, outline, glow, blur, 3D, gradient, pattern, extrusion, emboss, chromatic split, blend mode) in the **Effects** rack, and use **Custom CSS** as a fallback
4. **Preview**: The center area cycles through every text (play/pause, previous/next, **Fit** / **1:1** zoom); a red warning means some text exceeds the canvas, with a one-click fit
5. **Export**: Choose **All** or **Selected** in the bottom bar, click **Save to folder**, use the copy button for the current image, or expand the menu to choose **Save as ZIP**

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
| `Ctrl+Z` | Undo |
| `Ctrl+Shift+Z` / `Ctrl+Y` | Redo |
| `Space` | Toggle selection of the focused text |
| `Enter` | Edit the focused text |
| `↑ / ↓ / ← / →` | Move focus between texts |
| `Home` / `End` | Jump to the first / last text |
| `Ctrl+Wheel` | Zoom the preview |

### Filename Placeholders

| Placeholder | Description |
| --- | --- |
| `{timestamp}` | Timestamp (`yyyyMMdd-HHmmss`) |
| `{text}` | Text content |
| `{number}` | Text number (zero-padded to 8 digits by default, configurable 1–8) |
| `{ext}` | Extension (without dot) |

Default format: `{timestamp}.{text}.{ext}`, configurable under **Settings → Filename preference**.

> Windows-invalid characters in the text are replaced with `_`; existing files are renamed with `-2`, `-3` by default, or can be overwritten/skipped under **Settings → Saving**.

## Project Structure

```
font_generate/
├── electron/            # Electron main process & preload scripts
│   ├── main/            # Main process (window, system font scan, file-save IPC)
│   ├── preload/         # contextBridge preload
│   └── shared/          # IPC types shared by main and renderer
├── shared/              # Filename sanitizing shared by both processes
├── design/logo/         # Icon source (SVG)
├── build/               # Packaging icons (generated by npm run icons)
├── scripts/             # Icon rendering script
├── public/              # Static assets (theme bootstrap script, app icon)
├── src/                 # Renderer process
│   ├── components/      # Settings, color picker, export bar; splitter/ has text, tags, font, inspector, preview; fields/ has form controls
│   ├── composables/     # Settings persistence, workspace, tags, fonts, preview, export, splitter context
│   ├── i18n/            # Locale messages (zh-CN / en / ko)
│   ├── lib/             # Pure helpers (filename, CSS parsing)
│   ├── views/           # Main Splitter view
│   └── main.ts          # App entry
├── index.html
├── package.json
└── vite.config.ts
```

## License

[MIT](LICENSE) © 2026 BUGJI
