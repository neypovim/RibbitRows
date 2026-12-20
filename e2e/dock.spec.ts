import { expect, test, type Page } from '@playwright/test'
import { checkLayout, currentRow, resize } from './layout'
import { seed } from './seed'

const SIDES = { top: 'Зверху', left: 'Ліворуч', right: 'Праворуч', bottom: 'Знизу' }
type Dock = keyof typeof SIDES
const DOCKS = Object.keys(SIDES) as Dock[]

const move = (page: Page) => page.getByRole('button', { name: 'Перемістити панель' })
const sides = (page: Page) => page.getByRole('group', { name: 'Куди поставити панель?' })
const side = (page: Page, dock: Dock) => sides(page).getByRole('button', { name: SIDES[dock] })
const status = (page: Page) => page.locator('.status')
const smaller = (page: Page) => page.locator('.size')
const tools = (page: Page) => page.getByRole('button', { name: 'Інструменти' })
const menu = (page: Page) => page.getByRole('group', { name: 'Інструменти' })
const SIZES = ['full', 'compact', 'mini'] as const
const box = async (page: Page, selector: string) => (await page.locator(selector).boundingBox())!

async function open(page: Page, width: number, height: number) {
  await seed(page)
  await resize(page, width, height)
  await page.goto('#/chart/ca')
  await expect(page.locator('.zoom-canvas')).toBeVisible()
}

/** The panel is on its side of the chart, they do not overlap, and everything fits. */
async function checkDock(page: Page, dock: Dock) {
  await expect(page.locator('.workspace')).toHaveAttribute('data-dock', dock)
  await expect(sides(page)).toHaveCount(0)
  await page.waitForFunction(() => document.getAnimations().length === 0)
  const panel = await box(page, '.panel')
  const chart = await box(page, '.tracker-canvas')
  const gap = {
    top: chart.y - panel.y - panel.height,
    bottom: panel.y - chart.y - chart.height,
    left: chart.x - panel.x - panel.width,
    right: panel.x - chart.x - chart.width,
  }[dock]
  const { width, height } = page.viewportSize()!
  const at = `${dock} at ${width} x ${height}`
  expect(gap, at).toBeGreaterThanOrEqual(4)
  const problems = await page.locator('.panel button, .counter, .tracker-line').evaluateAll((all) => {
    const name = (e: Element) => e.getAttribute('aria-label') ?? e.textContent
    const found: string[] = []
    for (const a of all) {
      const p = a.getBoundingClientRect()
      if (p.left < 0 || p.top < 0 || p.right > innerWidth || p.bottom > innerHeight) found.push(`${name(a)} is off the screen`)
      if (a.scrollWidth > a.clientWidth + 1) found.push(`${name(a)} does not fit its box`)
      for (const b of all) {
        const q = b.getBoundingClientRect()
        if (a !== b && Math.min(p.right, q.right) - Math.max(p.left, q.left) > 1 && Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top) > 1)
          found.push(`${name(a)} overlaps ${name(b)}`)
      }
    }
    return found
  })
  expect(problems, at).toEqual([])
  return chart
}

/** The chart has most of the screen, and the button that is used the most is easy to tap and away from finishing the row. */
async function checkCompact(page: Page, dock: Dock, chart: { width: number; height: number }) {
  await expect(page.locator('.workspace')).toHaveClass(/compact/)
  await expect(page.locator('.tracker-line')).toBeHidden()
  const { width, height } = page.viewportSize()!
  const at = `${dock} at ${width} x ${height}, compact`
  const [add, finish, controls] = [await box(page, '.controls .add'), await box(page, '.controls .finish'), await box(page, '.controls')]
  expect(add.height, at).toBeGreaterThanOrEqual(56)
  expect(add.width / controls.width, at).toBeGreaterThan(0.38)
  if (dock === 'top' || dock === 'bottom') {
    expect(chart.height / height, at).toBeGreaterThan(isTurned(width, height) ? 0.5 : 0.58)
    expect(add.x - finish.x - finish.width, at).toBeGreaterThan(90)
  } else {
    expect(chart.width / width, at).toBeGreaterThan(0.54)
    const apart = Math.max(add.y - finish.y - finish.height, finish.y - add.y - add.height)
    expect(apart, at).toBeGreaterThanOrEqual(width < 600 && width < height ? 90 : 13.5)
  }
}

