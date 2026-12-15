import { readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { test, expect, workspaceJson } from './helpers'

const MODIFIER = process.platform === 'darwin' ? 'Meta' : 'Control'

test('标签选择、拖拽排序与 Undo/Redo 保持一致', async ({ session }) => {
  await session.prepare({
    workspace: workspaceJson(['Alpha', 'Beta', 'Gamma'])
  })
  const { page } = session
  const tags = page.locator('.tag')
  await expect(tags).toHaveCount(3)
  await expect(page.locator('.preview-text')).toHaveText('Alpha')

  // 单击选择并切换预览
  await tags.filter({ hasText: 'Beta' }).click()
  await expect(tags.filter({ hasText: 'Beta' })).toHaveClass(/selected/)
  await expect(page.locator('.preview-text')).toHaveText('Beta')

  // Ctrl 多选
  await tags.filter({ hasText: 'Gamma' }).click({ modifiers: [MODIFIER] })
  await expect(page.locator('.tag.selected')).toHaveCount(2)
  await expect(page.locator('.selection-count')).toHaveText('2 selected')

  // 拖拽调整顺序：Alpha 移到 Gamma 之后
  await tags.filter({ hasText: 'Alpha' }).dragTo(tags.filter({ hasText: 'Gamma' }))
  await expect(tags.locator('.tag-text')).toHaveText(['Beta', 'Gamma', 'Alpha'])

  // 撤销 / 重做排序
  await page.getByRole('button', { name: 'Undo' }).first().click()
  await expect(tags.locator('.tag-text')).toHaveText(['Alpha', 'Beta', 'Gamma'])
  await page.getByRole('button', { name: 'Redo' }).first().click()
  await expect(tags.locator('.tag-text')).toHaveText(['Beta', 'Gamma', 'Alpha'])

  // 删除选中项并撤销恢复
  await tags.filter({ hasText: 'Gamma' }).click()
  await page.getByRole('button', { name: 'Delete', exact: true }).click()
  await expect(tags.locator('.tag-text')).toHaveText(['Beta', 'Alpha'])
  await page.getByRole('button', { name: 'Undo' }).first().click()
  await expect(tags.locator('.tag-text')).toHaveText(['Beta', 'Gamma', 'Alpha'])

  // 新的操作分支清空 redo
  await page.keyboard.press(`${MODIFIER}+z`)
  await expect(tags.locator('.tag-text')).toHaveText(['Alpha', 'Beta', 'Gamma'])
  await expect(page.getByRole('button', { name: 'Redo' }).first()).toBeEnabled()
})

test('项目引用缺失字体时明确提示并允许替换', async ({ session }) => {
  const workspace = JSON.parse(workspaceJson(['Missing Font Project']))
  workspace.font = {
    id: 'C:\\MissingFonts\\no-such-font.ttf#0',
    familyName: 'No Such Font',
    styleName: 'Regular',
    fullName: 'No Such Font',
    fileName: 'no-such-font.ttf',
    faceIndex: 0
  }
  await session.prepare({ workspace: JSON.stringify(workspace) })
  const { page } = session

  await page.getByRole('tab', { name: 'Font' }).first().click()
  const missing = page.locator('.font-picker .font-missing')
  await expect(missing).toBeVisible()
  await expect(missing).toContainText('No Such Font')
  await expect(page.locator('.font-trigger')).toContainText('missing')

  await page.getByRole('button', { name: 'Choose replacement font' }).click()
  await page.locator('.font-option', { hasText: 'FontGen Fixture Solo' }).click()
  await expect(missing).toHaveCount(0)
  await expect(page.locator('.font-picker .hint')).toContainText('Loaded: FontGen Fixture Solo (Regular)')
  await page.waitForFunction(() => {
    const raw = localStorage.getItem('splitter.workspace.v4')
    if (!raw) return false
    try {
      return JSON.parse(raw).font?.familyName === 'FontGen Fixture Solo'
    } catch {
      return false
    }
  })
})

test('字体扫描成功但为空时项目引用字体仍提示缺失', async ({ session }) => {
  const workspace = JSON.parse(workspaceJson(['Empty Font Scan Project']))
  workspace.font = {
    id: 'C:\\MissingFonts\\empty-scan.ttf#0',
    familyName: 'Empty Scan Font',
    styleName: 'Regular',
    fullName: 'Empty Scan Font',
    fileName: 'empty-scan.ttf',
    faceIndex: 0
  }
  const { page } = session
  await rm(join(session.fontsDir, 'fixture.ttc'), { force: true })
  await rm(join(session.fontsDir, 'single.ttf'), { force: true })
  await page.evaluate(({ workspace, settings }) => {
    localStorage.clear()
    for (const [key, value] of Object.entries(settings)) localStorage.setItem(key, value)
    localStorage.setItem('splitter.workspace.v4', workspace)
  }, {
    workspace: JSON.stringify(workspace),
    settings: { appLocale: 'en', previewAutoplay: '0' }
  })
  await page.reload()
  await page.waitForLoadState('domcontentloaded')
  await page.locator('.app-header').waitFor({ state: 'visible' })

  await page.getByRole('tab', { name: 'Font' }).first().click()
  const missing = page.locator('.font-picker .font-missing')
  await expect(missing).toBeVisible()
  await expect(missing).toContainText('Empty Scan Font')
  await expect(page.locator('.font-trigger')).toContainText('missing')
})

test('工作区自动保存、重启恢复以及损坏数据提示与原始数据导出', async ({ session }) => {
  await session.prepare({
    workspace: workspaceJson(['Saved One', 'Saved Two'])
  })
  let { page } = session
  await expect(page.locator('.tag .tag-text')).toHaveText(['Saved One', 'Saved Two'])

  // 通过 UI 新增标签，等待防抖后的自动保存落盘
  await page.getByPlaceholder('Enter text, e.g. Hello World').fill('Added after load')
  await page.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(page.locator('.tag .tag-text')).toHaveText(['Saved One', 'Saved Two', 'Added after load'])
  await page.waitForFunction(() => {
    const raw = localStorage.getItem('splitter.workspace.v4')
    if (!raw) return false
    try {
      return JSON.parse(raw).tags?.includes('Added after load')
    } catch {
      return false
    }
  })

  // 关闭并重新启动应用：同一 userData 下工作区应恢复
  await session.relaunch()
  page = session.page
  await expect(page.locator('.tag .tag-text')).toHaveText(['Saved One', 'Saved Two', 'Added after load'])
  await expect(page.locator('.preview-text')).toHaveText('Saved One')

  // 损坏 localStorage 数据后重新加载：应用可用、给出错误提示、可导出原始数据
  await page.evaluate(() => {
    localStorage.setItem('splitter.workspace.v4', '{bad json')
  })
  await page.reload()
  await page.waitForLoadState('domcontentloaded')
  await session.waitReady()
  await expect(page.locator('.toast.error')).toContainText('Could not read the saved workspace')
  await expect(page.locator('.tag')).toHaveCount(0)

  const rawPath = join(session.root, 'raw-workspace.txt')
  await session.stubDialogs({ savePaths: [rawPath] })
  await page.getByRole('button', { name: 'Export raw data' }).click()
  await expect.poll(async () => {
    try {
      return await readFile(rawPath, 'utf8')
    } catch {
      return ''
    }
  }).toBe('{bad json')

  // 损坏后仍可继续编辑
  await page.getByPlaceholder('Enter text, e.g. Hello World').fill('Recovered')
  await page.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(page.locator('.tag .tag-text')).toHaveText(['Recovered'])
})
