import { expect, test, type Page } from '@playwright/test'
import { checkLayout } from './layout'
import { seed } from './seed'

const DOCKS = ['top', 'bottom', 'left', 'right'] as const
type Dock = (typeof DOCKS)[number]

const workspace = (page: Page) => page.locator('.workspace')
const grip = (page: Page) => page.getByRole('button', { name: 'Перемістити панель' })
const settled = (page: Page) => page.waitForFunction(() => document.getAnimations().length === 0)
const box = async (page: Page, selector: string) => (await page.locator(selector).boundingBox())!

async function open(page: Page, width: number, height: number) {
  await seed(page)
  await page.setViewportSize({ width, height })
  await page.goto('#/chart/ca')
  await expect(page.locator('.zoom-canvas')).toBeVisible()
}

/** The panel is on its side of the chart, they do not overlap, and everything fits on the screen. */
async function checkDock(page: Page, dock: Dock) {
  await expect(workspace(page)).toHaveAttribute('data-dock', dock)
  await settled(page)
  const panel = await box(page, '.panel')
  const chart = await box(page, '.tracker-canvas')
  const gap = {
    top: chart.y - panel.y - panel.height,
    bottom: panel.y - chart.y - chart.height,
    left: chart.x - panel.x - panel.width,
    right: panel.x - chart.x - chart.width,
  }[dock]
  expect(gap, `gap with the panel at the ${dock}`).toBeGreaterThanOrEqual(4)
  const { width, height } = page.viewportSize()!
  const parts = await page.locator('.panel button, .counter, .tracker-line').evaluateAll((all) => all.map((e) => {
    const { left, top, right, bottom } = e.getBoundingClientRect()
    return { name: e.className || e.textContent, left, top, right, bottom }
  }))
  for (const a of parts) {
    expect(a.left, a.name!).toBeGreaterThanOrEqual(0)
    expect(a.top, a.name!).toBeGreaterThanOrEqual(0)
    expect(a.right, a.name!).toBeLessThanOrEqual(width)
    expect(a.bottom, a.name!).toBeLessThanOrEqual(height)
    for (const b of parts)
      if (a !== b)
        expect(Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1, `${a.name} over ${b.name}`).toBe(false)
  }
  return chart
}

/** Where to drag from `start` so that the centre of the panel ends up near an edge. */
async function destination(page: Page, start: { x: number; y: number }, dock: Dock) {
  const area = await box(page, '.workspace')
  const panel = await box(page, '.panel')
  const [x, y] = { top: [0.5, 0.15], bottom: [0.5, 0.85], left: [0.1, 0.5], right: [0.9, 0.5] }[dock] as [number, number]
  return {
    x: start.x + area.x + area.width * x - panel.x - panel.width / 2,
    y: start.y + area.y + area.height * y - panel.y - panel.height / 2,
  }
}

test('every dock has a usable layout', async ({ page }, info) => {
  await open(page, 390, 844)
  for (const [width, height] of [[390, 844], [360, 640], [320, 568], [768, 1024], [844, 390], [1280, 828]] as const) {
    await page.setViewportSize({ width, height })
    for (const dock of DOCKS) {
      await grip(page).click()
      await checkLayout(page)
      const menu = await box(page, '.dock-menu')
      expect(menu.x).toBeGreaterThanOrEqual(0)
      expect(menu.y).toBeGreaterThanOrEqual(0)
      expect(menu.x + menu.width).toBeLessThanOrEqual(width)
      expect(menu.y + menu.height).toBeLessThanOrEqual(height)
      await page.getByRole('menuitemradio').nth(DOCKS.indexOf(dock)).click()
      const chart = await checkDock(page, dock)
      await checkLayout(page)
      if (width >= 360) {
        expect(chart.width, `${dock} at ${width} x ${height}`).toBeGreaterThan(200)
        expect(chart.height, `${dock} at ${width} x ${height}`).toBeGreaterThan(170)
      }
      await page.getByRole('button', { name: 'Поточна петля' }).click()
      await page.screenshot({ path: info.outputPath(`dock-${width}-${dock}.png`) })
    }
  }
})