/** One button in every row of a panel at the side, or all of them in one row. The button that is used the most stays large and away from finishing the row. */
async function checkMini(page: Page, dock: Dock, chart: { width: number; height: number }) {
  await expect(page.locator('.workspace')).toHaveClass(/mini/)
  const { width, height } = page.viewportSize()!
  const at = `${dock} at ${width} x ${height}, mini`
  await expect(page.locator('.counter'), at).toHaveCount(2)
  const all = (await Promise.all((await page.locator('.panel button').all()).map((b) => b.boundingBox()))).map((b) => b!)
  expect(all, at).toHaveLength(5)
  const [add, finish] = [await box(page, '.controls .add'), await box(page, '.controls .finish')]
  expect(add.height, at).toBeGreaterThanOrEqual(56)
  if (dock === 'top' || dock === 'bottom') {
    expect(new Set(all.map((b) => Math.round(b.y))).size, at).toBe(1)
    expect(add.width, at).toBeGreaterThanOrEqual(86)
    expect(add.x - finish.x - finish.width, at).toBeGreaterThanOrEqual(90)
    expect(chart.height / height, at).toBeGreaterThan(isTurned(width, height) ? 0.5 : 0.65)
  } else {
    const rows = all.sort((a, b) => a.y - b.y)
    for (let i = 1; i < rows.length; i++) expect(rows[i]!.y - rows[i - 1]!.y - rows[i - 1]!.height, at).toBeGreaterThanOrEqual(5.5)
    expect(add.y - finish.y - finish.height, at).toBeGreaterThanOrEqual(90)
    expect(chart.width, at).toBeGreaterThanOrEqual(width - 32 - 48 - 8 - 1)
  }
}

/** What a page gets on phones of 360 x 800 and 412 x 915, with the bars of Android and the address bar of Chrome, also on their side. */
const REAL = [[360, 672], [412, 787], [752, 280], [592, 280]] as const
const SCREENS = [[390, 844], [375, 720], [360, 640], [320, 568], [620, 900], [768, 1024], [568, 320], [844, 390], [1280, 828], ...REAL] as const
const isTurned = (width: number, height: number) => width > height && height <= 560

