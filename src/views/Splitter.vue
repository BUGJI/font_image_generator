<script setup lang="ts">
import { ref, reactive, computed, watch, nextTick, onMounted, onUnmounted } from 'vue'
import JSZip from 'jszip'
import { toCanvas } from 'html-to-image'
import RgbaPicker from '@/components/RgbaPicker.vue'
import { useSettings } from '@/composables/useSettings'
import { useI18n } from '@/i18n'

const { filenameFormat, rememberSaveLocation, lastSaveDir, preferAppLangForFontNames } = useSettings()
const { t, locale: appLocale } = useI18n()

const splitterTags = ref<string[]>([])
const selectedIndices = new Set<number>()
let lastSelectedIndex = -1
const currentCharIndex = ref(0)
const renderKey = ref(0)

const isEditing = ref(false)
const editingIndex = ref(-1)
const editValue = ref('')

const loadedFontName = ref('sans-serif')
const isCustomFont = ref(false)
const bold = ref(false)
const italic = ref(false)
const underline = ref(false)
const strikethrough = ref(false)
const customFontStyle = ref('')

const text = ref('')
const status = ref('')
const statusColor = ref('#333')
const previewFilename = ref('-')
const warningVisible = ref(false)
const warningText = ref('')
const showSaveMenu = ref(false)
const saving = ref(false)
let warningJumpIndex: number[] = []
let previewTimer: ReturnType<typeof setInterval> | null = null

const previewText = ref('')
const exportText = ref('')
const exportRoot = ref<HTMLElement | null>(null)
const previewBox = ref<HTMLElement | null>(null)
const previewScale = ref(1)
let boxObserver: ResizeObserver | null = null

const options = reactive({
  width: 512,
  height: 512,
  textColor: '#ffffffff',
  bgColor: '#00000000',
  scale: 1,
  letterSpacing: 0,
  lineHeight: 1.2,
  x: 0,
  y: 0,
  format: 'image/png'
})

const fonts = ref<SystemFontInfo[]>([])
const fontFilter = ref('')
const selectedFontPath = ref('')
const fontLoading = ref(false)
const fontStatus = ref('')

const filteredFonts = computed(() => {
  const kw = fontFilter.value.trim().toLowerCase()
  if (!kw) return fonts.value
  return fonts.value.filter(f => f.name.toLowerCase().includes(kw))
})

const tagItems = computed(() => {
  void renderKey.value
  return splitterTags.value.map((tag, index) => ({
    tag,
    index,
    selected: selectedIndices.has(index)
  }))
})

function parseRawCssDeclarations(css: string): Record<string, string> {
  const result: Record<string, string> = {}
  for (const decl of css.split(';')) {
    const idx = decl.indexOf(':')
    if (idx === -1) continue
    const prop = decl.slice(0, idx).trim()
    if (!prop) continue
    result[prop] = decl.slice(idx + 1).trim().split('/*')[0].trim()
  }
  return result
}

const previewRootStyle = computed(() => ({
  width: `${options.width}px`,
  height: `${options.height}px`,
  'background-color': hexToRgba(options.bgColor)
}))

const previewTextStyle = computed(() => {
  const ls = options.letterSpacing
  const size = getFontSize()
  const style: Record<string, string> = {
    'font-family': `"${loadedFontName.value}"`,
    'font-size': `${size}px`,
    'line-height': String(options.lineHeight),
    'letter-spacing': `${ls}px`,
    'margin-right': `${-ls}px`,
    color: hexToRgba(options.textColor),
    'text-align': 'center',
    'white-space': 'pre-line',
    transform: `translate(${options.x}px, ${options.y}px)`
  }
  if (bold.value) style['font-weight'] = 'bold'
  if (italic.value) style['font-style'] = 'italic'
  const deco: string[] = []
  if (underline.value) deco.push('underline')
  if (strikethrough.value) deco.push('line-through')
  if (deco.length > 0) style['text-decoration'] = deco.join(' ')

  Object.assign(style, parseRawCssDeclarations(customFontStyle.value))
  return style
})

function getExt() {
  if (options.format === 'image/jpeg') return '.jpg'
  if (options.format === 'image/webp') return '.webp'
  return '.png'
}

interface ParsedCss {
  fontSize?: number
  fontWeight?: string
  fontStyle?: string
  color?: string
  stroke?: { width: number; color: string }
  textShadow?: { offsetX: number; offsetY: number; blur: number; color: string }
}

function parseCustomCss(css: string): ParsedCss {
  const result: ParsedCss = {}
  const decls = css.split(';')
  for (const decl of decls) {
    const idx = decl.indexOf(':')
    if (idx === -1) continue
    const prop = decl.slice(0, idx).trim().toLowerCase()
    const value = decl.slice(idx + 1).trim()
    if (prop === 'font-size') {
      const m = value.match(/([\d.]+)px/)
      if (m) result.fontSize = parseFloat(m[1])
    } else if (prop === 'font-weight') {
      result.fontWeight = value
    } else if (prop === 'font-style') {
      result.fontStyle = value
    } else if (prop === 'color') {
      result.color = value
    } else if (prop === '-webkit-text-stroke' || prop === 'text-stroke') {
      const m = value.match(/([\d.]+)(?:px)?\s+(.+)/)
      if (m) result.stroke = { width: parseFloat(m[1]), color: m[2].trim() }
    } else if (prop === 'text-shadow') {
      const m = value.split(',')[0].trim().match(/([-+]?[\d.]+)(?:px)?\s+([-+]?[\d.]+)(?:px)?(?:\s+([-+]?[\d.]+)(?:px)?)?\s*(.*)/)
      if (m) {
        result.textShadow = {
          offsetX: parseFloat(m[1]),
          offsetY: parseFloat(m[2]),
          blur: m[3] ? parseFloat(m[3]) : 0,
          color: (m[4] || '').trim() || '#000000'
        }
      }
    }
  }
  return result
}