test('drags with the mouse, snaps and remembers', async ({ page }, info) => {
  await open(page, 390, 844)
  await checkDock(page, 'bottom')
  // The cell in the middle of the chart, found by tapping it.
  const tapMiddle = async () => {
    const chart = await box(page, '.zoom-canvas')
    await page.locator('.zoom-canvas').tap({ position: { x: chart.width / 2, y: chart.height / 2 } })
  }
  await tapMiddle()
  // Tapping a cell marks it as done.
  const status = page.locator('.status')
  await expect(status).toContainText('петлі: 12 / 72')
  const before = await status.textContent()

  for (const [dock, handle] of [['top', '.dock-grip'], ['right', '.counter.lime'], ['left', '.counter.cream'], ['bottom', '.dock-grip']] as const) {
    const from = await box(page, handle)
    const start = { x: from.x + from.width / 2, y: from.y + from.height / 2 }
    const end = await destination(page, start, dock)
    await page.mouse.move(start.x, start.y)
    await page.mouse.down()
    await page.mouse.move((start.x + end.x) / 2, (start.y + end.y) / 2, { steps: 4 })
    await page.mouse.move(end.x, end.y, { steps: 4 })
    await expect(page.locator('.drop-edge')).toHaveCount(4)
    await expect(page.locator('.drop-edge.active')).toHaveClass(`drop-edge ${dock} active`)
    if (dock === 'right') await page.screenshot({ path: info.outputPath('dragging.png') })
    await page.mouse.up()
    await expect(page.locator('.drop-edge')).toHaveCount(0)
    await checkDock(page, dock)
    // Letting go of the grip is not a tap on it.
    await expect(page.getByRole('menu')).toHaveCount(0)
    // The same cell is still in the middle.
    await page.getByRole('button', { name: '+1 петля' }).click()
    await expect(status).not.toHaveText(before!)
    await tapMiddle()
    await expect(status).toHaveText(before!)
  }

  await grip(page).press('ArrowRight')
  await checkDock(page, 'right')
  await page.reload()
  await checkDock(page, 'right')
  const stored = await page.evaluate(() => localStorage.getItem('tracker-dock'))
  expect(stored).toBe('right')
})

test('drags with a finger, but never by a button', async ({ page }) => {
  await open(page, 390, 844)
  const client = await page.context().newCDPSession(page)
  const swipe = async (selector: string, dock: Dock, finish: 'touchEnd' | 'touchCancel' = 'touchEnd') => {
    const from = await box(page, selector)
    const start = { x: from.x + from.width / 2, y: from.y + from.height / 2 }
    const end = await destination(page, start, dock)
    await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [start] })
    for (const part of [0.25, 0.5, 0.75, 1])
      await client.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [{ x: start.x + (end.x - start.x) * part, y: start.y + (end.y - start.y) * part }],
      })
    await client.send('Input.dispatchTouchEvent', { type: finish, touchPoints: [] })
  }
  await swipe('.controls .add', 'top')
  await checkDock(page, 'bottom')
  await swipe('.counter.lime', 'top', 'touchCancel')
  await checkDock(page, 'bottom')
  await swipe('.counter.lime', 'top')
  await checkDock(page, 'top')
  await swipe('.dock-grip', 'left')
  await checkDock(page, 'left')

  await expect(page.locator('.counter.cream')).toContainText('12')
  await page.getByRole('button', { name: '+1 петля' }).tap()
  await expect(page.locator('.counter.cream')).toContainText('13')

  // A quick pan of the chart does not swallow the next tap either.
  await swipe('.zoom-canvas', 'top')
  await page.getByRole('button', { name: '+1 петля' }).tap()
  await expect(page.locator('.counter.cream')).toContainText('14')

  const touchAction = (selector: string) => page.locator(selector).evaluate((e) => getComputedStyle(e).touchAction)
  expect(await touchAction('.counters')).toBe('none')
  expect(await touchAction('.panel')).toBe('auto')
  expect(await touchAction('.controls .add')).toBe('manipulation')
})

test('works with the keyboard, less motion, and blocked storage', async ({ page }) => {
  await page.addInitScript(() => {
    const block = (key: string) => {
      if (key === 'tracker-dock') throw new DOMException('Blocked', 'SecurityError')
    }
    const { getItem, setItem } = Storage.prototype
    Storage.prototype.getItem = function (key) { block(key); return getItem.call(this, key) }
    Storage.prototype.setItem = function (key, value) { block(key); setItem.call(this, key, value) }
  })
  await open(page, 1280, 828)
  await checkDock(page, 'left')
  await page.emulateMedia({ reducedMotion: 'reduce' })

  await grip(page).focus()
  for (const [key, dock] of [['ArrowUp', 'top'], ['ArrowRight', 'right'], ['ArrowDown', 'bottom'], ['ArrowLeft', 'left']] as const) {
    await page.keyboard.press(key)
    await expect(workspace(page)).toHaveAttribute('data-dock', dock)
    expect(await page.locator('.panel').evaluate((e) => e.getAnimations().length)).toBe(0)
    await expect(grip(page)).toBeFocused()
  }

  await page.keyboard.press('Enter')
  await expect(page.getByRole('menuitemradio', { name: 'Панель: ліворуч' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('menu')).toHaveCount(0)
  await expect(grip(page)).toBeFocused()
  await page.keyboard.press('Enter')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await checkDock(page, 'right')
  await expect(grip(page)).toBeFocused()
})