for (const size of SIZES)
for (const [width, height] of SCREENS)
  test(`moves to every side at ${width} x ${height}${size === 'full' ? '' : `, ${size}`}`, async ({ page }, info) => {
    await open(page, width, height)
    await page.evaluate((size) => {
      for (const key of ['tracker-size', 'tracker-size-landscape']) localStorage.setItem(key, size)
    }, size)
    // Numbers of the garment take extra space in the counters.
    await page.evaluate(
      () =>
        new Promise<void>((resolve, reject) => {
          const open = indexedDB.open('ribbit-rows')
          open.onerror = () => reject(open.error)
          open.onsuccess = () => {
            const tx = open.result.transaction('charts', 'readwrite')
            const get = tx.objectStore('charts').get('ca')
            get.onsuccess = () => tx.objectStore('charts').put({ ...get.result, rowOffset: 62, stitchOffset: 11 })
            tx.oncomplete = () => {
              open.result.close()
              resolve()
            }
          }
        }),
    )
    await page.reload()
    await expect(page.locator('.counter.lime')).toContainText('з 106')
    const before = await status(page).textContent()

    for (const dock of DOCKS) {
      const current = (await page.locator('.workspace').getAttribute('data-dock')) as Dock
      if (size === 'mini') {
        await tools(page).tap()
        await expect(menu(page).getByRole('button')).toHaveCount(7)
        await checkLayout(page)
        const m = (await menu(page).boundingBox())!
        expect(Math.min(m.x, m.y, width - m.x - m.width, height - m.y - m.height), `menu at the ${current}`).toBeGreaterThanOrEqual(0)
        await page.screenshot({ path: info.outputPath(`menu-${width}x${height}-${current}.png`) })
      }
      await move(page).tap()
      await expect(sides(page).getByRole('button')).toHaveCount(4)
      await expect(sides(page).locator('[aria-current]')).toHaveText(`${SIDES[current]}Зараз тут`)
      await checkLayout(page)
      // The Move button stays in reach, and does not hide a label.
      const button = (await move(page).boundingBox())!
      for (const label of await sides(page).locator('span').all()) {
        const b = (await label.boundingBox())!
        const apart = b.x >= button.x + button.width || b.x + b.width <= button.x || b.y >= button.y + button.height || b.y + b.height <= button.y
        expect(apart, `${await label.textContent()} hidden with the panel at the ${current}`).toBe(true)
      }
      if (dock === 'top') await page.screenshot({ path: info.outputPath(`placing-${width}x${height}.png`) })

      await side(page, dock).tap()
      const chart = await checkDock(page, dock)
      await checkLayout(page)
      if (size === 'compact') await checkCompact(page, dock, chart)
      if (size === 'mini') {
        await expect(menu(page)).toHaveCount(0)
        await checkMini(page, dock, chart)
      }
      expect(chart.width, dock).toBeGreaterThan(width < 360 ? 160 : 200)
      expect(chart.height, dock).toBeGreaterThan(height < 300 ? 95 : Math.min(width, height) < 360 ? 110 : 165)
      await page.screenshot({ path: info.outputPath(`dock-${width}x${height}-${dock}.png`) })
    }
    expect(await status(page).textContent()).toBe(before)
  })

test('remembers the side on this device, and keeps the middle of the chart', async ({ page }) => {
  await open(page, 390, 844)
  await checkDock(page, 'bottom')
  const tapMiddle = async () => {
    const chart = await box(page, '.zoom-canvas')
    await page.locator('.zoom-canvas').tap({ position: { x: chart.width / 2, y: chart.height / 2 } })
  }
  // Tapping a cell marks it as done.
  await tapMiddle()
  await expect(status(page)).toContainText('петлі: 12 / 72')
  const before = await status(page).textContent()
  for (const dock of ['top', 'left', 'bottom', 'right'] as const) {
    await move(page).tap()
    await side(page, dock).tap()
    await checkDock(page, dock)
    await page.getByRole('button', { name: '+1 петля' }).tap()
    await expect(status(page)).not.toHaveText(before!)
    await tapMiddle()
    await expect(status(page)).toHaveText(before!)
  }
  await page.reload()
  await checkDock(page, 'right')
  expect(await page.evaluate(() => localStorage.getItem('tracker-dock'))).toBe('right')
})