function getFontSize() {
  const parsed = parseCustomCss(customFontStyle.value)
  return parsed.fontSize ?? options.height * 0.8 * options.scale
}

function buildFontString(fontSize: number) {
  const parsed = parseCustomCss(customFontStyle.value)
  const parts: string[] = []
  if (parsed.fontStyle) parts.push(parsed.fontStyle)
  else if (italic.value) parts.push('italic')
  if (parsed.fontWeight) parts.push(String(parsed.fontWeight))
  else if (bold.value) parts.push('bold')
  parts.push(`${fontSize}px "${loadedFontName.value}"`)
  return parts.join(' ')
}

function pad8(n: number) {
  return String(n).padStart(8, '0')
}

function formatTimestamp(d = new Date()) {
  const p = (x: number) => String(x).padStart(2, '0')
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`
}

// 文件名长度限制：总长度上限 + 每个占位符规则的最大长度
const MAX_FILENAME_TOTAL = 150
const MAX_TEXT_LEN = 60
const MAX_EXT_LEN = 10

function truncateStr(s: string, max: number) {
  if (max <= 0) return ''
  const chars = Array.from(s)
  return chars.length > max ? chars.slice(0, max).join('') : s
}

function buildFilename(tag: string, index: number, ts = formatTimestamp()) {
  const fmt = filenameFormat.value || '{timestamp}.{text}.{ext}'
  // 每个规则的最大长度（timestamp 固定 15 位、number 固定 8 位，无需限制）
  const textPart = truncateStr(tag.replace(/\n/g, ' '), MAX_TEXT_LEN)
  const extPart = truncateStr(getExt().slice(1), MAX_EXT_LEN)
  let name = fmt
    .replace(/\{timestamp\}/g, ts)
    .replace(/\{text\}/g, textPart)
    .replace(/\{number\}/g, pad8(index + 1))
    .replace(/\{ext\}/g, extPart)
  // 总长度上限：超限时优先压缩 {text} 部分（若格式不含 {text}，则直接截断整体）
  if (name.length > MAX_FILENAME_TOTAL) {
    const overflow = name.length - MAX_FILENAME_TOTAL
    const textSlice = truncateStr(textPart, textPart.length - overflow)
    name = fmt
      .replace(/\{timestamp\}/g, ts)
      .replace(/\{text\}/g, textSlice)
      .replace(/\{number\}/g, pad8(index + 1))
      .replace(/\{ext\}/g, extPart)
    if (name.length > MAX_FILENAME_TOTAL) {
      name = truncateStr(name, MAX_FILENAME_TOTAL)
    }
  }
  return name
}

function hexToRgba(hex: string) {
  const r = parseInt(hex.slice(1, 3), 16)
  const g = parseInt(hex.slice(3, 5), 16)
  const b = parseInt(hex.slice(5, 7), 16)
  const aHex = hex.slice(7, 9)
  const a = aHex ? parseInt(aHex, 16) / 255 : 1
  return `rgba(${r}, ${g}, ${b}, ${a})`
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = ''
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + chunk)))
  }
  return btoa(binary)
}

function measureTextWithSpacing(
  ctx: CanvasRenderingContext2D,
  textStr: string,
  letterSpacing: number
) {
  if (letterSpacing === 0) return ctx.measureText(textStr).width
  const chars = [...textStr]
  let totalWidth = 0
  for (const ch of chars) totalWidth += ctx.measureText(ch).width
  totalWidth += letterSpacing * Math.max(0, chars.length - 1)
  return totalWidth
}

function measureTextMultiline(ctx: CanvasRenderingContext2D, textStr: string, letterSpacing: number) {
  const ls = letterSpacing || 0
  const lines = textStr.split('\n')
  let maxWidth = 0
  for (const line of lines) {
    const w = measureTextWithSpacing(ctx, line, ls)
    if (w > maxWidth) maxWidth = w
  }
  return maxWidth
}

function setFont(ctx: CanvasRenderingContext2D, fontSize: number) {
  ctx.font = buildFontString(fontSize)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
}

function updatePreview() {
  const previewTag = splitterTags.value.length > 0
    ? splitterTags.value[currentCharIndex.value % splitterTags.value.length]
    : ''
  const previewIndex = splitterTags.value.length > 0
    ? currentCharIndex.value % splitterTags.value.length
    : 0

  previewText.value = previewTag

  if (previewTag) {
    previewFilename.value = buildFilename(previewTag, previewIndex)
  } else {
    previewFilename.value = '-'
  }

  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')
  const truncated: number[] = []
  if (ctx) {
    const fontSize = getFontSize()
    setFont(ctx, fontSize)
    const centerX = options.width / 2 + options.x
    const centerY = options.height / 2 + options.y
    splitterTags.value.forEach((tag, index) => {
      const mw = measureTextMultiline(ctx, tag, options.letterSpacing)
      const lines = tag.split('\n')
      const lineHeight = fontSize * options.lineHeight
      const totalTextHeight = lineHeight * lines.length
      const halfW = mw / 2
      const halfH = totalTextHeight / 2
      if (
        centerX - halfW < 0 || centerX + halfW > options.width ||
        centerY - halfH < 0 || centerY + halfH > options.height
      ) {
        truncated.push(index)
      }
    })
  }

    warningJumpIndex = truncated
  if (truncated.length > 0) {
    warningVisible.value = true
    warningText.value = t('status.warningTruncated', { count: truncated.length })
  } else {
    warningVisible.value = false
  }
}

function onWarningClick() {
  if (warningJumpIndex.length === 0) return
  let nextIndex = warningJumpIndex.find(i => i > currentCharIndex.value)
  if (nextIndex === undefined) nextIndex = warningJumpIndex[0]
  currentCharIndex.value = nextIndex
  startPreviewCycle()
  updatePreview()
}

function startPreviewCycle() {
  if (previewTimer) clearInterval(previewTimer)
  previewTimer = setInterval(() => {
    let targets = Array.from(selectedIndices).sort((a, b) => a - b)
    if (targets.length === 0) {
      if (splitterTags.value.length > 0) {
        currentCharIndex.value = (currentCharIndex.value + 1) % splitterTags.value.length
        updatePreview()
      }
    } else {
      const pos = targets.indexOf(currentCharIndex.value)
      if (pos === -1) {
        currentCharIndex.value = targets[0]
      } else {
        currentCharIndex.value = targets[(pos + 1) % targets.length]
      }
      updatePreview()
    }
  }, 1000)
}

async function loadFonts() {
  fontLoading.value = true
  try {
    const preferredLocale = preferAppLangForFontNames.value ? appLocale.value : undefined
    fonts.value = (await window.electronAPI?.listSystemFonts(preferredLocale)) ?? []
    fontStatus.value = ''
  } catch (err) {
    console.error(err)
    fontStatus.value = t('status.fontListFailed')
  } finally {
    fontLoading.value = false
  }
}

watch([preferAppLangForFontNames, appLocale], () => {
  loadFonts()
})

async function onFontSelect() {
  const f = fonts.value.find(x => x.path === selectedFontPath.value)
  if (!f) return
  fontStatus.value = t('status.fontLoading')
  try {
    const ext = f.path.slice(f.path.lastIndexOf('.')).toLowerCase()
    if (ext === '.ttc' || ext === '.otc') {
      const candidates = [...new Set([f.familyName, f.name].filter(Boolean))]
      for (const family of candidates) {
        if (document.fonts.check(`32px "${family}"`)) {
          loadedFontName.value = family
          isCustomFont.value = true
          bold.value = false
          italic.value = false
          fontStatus.value = t('status.fontLoaded', { name: f.name })
          updatePreview()
          return
        }
      }
      fontStatus.value = t('status.fontLoadFailed')
      return
    }
    const data = await window.electronAPI?.readSystemFont(f.path)
    if (!data) {
      fontStatus.value = t('status.fontReadFailed')
      return
    }
    const family = `systemFont_${Date.now()}`
    const b64 = bytesToBase64(data)
    const styleEl = document.createElement('style')
    styleEl.textContent = `@font-face { font-family: "${family}"; src: url(data:font/ttf;base64,${b64}) format("truetype"); }`
    document.head.appendChild(styleEl)
    await document.fonts.load(`32px "${family}"`)
    loadedFontName.value = family
    isCustomFont.value = true
    bold.value = false
    italic.value = false
    fontStatus.value = t('status.fontLoaded', { name: f.name })
    updatePreview()
  } catch (err) {
    console.error(err)
    fontStatus.value = t('status.fontLoadFailed')
  }
}

function toggleFontStyle(style: 'bold' | 'italic' | 'underline' | 'strikethrough') {
  if ((style === 'bold' || style === 'italic') && isCustomFont.value) return
  if (style === 'bold') bold.value = !bold.value
  else if (style === 'italic') italic.value = !italic.value
  else if (style === 'underline') underline.value = !underline.value
  else if (style === 'strikethrough') strikethrough.value = !strikethrough.value
  updatePreview()
}

function addSplitTag() {
  const val = text.value.trim()
  if (!val) return
  if (!splitterTags.value.includes(val)) {
    splitterTags.value.push(val)
    text.value = ''
    updatePreview()
  } else {
    text.value = ''
  }
}

function splitBy(mode: 'char' | 'word' | 'line') {
  const raw = text.value
  if (!raw.trim()) return
  let newTags: string[] = []
  if (mode === 'char') {
    newTags = raw.replace(/\s/g, '').split('')
  } else if (mode === 'word') {
    newTags = raw.split(/\s+/).filter(s => s.length > 0)
  } else if (mode === 'line') {
    newTags = raw.split(/\n/).map(s => s.trim()).filter(s => s.length > 0)
  }
  if (newTags.length > 0) {
    selectedIndices.clear()
    const uniqueNewTags = [...new Set(newTags)].filter(tag => !splitterTags.value.includes(tag))
    splitterTags.value.push(...uniqueNewTags)
    text.value = ''
    updatePreview()
  }
}

function handleTextKeydown(e: KeyboardEvent) {
  if (e.key === 'Enter' && e.ctrlKey) {
    e.preventDefault()
    addSplitTag()
  } else if (e.altKey && e.key === '1') {
    e.preventDefault()
    splitBy('char')
  } else if (e.altKey && e.key === '2') {
    e.preventDefault()
    splitBy('word')
  } else if (e.altKey && e.key === '3') {
    e.preventDefault()
    splitBy('line')
  }
}

function deleteSelectedTags() {
  if (isEditing.value) return
  if (selectedIndices.size === 0) return
  const indices = Array.from(selectedIndices).sort((a, b) => b - a)
  indices.forEach(idx => splitterTags.value.splice(idx, 1))
  selectedIndices.clear()
  lastSelectedIndex = -1
  currentCharIndex.value = 0
  renderKey.value++
  updatePreview()
}

async function clearAllTags() {
  if (splitterTags.value.length === 0) return
  if (!confirm(t('status.confirmClear'))) return
  splitterTags.value = []
  selectedIndices.clear()
  lastSelectedIndex = -1
  currentCharIndex.value = 0
  renderKey.value++
  updatePreview()
}

function onTagClick(index: number, e: MouseEvent) {
  e.stopPropagation()
  if (isEditing.value) return
  const active = document.activeElement as HTMLElement | null
  if (active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA')) {
    active.blur()
  }

  if (e.ctrlKey) {
    if (selectedIndices.has(index)) selectedIndices.delete(index)
    else {
      selectedIndices.add(index)
      lastSelectedIndex = index
    }
  } else if (e.shiftKey && lastSelectedIndex !== -1) {
    selectedIndices.clear()
    const start = Math.min(lastSelectedIndex, index)
    const end = Math.max(lastSelectedIndex, index)
    for (let i = start; i <= end; i++) selectedIndices.add(i)
  } else {
    if (selectedIndices.has(index) && selectedIndices.size === 1) {
      startEdit(index)
      renderKey.value++
      return
    }
    selectedIndices.clear()
    selectedIndices.add(index)
    lastSelectedIndex = index
  }

  if (selectedIndices.size > 0 && selectedIndices.has(index)) {
    currentCharIndex.value = index
  }
  renderKey.value++
  updatePreview()
}

function onContainerClick(e: MouseEvent) {
  if (e.target === e.currentTarget) {
    selectedIndices.clear()
    lastSelectedIndex = -1
    renderKey.value++
    updatePreview()
  }
}

function onDragStart(index: number, e: DragEvent) {
  if (!e.dataTransfer) return
  e.dataTransfer.effectAllowed = 'move'
  e.dataTransfer.setData('text/plain', String(index))
  ;(e.currentTarget as HTMLElement).classList.add('dragging')
}

function onDragEnd(e: DragEvent) {
  ;(e.currentTarget as HTMLElement).classList.remove('dragging')
}

function onDragOver(e: DragEvent) {
  e.preventDefault()
  if (e.dataTransfer) e.dataTransfer.dropEffect = 'move'
}

function onDrop(index: number, e: DragEvent) {
  e.preventDefault()
  const from = parseInt(e.dataTransfer?.getData('text/plain') ?? '')
  if (!isNaN(from) && from !== index) {
    const [moved] = splitterTags.value.splice(from, 1)
    splitterTags.value.splice(index, 0, moved)
    selectedIndices.clear()
    renderKey.value++
    updatePreview()
  }
}

function removeTag(index: number) {
  splitterTags.value.splice(index, 1)
  selectedIndices.clear()
  renderKey.value++
  updatePreview()
}

async function startEdit(index: number) {
  if (isEditing.value) return
  editingIndex.value = index
  editValue.value = splitterTags.value[index]
  isEditing.value = true
  await nextTick()
  renderKey.value++
}

function setEditRef(el: unknown) {
  const input = el as HTMLInputElement | null
  if (input) {
    input.focus()
    input.select()
  }
}

function saveEdit() {
  if (editingIndex.value === -1) return
  const idx = editingIndex.value
  const val = editValue.value.trim()
  isEditing.value = false
  editingIndex.value = -1
  if (val) splitterTags.value[idx] = val
  else {
    splitterTags.value.splice(idx, 1)
    selectedIndices.clear()
  }
  renderKey.value++
  updatePreview()
}

function cancelEdit() {
  isEditing.value = false
  editingIndex.value = -1
  renderKey.value++
}

function onDocumentKeydown(e: KeyboardEvent) {
  const target = e.target as HTMLElement
  if (target.tagName === 'TEXTAREA' || target.tagName === 'INPUT') return
  if (e.key === 'Delete') {
    deleteSelectedTags()
  } else if (e.key === 'F2') {
    if (selectedIndices.size === 1) {
      const idx = selectedIndices.values().next().value
      if (idx !== undefined) startEdit(idx)
    }
  }
}

function saveIndices(): number[] {
  if (selectedIndices.size === 0) {
    return splitterTags.value.map((_, i) => i)
  }
  const indices = Array.from(selectedIndices)
    .filter(i => i < splitterTags.value.length)
    .sort((a, b) => a - b)
  return indices.length > 0 ? indices : splitterTags.value.map((_, i) => i)
}

async function renderAllImages(
  indices: number[],
  onProgress?: (done: number, total: number) => void
): Promise<{ name: string; blob: Blob }[]> {
  const root = exportRoot.value
  if (!root) throw new Error('export root not ready')

  const ts = formatTimestamp()
  const images: { name: string; blob: Blob }[] = []
  const total = indices.length

  for (let i = 0; i < total; i++) {
    const index = indices[i]
    const tag = splitterTags.value[index]
    exportText.value = tag
    await nextTick()
    onProgress?.(i + 1, total)

    const canvas = await toCanvas(root, {
      width: options.width,
      height: options.height,
      pixelRatio: 1,
      cacheBust: false
    })
    const blob = await new Promise<Blob>(resolve =>
      canvas.toBlob(b => resolve(b!), options.format)
    )
    images.push({ name: buildFilename(tag, index, ts), blob })
    await new Promise<void>(resolve => setTimeout(resolve, 0))
  }
  return images
}

async function saveToFolder() {
  if (saving.value) return
  if (splitterTags.value.length === 0) {
    status.value = t('status.addTextFirst')
    statusColor.value = '#ef4444'
    return
  }
  saving.value = true
  try {
    const defaultPath = rememberSaveLocation.value ? lastSaveDir.value || undefined : undefined
    const folder = await window.electronAPI?.chooseFolder(defaultPath)
    if (!folder || folder.canceled) return
    const dir = folder.path!
    status.value = t('status.generating')
    statusColor.value = '#42b983'
    const indices = saveIndices()
    const images = await renderAllImages(indices, (done, total) => {
      status.value = t('status.generatingProgress', { done, total })
    })
    const files = await Promise.all(images.map(async img => ({
      name: img.name,
      data: new Uint8Array(await img.blob.arrayBuffer())
    })))
    const result = await window.electronAPI?.saveFiles(dir, files)
    if (!result) {
      status.value = t('status.cannotSave')
      statusColor.value = '#ef4444'
    } else if (result.canceled) {
      status.value = ''
    } else {
      if (rememberSaveLocation.value) lastSaveDir.value = dir
      status.value = t('status.saved', { count: result.count ?? 0, path: dir })
      statusColor.value = '#42b983'
    }
  } catch (err) {
    console.error(err)
    status.value = t('status.saveFailed')
    statusColor.value = '#ef4444'
  } finally {
    saving.value = false
  }
}

async function saveToZip() {
  if (saving.value) return
  if (splitterTags.value.length === 0) {
    status.value = t('status.addTextFirst')
    statusColor.value = '#ef4444'
    return
  }
  saving.value = true
  status.value = t('status.generating')
  statusColor.value = '#42b983'
  try {
    const indices = saveIndices()
    const images = await renderAllImages(indices, (done, total) => {
      status.value = t('status.generatingProgress', { done, total })
    })
    const zip = new JSZip()
    for (const img of images) zip.file(img.name, img.blob)

    const content = await zip.generateAsync({ type: 'blob' })
    const link = document.createElement('a')
    link.href = URL.createObjectURL(content)
    link.download = 'split_texts.zip'
    link.click()
    URL.revokeObjectURL(link.href)
    status.value = ''
  } catch (err) {
    console.error(err)
    status.value = t('status.generateFailed')
    statusColor.value = '#ef4444'
  } finally {
    saving.value = false
  }
}

function onSaveMenuZip() {
  showSaveMenu.value = false
  saveToZip()
}

function autoFitWidth() {
  if (splitterTags.value.length === 0) return
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const fontSize = getFontSize()
  setFont(ctx, fontSize)
  let maxW = 0
  splitterTags.value.forEach(tag => {
    const mw = measureTextMultiline(ctx, tag, options.letterSpacing)
    if (mw > maxW) maxW = mw
  })
  if (maxW > 0) {
    options.width = Math.ceil(maxW * 1.1)
    updatePreview()
  }
}

interface CssPreset {
  labelKey: string
  css: string
}

const CSS_PRESETS: Record<string, CssPreset> = {
  'font-stroke': {
    labelKey: 'preset.stroke',
    css: '-webkit-text-stroke: 30px #fff; /* 内层描边，请修改字体为透明 */'
  },
  anaglyph: {
    labelKey: 'preset.anaglyph',
    css: 'filter: drop-shadow(3px 0 #ff0000) drop-shadow(-3px 0 #00ffff);'
  },
  '3d': {
    labelKey: 'preset.3d',
    css: 'transform: perspective(300px) rotateX(50deg) rotateY(15deg) skewX(-15deg);'
  },
  blur: {
    labelKey: 'preset.blur',
    css: 'filter: blur(4px);'
  },
  glow: {
    labelKey: 'preset.glow',
    css: 'text-shadow: 0 0 20px #0af;'
  }
}

const presetList = Object.entries(CSS_PRESETS).map(([key, preset]) => ({ key, labelKey: preset.labelKey }))

function applyCssPreset(key: string) {
  const preset = CSS_PRESETS[key]
  if (!preset) return
  const current = customFontStyle.value.trim()
  customFontStyle.value = current ? `${current}\n${preset.css}` : preset.css
  updatePreview()
}

function onWheelStep(e: WheelEvent, fn: (s: number) => void, step: number) {
  e.preventDefault()
  const s = e.ctrlKey ? step * 10 : step
  const delta = e.deltaY < 0 ? s : -s
  fn(delta)
  updatePreview()
}

function updatePreviewScale() {
  const box = previewBox.value
  if (!box) return
  const s = Math.min(
    box.clientWidth / options.width,
    box.clientHeight / options.height,
    1
  )
  previewScale.value = Math.max(0.01, s)
}

watch(() => [options.width, options.height], updatePreviewScale)

onMounted(() => {
  loadFonts()
  startPreviewCycle()
  document.addEventListener('keydown', onDocumentKeydown)
  nextTick(() => {
    if (previewBox.value) {
      boxObserver = new ResizeObserver(() => updatePreviewScale())
      boxObserver.observe(previewBox.value)
      updatePreviewScale()
    }
  })
})

onUnmounted(() => {
  if (previewTimer) clearInterval(previewTimer)
  boxObserver?.disconnect()
  document.removeEventListener('keydown', onDocumentKeydown)
})
</script>

<template>
  <section class="splitter">
    <!-- 输入 -->
    <div class="panel">
      <h3>{{ t('splitter.inputText') }}</h3>
      <textarea
        v-model="text"
        rows="6"
        :placeholder="t('splitter.inputPlaceholder')"
        @keydown="handleTextKeydown"
      ></textarea>
      <div class="btn-row">
        <button class="btn primary" @click="addSplitTag" title="Ctrl+Enter">{{ t('splitter.add') }}</button>
        <button class="btn danger" @click="clearAllTags">{{ t('splitter.clear') }}</button>
      </div>
      <div class="btn-row">
        <button class="btn" @click="splitBy('char')" title="Alt+1">{{ t('splitter.splitChar') }}</button>
        <button class="btn" @click="splitBy('word')" title="Alt+2">{{ t('splitter.splitWord') }}</button>
        <button class="btn" @click="splitBy('line')" title="Alt+3">{{ t('splitter.splitLine') }}</button>
      </div>

        <div
          id="tags-container"
          class="tags-area"
          @click="onContainerClick"
        >
          <span v-if="splitterTags.length === 0" class="placeholder">{{ t('splitter.noText') }}</span>
          <template v-for="item in tagItems" :key="item.index">
            <div
              v-if="editingIndex !== item.index"
              class="tag"
              :class="{ selected: item.selected, dragging: false }"
              draggable="true"
              @dragstart="onDragStart(item.index, $event)"
              @dragend="onDragEnd"
              @dragover="onDragOver"
              @drop="onDrop(item.index, $event)"
              @click="onTagClick(item.index, $event)"
              @contextmenu.prevent="onTagClick(item.index, $event)"
            >
              <span class="tag-text">{{ item.tag }}</span>
              <span class="remove" @click.stop="removeTag(item.index)">&times;</span>
            </div>
            <input
              v-else
              :ref="setEditRef"
              v-model="editValue"
              class="edit-input"
              @blur="saveEdit"
              @keydown.enter.prevent.stop="saveEdit"
              @keydown.esc.prevent.stop="cancelEdit"
            >
          </template>
        </div>
        <p class="hint">
          <template v-if="splitterTags.length > 0">
            {{ t('splitter.hint.tags', { count: splitterTags.length }) }}
          </template>
          <template v-else>{{ t('splitter.hint.empty') }}</template>
        </p>
      </div>

      <!-- 字体与选项 -->
      <div class="panel">
        <div class="font-header">
          <h3>{{ t('splitter.systemFonts') }}</h3>
          <span class="font-count">{{ fonts.length }}</span>
        </div>
        <div class="font-row">
          <input
            v-model="fontFilter"
            class="control font-search"
            :placeholder="t('splitter.searchFonts')"
          >
          <select
            v-model="selectedFontPath"
            class="control font-select"
            @change="onFontSelect"
          >
            <option value="">{{ t('splitter.defaultFont') }}</option>
            <option v-for="f in filteredFonts" :key="f.path" :value="f.path">{{ f.name }}</option>
          </select>
        </div>
        <p class="hint">{{ fontLoading ? t('splitter.loading') : fontStatus }}</p>

        <h3>{{ t('splitter.options') }}</h3>
        <div class="option-group">
          <h4 class="group-title">{{ t('splitter.basic') }}</h4>
          <div class="form-grid">
            <label>
              <span>{{ t('splitter.width') }}</span>
              <div class="inline">
                <input v-model.number="options.width" class="control" type="number" @input="updatePreview" @wheel="onWheelStep($event, d => options.width += d, 8)">
                <button class="btn small" @click="autoFitWidth">{{ t('splitter.autoFit') }}</button>
              </div>
            </label>
            <label>
              <span>{{ t('splitter.height') }}</span>
              <input v-model.number="options.height" class="control" type="number" @input="updatePreview" @wheel="onWheelStep($event, d => options.height += d, 8)">
            </label>
            <label>
              <span>{{ t('splitter.textColor') }}</span>
              <RgbaPicker v-model="options.textColor" @update:model-value="updatePreview" />
            </label>
            <label>
              <span>{{ t('splitter.bgColor') }}</span>
              <RgbaPicker v-model="options.bgColor" @update:model-value="updatePreview" />
            </label>
            <label>
              <span>{{ t('splitter.fontScale') }} <b>{{ options.scale }}</b></span>
              <input v-model.number="options.scale" class="control" type="range" min="0" max="2" step="0.05" @input="updatePreview" @wheel="onWheelStep($event, d => options.scale += d, 0.05)">
            </label>
            <label>
              <span>{{ t('splitter.outputFormat') }}</span>
              <select v-model="options.format" class="control">
                <option value="image/png">PNG</option>
                <option value="image/jpeg">JPG</option>
                <option value="image/webp">WEBP</option>
              </select>
            </label>
          </div>
        </div>
        <div class="option-group">
          <h4 class="group-title">{{ t('splitter.advanced') }}</h4>
          <div class="form-grid">
            <div class="field">
              <span>{{ t('splitter.fontStyle') }}</span>
              <span class="inline">
                <button class="btn font-btn" :class="{ active: bold }" :disabled="isCustomFont" @click="toggleFontStyle('bold')"><b>B</b></button>
                <button class="btn font-btn" :class="{ active: italic }" :disabled="isCustomFont" @click="toggleFontStyle('italic')"><i>I</i></button>
                <button class="btn font-btn" :class="{ active: underline }" @click="toggleFontStyle('underline')"><u>U</u></button>
                <button class="btn font-btn" :class="{ active: strikethrough }" @click="toggleFontStyle('strikethrough')"><s>S</s></button>
                <span class="hint" v-if="isCustomFont">{{ t('splitter.customFontHint') }}</span>
              </span>
            </div>
            <div class="field css-field">
              <span>{{ t('splitter.customCss') }}</span>
              <textarea v-model="customFontStyle" class="control css-input" rows="3" :placeholder="t('splitter.customCssPlaceholder')" @input="updatePreview"></textarea>
              <div class="css-preset-row">
                <span class="css-preset-label">{{ t('splitter.cssPreset') }}</span>
                <button
                  v-for="preset in presetList"
                  :key="preset.key"
                  class="btn small"
                  @click="applyCssPreset(preset.key)"
                >
                  {{ t(preset.labelKey) }}
                </button>
              </div>
            </div>
            <label>
              <span>{{ t('splitter.letterSpacing') }} <b>{{ options.letterSpacing }}</b></span>
              <input v-model.number="options.letterSpacing" class="control" type="range" min="-100" max="100" step="1" @input="updatePreview" @wheel="onWheelStep($event, d => options.letterSpacing += d, 1)">
            </label>
            <label>
              <span>{{ t('splitter.lineHeight') }} <b>{{ options.lineHeight }}</b></span>
              <input v-model.number="options.lineHeight" class="control" type="range" min="0.2" max="2.2" step="0.1" @input="updatePreview" @wheel="onWheelStep($event, d => options.lineHeight += d, 0.05)">
            </label>
            <label>
              <span>{{ t('splitter.xOffset') }} <b>{{ options.x }}</b></span>
              <input v-model.number="options.x" class="control" type="range" min="-500" max="500" @input="updatePreview" @wheel="onWheelStep($event, d => options.x += d, 5)">
            </label>
            <label>
              <span>{{ t('splitter.yOffset') }} <b>{{ options.y }}</b></span>
              <input v-model.number="options.y" class="control" type="range" min="-500" max="500" @input="updatePreview" @wheel="onWheelStep($event, d => options.y += d, 5)">
            </label>
          </div>
        </div>

        <p class="status" :style="{ color: statusColor }">{{ status }}</p>
      </div>

      <!-- 预览 -->
      <div class="panel preview-panel">
        <h3>{{ t('splitter.preview') }} <span class="filename">{{ previewFilename }}</span></h3>
        <div ref="previewBox" class="preview-box">
          <div class="preview-root" :style="[previewRootStyle, { transform: `scale(${previewScale})` }]">
            <div class="preview-text" :style="previewTextStyle">{{ previewText }}</div>
          </div>
        </div>
        <p v-if="warningVisible" class="warning" @click="onWarningClick">{{ warningText }}</p>
        <p class="hint">{{ t('splitter.previewCycle') }}</p>
      </div>

    <!-- 隐藏导出节点 -->
    <div class="export-holder">
      <div ref="exportRoot" class="export-root" :style="previewRootStyle">
        <div class="export-text" :style="previewTextStyle">{{ exportText }}</div>
      </div>
    </div>

    <!-- 右下角悬浮保存 -->
    <div v-if="showSaveMenu" class="fab-backdrop" @click="showSaveMenu = false"></div>
    <div class="fab-group">
      <button class="fab fab-main" :disabled="saving" @click="saveToFolder">{{ t('splitter.saveToFolder') }}</button>
      <button class="fab fab-caret" :title="t('splitter.moreSaveOptions')" @click="showSaveMenu = !showSaveMenu">
        <svg viewBox="0 0 10 10" width="10" height="10" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
          <path d="M1 3l4 4 4-4"></path>
        </svg>
      </button>
      <div v-if="showSaveMenu" class="fab-menu">
        <button class="fab-menu-item" :disabled="saving" @click="onSaveMenuZip">{{ t('splitter.saveAsZip') }}</button>
      </div>
    </div>
  </section>
</template>

<style scoped>
.splitter {
  display: grid;
  grid-template-columns: 300px 1fr 300px;
  gap: 16px;
  align-items: start;
  background: transparent;
  padding: 0;
  border: none;
  box-shadow: none;
}

@media (max-width: 800px) {
  .splitter {
    grid-template-columns: 1fr;
  }
}

.panel h3 {
  font-size: 0.95rem;
  margin-bottom: 10px;
  color: var(--accent);
}

.font-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.font-header h3 {
  margin: 0 0 8px;
}

.font-count {
  font-size: 0.75rem;
  color: var(--muted);
  margin-bottom: 8px;
}

.font-row {
  display: flex;
  gap: 8px;
}

.font-row .control {
  margin-bottom: 0;
}

.font-search {
  flex: 0 0 110px;
}

.font-select {
  flex: 1;
  min-width: 0;
}

.option-group {
  margin-bottom: 14px;
}

.group-title {
  font-size: 0.78rem;
  color: var(--muted);
  font-weight: 500;
  margin-bottom: 8px;
  padding-bottom: 4px;
  border-bottom: 1px solid var(--border);
}

@media (max-width: 1100px) {
  .splitter {
    grid-template-columns: 1fr;
  }
}

.panel {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 8px;
  padding: 16px;
  min-width: 0;
}

.panel h3 {
  font-size: 0.95rem;
  margin-bottom: 10px;
  color: var(--accent);
}

textarea.control,
textarea {
  width: 100%;
  min-height: 110px;
  padding: 8px;
  border: 1px solid var(--border-strong);
  border-radius: 6px;
  font: inherit;
  color: var(--text);
  background: var(--surface);
  resize: vertical;
}

textarea.css-input {
  min-height: 64px;
  font-family: monospace;
  font-size: 0.78rem;
}

.form-grid .css-field {
  grid-column: 1 / -1;
}

.css-preset-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin-top: 2px;
}

.css-preset-label {
  font-size: 0.75rem;
  color: var(--muted);
}

.control {
  width: 100%;
  padding: 6px 8px;
  border: 1px solid var(--border-strong);
  border-radius: 6px;
  font: inherit;
  color: var(--text);
  background: var(--surface);
  margin-bottom: 8px;
}

textarea::placeholder,
.control::placeholder {
  color: var(--muted);
}

input[type='range'] {
  accent-color: var(--accent);
}

.btn-row {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin: 10px 0;
}

.btn {
  padding: 6px 12px;
  font-size: 0.85rem;
  cursor: pointer;
  border: 1px solid var(--accent);
  background: transparent;
  color: var(--accent);
  border-radius: 6px;
}

.btn:hover:not(:disabled) {
  background: var(--accent);
  color: var(--accent-contrast);
}

.btn:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.btn.primary {
  background: var(--accent);
  color: var(--accent-contrast);
}

.btn.primary:hover {
  filter: brightness(1.1);
}

.btn.danger {
  border-color: #ef4444;
  color: #ef4444;
}

.btn.danger:hover {
  background: #ef4444;
  color: #fff;
}

.btn.small {
  padding: 4px 8px;
  font-size: 0.75rem;
}

.font-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  padding: 0;
  font-size: 0.85rem;
  line-height: 1;
  flex: none;
}

.font-btn:hover:not(:disabled) {
  background: var(--accent);
  color: var(--accent-contrast);
}

.font-btn.active {
  background: var(--accent);
  color: var(--accent-contrast);
}

.tags-area {
  min-height: 160px;
  max-height: 260px;
  overflow-y: auto;
  border: 1px dashed #ddd;
  border-radius: 6px;
  padding: 8px;
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  align-content: flex-start;
}

.tag {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 4px 8px;
  background: var(--accent-soft);
  border: 1px solid var(--accent);
  color: var(--accent);
  border-radius: 6px;
  cursor: pointer;
  font-size: 0.85rem;
  user-select: none;
}

.tag.selected {
  background: var(--accent);
  color: var(--accent-contrast);
}

.tag.dragging {
  opacity: 0.5;
}

.tag .remove {
  font-size: 0.9rem;
  opacity: 0.6;
  padding: 0 2px;
}

.tag .remove:hover {
  opacity: 1;
}

.edit-input {
  width: 120px;
  padding: 4px 8px;
  border: 2px solid var(--accent);
  border-radius: 6px;
  font-size: 0.85rem;
  color: var(--text);
  background: var(--surface);
}

.placeholder {
  color: var(--muted);
  font-size: 0.85rem;
}

.hint {
  color: var(--muted);
  font-size: 0.75rem;
  margin-top: 6px;
  line-height: 1.6;
}

.form-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px 12px;
}

.form-grid label,
.form-grid .field {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 0.8rem;
  color: var(--text-secondary);
}

.form-grid label > span:first-child b {
  color: var(--accent);
  font-weight: 600;
}

.inline {
  display: flex;
  align-items: center;
  gap: 6px;
}

.inline input[type='number'],
.inline input[type='range'] {
  flex: 1;
}

.status {
  font-size: 0.85rem;
  text-align: center;
  margin-top: 8px;
  min-height: 1.2em;
}

.preview-panel {
  position: sticky;
  top: 0;
}

.preview-box {
  background-color: var(--surface-2);
  background-image: conic-gradient(var(--checker) 25%, transparent 0 50%, var(--checker) 0 75%, transparent 0);
  background-size: 14px 14px;
  border: 1px solid var(--border);
  border-radius: 8px;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  max-height: 800px;
  width: 100%;
  min-width: 0;
}

.preview-root {
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  flex: none;
  transform-origin: center center;
}

.preview-text {
  white-space: pre-line;
  text-align: center;
}

.export-holder {
  position: fixed;
  left: -99999px;
  top: 0;
  width: 0;
  height: 0;
  overflow: hidden;
}

.export-root {
  position: absolute;
  left: 0;
  top: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
}

.export-text {
  white-space: pre-line;
  text-align: center;
}

.filename {
  font-size: 0.75rem;
  color: var(--muted);
  font-weight: 400;
  margin-left: 6px;
}

.warning {
  color: #ef4444;
  font-size: 0.85rem;
  margin-top: 8px;
  cursor: pointer;
  text-align: center;
}

.fab-backdrop {
  position: fixed;
  inset: 0;
  z-index: 110;
}

.fab-group {
  position: fixed;
  right: 24px;
  bottom: 24px;
  z-index: 120;
  display: flex;
  box-shadow: 0 6px 20px rgba(0, 0, 0, 0.25);
  border-radius: 10px;
}

.fab {
  height: 44px;
  padding: 0 18px;
  border: none;
  background: var(--accent);
  color: var(--accent-contrast);
  font-size: 0.9rem;
  cursor: pointer;
}

.fab:hover {
  filter: brightness(1.1);
}

.fab:disabled,
.fab-menu-item:disabled {
  opacity: 0.55;
  cursor: not-allowed;
  filter: none;
}

.fab-main {
  border-radius: 10px 0 0 10px;
}

.fab-caret {
  display: flex;
  align-items: center;
  padding: 0 10px;
  border-left: 1px solid rgba(255, 255, 255, 0.25);
  border-radius: 0 10px 10px 0;
}

.fab-menu {
  position: absolute;
  right: 0;
  bottom: calc(100% + 8px);
  min-width: 170px;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 8px;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.2);
  padding: 4px;
}

.fab-menu-item {
  display: block;
  width: 100%;
  padding: 8px 12px;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: var(--text);
  text-align: left;
  font-size: 0.85rem;
  cursor: pointer;
}

.fab-menu-item:hover {
  background: var(--accent-soft);
  color: var(--accent);
}
</style>