test('makes the panel smaller, remembers that, and keeps the current row in view', async ({ page }) => {
  await open(page, 360, 672)
  // Off until it is chosen.
  await expect(page.locator('.workspace')).toHaveClass('workspace')
  const before = await checkDock(page, 'bottom')
  // The current row goes near the lower end, where it is hidden once the chart is lower.
  const pan = async (distance: number) => {
    const chart = await box(page, '.zoom-canvas')
    const [x, y] = [chart.x + chart.width / 2, chart.y + chart.height / 2]
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x, y + distance, { steps: 5 })
    await page.mouse.up()
  }
  const text = await status(page).textContent()
  await smaller(page).tap()
  const after = await checkDock(page, 'bottom')
  expect(after.height).toBeGreaterThan(before.height + 180)
  await checkCompact(page, 'bottom', after)
  await pan(after.height / 2 - 60)
  expect((await currentRow(page)).bottom).toBeGreaterThan(before.height)
  // The normal size is in the menu of the smallest panel.
  await smaller(page).tap()
  await checkMini(page, 'bottom', await checkDock(page, 'bottom'))
  await expect(tools(page)).toBeFocused()
  await tools(page).tap()
  await menu(page).getByRole('button', { name: 'Звичайна панель' }).tap()
  await checkDock(page, 'bottom')
  await expect.poll(async () => (await currentRow(page)).bottom).toBeLessThan(before.height * 0.9)
  expect((await currentRow(page)).bottom).toBeGreaterThan(28)

  await smaller(page).tap()
  await page.reload()
  await checkCompact(page, 'bottom', await checkDock(page, 'bottom'))
  expect(await status(page).textContent()).toBe(text)
  // The buttons keep their whole names.
  await page.getByRole('button', { name: '+1 петля' }).tap()
  await expect(page.locator('.counter.cream')).toContainText('13')
  await page.getByRole('button', { name: '−1 петля' }).tap()
  await expect(status(page)).toHaveText(text!)
})

test('remembers another size for a phone that is turned', async ({ page }) => {
  await open(page, 752, 280)
  const before = await checkDock(page, 'left')
  await smaller(page).tap()
  const after = await checkDock(page, 'left')
  await checkCompact(page, 'left', after)
  expect(after.width).toBeGreaterThan(before.width + 90)
  await resize(page, 360, 672)
  await expect(page.locator('.workspace')).toHaveClass('workspace')
  await checkDock(page, 'bottom')
  // The current row is in view after turning the phone, too.
  await expect.poll(async () => (await currentRow(page)).top).toBeGreaterThan(28)
  await page.reload()
  await expect(page.locator('.workspace')).toHaveClass('workspace')
  await resize(page, 752, 280)
  await expect(page.locator('.workspace')).toHaveClass(/compact/)
  await checkDock(page, 'left')
})

test('keeps the rare tools of the smallest panel in a menu', async ({ page }) => {
  await open(page, 752, 280)
  const full = await checkDock(page, 'left')
  await smaller(page).tap()
  const compact = await checkDock(page, 'left')
  await smaller(page).tap()
  const mini = await checkDock(page, 'left')
  await checkMini(page, 'left', mini)
  expect(compact.width).toBeGreaterThan(full.width + 90)
  expect(mini.width).toBeGreaterThan(compact.width + 120)
  expect(mini.height).toBeGreaterThanOrEqual(compact.height - 1)
  const before = await status(page).textContent()

  // Zooming keeps the menu open, and a tap beside it only closes it.
  const drawing = () => page.locator('.zoom-canvas').evaluate((e: HTMLCanvasElement) => e.toDataURL())
  const picture = await drawing()
  await tools(page).tap()
  await expect(tools(page)).toHaveAttribute('aria-expanded', 'true')
  await menu(page).getByRole('button', { name: 'Збільшити' }).tap()
  await expect.poll(drawing).not.toBe(picture)
  await expect(menu(page)).toBeVisible()
  await page.touchscreen.tap(700, 240)
  await expect(menu(page)).toHaveCount(0)
  expect(await status(page).textContent()).toBe(before)
  await tools(page).tap()
  await page.keyboard.press('Escape')
  await expect(menu(page)).toHaveCount(0)
  await expect(tools(page)).toBeFocused()

  // The icons keep their names.
  await page.getByRole('button', { name: 'Закрити ряд' }).tap()
  await expect(page.locator('.counter.lime')).toContainText('42')
  await page.getByRole('button', { name: 'Скасувати дію' }).tap()
  await expect(status(page)).toHaveText(before!)

  await resize(page, 360, 672)
  await expect(page.locator('.workspace')).toHaveClass('workspace')
  await page.reload()
  await resize(page, 752, 280)
  await checkMini(page, 'left', await checkDock(page, 'left'))
  // Even less height: no longer one button in every row, but still all of them.
  await resize(page, 752, 240)
  await checkDock(page, 'left')
  await checkLayout(page)
})

test('remembers another side for a phone that is turned', async ({ page }) => {
  await open(page, 360, 672)
  await move(page).tap()
  await side(page, 'top').tap()
  await checkDock(page, 'top')
  // On its side, the panel starts at the left, also on a small phone, and the chart keeps its height.
  for (const [width, height] of [[752, 280], [592, 280]] as const) {
    await resize(page, width, height)
    const chart = await checkDock(page, 'left')
    expect(chart.height).toBeGreaterThan(200)
  }
  await move(page).tap()
  await side(page, 'right').tap()
  await checkDock(page, 'right')
  await resize(page, 360, 672)
  await checkDock(page, 'top')
  await page.reload()
  await checkDock(page, 'top')
  await resize(page, 752, 280)
  await checkDock(page, 'right')
  // Larger screens are not phones, however they are turned.
  await resize(page, 1280, 828)
  await checkDock(page, 'top')
})

for (const [width, height] of [[390, 844], [1280, 828]] as const)
  test(`cancels without marking stitches at ${width} x ${height}`, async ({ page }) => {
    await open(page, width, height)
    await move(page).click()
    await side(page, 'right').click()
    await checkDock(page, 'right')
    const before = await status(page).textContent()
    const chart = await box(page, '.zoom-canvas')
    const middle = { x: width / 2, y: (66 + height) / 2 }
    expect(middle.x).toBeLessThan(chart.x + chart.width)

    const cancels = [
      () => move(page).click(),
      () => page.keyboard.press('Escape'),
      () => page.mouse.click(middle.x, middle.y),
      () => page.touchscreen.tap(middle.x, middle.y),
      // The header, beside its links.
      () => page.touchscreen.tap(width / 2, 30),
    ]
    for (const cancel of cancels) {
      await move(page).click()
      await expect(sides(page)).toBeVisible()
      await cancel()
      await checkDock(page, 'right')
      expect(await status(page).textContent()).toBe(before)
    }
    // Afterwards the chart takes taps again.
    await page.touchscreen.tap(middle.x, middle.y)
    await expect(status(page)).not.toHaveText(before!)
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

  const animations = () => page.locator('.panel').evaluate((e) => e.getAnimations().length)
  await move(page).focus()
  await page.keyboard.press('Enter')
  await page.keyboard.press('Tab')
  await expect(side(page, 'top')).toBeFocused()
  await page.keyboard.press('Enter')
  expect(await animations()).toBe(1)
  await checkDock(page, 'top')
  await expect(move(page)).toBeFocused()

  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.keyboard.press('Enter')
  for (let i = 0; i < 3; i++) await page.keyboard.press('Tab')
  await expect(side(page, 'right')).toBeFocused()
  await page.keyboard.press('Enter')
  expect(await animations()).toBe(0)
  await checkDock(page, 'right')

  await page.keyboard.press('Enter')
  await page.keyboard.press('Tab')
  await page.keyboard.press('Escape')
  await checkDock(page, 'right')
  await expect(move(page)).toBeFocused()

  // Tabbing past the last side leaves the mode too.
  await page.keyboard.press('Enter')
  for (let i = 0; i < 5; i++) await page.keyboard.press('Tab')
  await checkDock(page, 'right')
})

test('a quick pan of the chart does not swallow the next tap', async ({ page }) => {
  await open(page, 390, 844)
  const chart = await box(page, '.zoom-canvas')
  const x = chart.x + chart.width / 2
  const y = chart.y + chart.height / 2
  const client = await page.context().newCDPSession(page)
  await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
  for (const part of [1, 2, 3, 4]) await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y - part * 30 }] })
  await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await page.getByRole('button', { name: '+1 петля' }).tap()
  await expect(page.locator('.counter.cream')).toContainText('13')
})
