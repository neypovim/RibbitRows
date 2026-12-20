import { expect, test, type Page } from '@playwright/test'
import type { RowMark } from '../src/domain/types'
import { GRID } from '../test-support/chart'
import { checkLayout, currentRow, resize } from './layout'
import { seed } from './seed'

const banner = (page: Page) => page.locator('.mark-banner')
const row = (page: Page) => page.locator('.counter.lime .counter-value')
const control = (page: Page, name: string) => page.locator('.controls').getByRole('button', { name })
const finish = (page: Page) => control(page, 'Закрити ряд').tap()
const undo = (page: Page) => control(page, 'Скасувати дію').tap()
const full = (page: Page) => page.getByRole('group', { name: 'Нагадування' })
const arrow = (page: Page) => page.getByRole('button', { name: 'Показати весь текст' })
const collapse = (page: Page) => full(page).getByRole('button', { name: 'Згорнути' })
const dismiss = (page: Page) => page.getByRole('button', { name: 'Закрити нагадування' }).tap()

/** Phones on their side have settings of their own for the panel. */
const putPanel = (page: Page, dock: string, panelSize = 'full') =>
  page.evaluate(([side, size]) => {
    for (const turned of ['', '-landscape']) {
      localStorage.setItem(`tracker-dock${turned}`, side!)
      localStorage.setItem(`tracker-size${turned}`, size!)
    }
  }, [dock, panelSize])

/** A chart of 106 rows with 72 stitches, with stitch 12 of row 41 as the next one. */
async function open(page: Page, marks: RowMark[], changes: { currentRow?: number } = {}) {
  await seed(page)
  await page.evaluate(async ({ marks, changes }) => {
    const db = await new Promise<IDBDatabase>((resolve) => {
      const request = indexedDB.open('ribbit-rows')
      request.onsuccess = () => resolve(request.result)
    })
    const tx = db.transaction(['charts', 'progress'], 'readwrite')
    for (const [store, value] of [['charts', { marks }], ['progress', changes]] as const) {
      const request = tx.objectStore(store).get('ca')
      request.onsuccess = () => tx.objectStore(store).put({ ...request.result, ...value })
    }
    await new Promise((resolve) => (tx.oncomplete = resolve))
    db.close()
  }, { marks, changes })
  await resize(page, 360, 640)
  await page.goto('#/chart/ca')
  await page.reload()
  await expect(page.locator('.zoom-canvas')).toBeVisible()
}

/** Taps a cell of the chart: every one of them is on the screen when the whole chart is shown. */
async function jump(page: Page, to: number, stitch: 'first' | 'last') {
  await page.getByRole('button', { name: 'Уся схема' }).tap()
  const { width, height } = (await page.locator('.zoom-canvas').boundingBox())!
  // As the app fits the grid of the seeded image: 2176 x 2284 px, with space for the numbers and a padding.
  const scale = Math.min((width - 54 - 40) / 2176, (height - 28 - 40) / 2284)
  const x = (width - 54 - 2176 * scale) / 2
  const y = 28 + (height - 28 - 2284 * scale) / 2
  // Odd rows are worked from right to left.
  const right = (to % 2 === 1) === (stitch === 'first')
  const u = right ? 71.5 / 72 : 0.5 / 72
  const v = (106 - to + 0.5) / 106
  await page.locator('.zoom-canvas').tap({
    position: { x: x + (GRID.left + u * (GRID.right - GRID.left)) * 2176 * scale, y: y + (GRID.top + v * (GRID.bottom - GRID.top)) * 2284 * scale },
  })
}

test('reminds when a row is reached, and only then', async ({ page }, info) => {
  await open(page, [{ id: 'a', text: 'Почати зменшення', row: 43 }, { id: 'b', text: 'Прибавка', every: 6, from: 43, to: 60 }])
  await expect(banner(page)).toHaveCount(0)
  await finish(page)
  await expect(row(page)).toHaveText('42')
  await expect(banner(page)).toHaveCount(0)
  const buttons = async () => {
    // A pressed button moves down for a moment.
    await page.waitForFunction(() => document.getAnimations().length === 0 && !document.querySelector('button:active'))
    return page.locator('.panel button').evaluateAll((all) => all.map((e) => JSON.stringify(e.getBoundingClientRect())))
  }
  const before = await buttons()
  await finish(page)
  await expect(banner(page).locator('p')).toHaveText('Ряд 43: Почати зменшення')
  await expect(banner(page)).toContainText('ще 1')
  // Nothing moves under a finger that keeps tapping.
  expect(await buttons()).toEqual(before)
  await checkLayout(page)
  await page.screenshot({ path: info.outputPath('banner.png') })

  // It stays during the row.
  await control(page, '+1 петля').tap()
  await control(page, '−1 петля').tap()
  await expect(banner(page)).toBeVisible()
  await dismiss(page)
  await expect(banner(page)).toHaveCount(0)

  // One row too far, and back.
  await finish(page)
  await expect(row(page)).toHaveText('44')
  await undo(page)
  await expect(row(page)).toHaveText('43')
  await expect(banner(page)).toHaveCount(0)
  await finish(page)
  await expect(row(page)).toHaveText('44')
  await control(page, '−1 петля').tap()
  await expect(row(page)).toHaveText('43')
  await expect(banner(page)).toHaveCount(0)

  // Back to before the row, and reaching it again.
  await jump(page, 42, 'first')
  await expect(row(page)).toHaveText('42')
  await finish(page)
  await expect(row(page)).toHaveText('43')
  await expect(banner(page)).toBeVisible()
})

test('reminds again after undoing back to an earlier row', async ({ page }) => {
  await open(page, [{ id: 'a', text: 'Почати зменшення', row: 42 }])
  await finish(page)
  await expect(banner(page)).toBeVisible()
  await dismiss(page)
  await undo(page)
  await expect(row(page)).toHaveText('41')
  await expect(banner(page)).toHaveCount(0)
  await finish(page)
  await expect(banner(page)).toContainText('Ряд 42: Почати зменшення')
  // Leaving the row without dismissing it is enough.
  await finish(page)
  await expect(banner(page)).toHaveCount(0)

  // Only kept in memory, so opening the app again reminds again.
  await undo(page)
  await dismiss(page)
  await expect(banner(page)).toHaveCount(0)
  await page.reload()
  await expect(banner(page)).toBeVisible()
})

test('tells what a jump went past, but never with a long list', async ({ page }, info) => {
  await open(page, [{ id: 'a', text: 'Прибавка', every: 2, from: 2 }])
  await jump(page, 101, 'first')
  await expect(row(page)).toHaveText('101')
  // 42, 44 and so on up to 100 are 30 rows.
  await expect(banner(page).locator('p')).toHaveText('Пройдено ряд 100: Прибавка')
  await expect(banner(page)).toContainText('ще 29')
  await arrow(page).tap()
  await expect(full(page).locator('p')).toHaveText(['Ряд 100: Прибавка', 'Ряд 98: Прибавка', 'Ряд 96: Прибавка', 'ще 27'])
  await checkLayout(page)
  await page.screenshot({ path: info.outputPath('passed.png') })
  await collapse(page).tap()
  await control(page, '+1 петля').tap()
  await expect(page.locator('.tracker-line')).toContainText('✓ 2 / 72')
  await expect(banner(page)).toBeVisible()
  await undo(page)
  await expect(page.locator('.tracker-line')).toContainText('✓ 1 / 72')
  await expect(banner(page)).toBeVisible()
  await undo(page)
  await expect(row(page)).toHaveText('41')
  await expect(banner(page)).toHaveCount(0)

  // Tapping the last stitch completes a row that was never the current one.
  await jump(page, 42, 'last')
  await expect(row(page)).toHaveText('43')
  await expect(banner(page)).toContainText('Пройдено ряд 42: Прибавка')
  // A mark that is deleted leaves nothing behind.
  await page.getByRole('button', { name: 'Мітки' }).tap()
  await page.getByRole('button', { name: 'Видалити: Прибавка' }).tap()
  await expect(banner(page)).toHaveCount(0)
})

test('reminds in the first and the last row, and not when the chart is finished', async ({ page }) => {
  await open(page, [{ id: 'a', text: 'Закрити петлі', row: 106 }], { currentRow: 106 })
  await expect(banner(page)).toContainText('Закрити петлі')
  // The skipped rows come next.
  await finish(page)
  await expect(row(page)).toHaveText('41')
  await expect(banner(page)).toHaveCount(0)
  await page.goto('#/')
  await page.goto('#/chart/cc')
  await expect(page.locator('.tracker-line')).toContainText('Усі ряди завершено!')
  await page.getByRole('button', { name: 'Мітки' }).tap()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: 'Додати мітку' }).tap()
  await dialog.getByLabel('Що зробити').fill('Готово')
  await dialog.getByRole('button', { name: 'Зберегти' }).tap()
  await expect(dialog.getByRole('listitem')).toHaveCount(1)
  await dialog.getByRole('button', { name: 'Закрити', exact: true }).tap()
  await expect(banner(page)).toHaveCount(0)
})

for (const panelSize of ['full', 'compact', 'mini'])
test(`keeps the current row in view with the panel on every side${panelSize === 'full' ? '' : `, ${panelSize}`}`, async ({ page }, info) => {
  const long = 'Довгий опис того, що саме треба зробити в цьому ряді, '.repeat(2).slice(0, 100)
  await open(page, [1, 2, 3, 4].map((n) => ({ id: String(n), text: `${n} ${long}`.slice(0, 100), row: 42 })))
  for (const [dock, width, height] of [['bottom', 360, 640], ['top', 360, 640], ['left', 360, 640], ['right', 360, 640], ['bottom', 568, 320], ['left', 844, 390], ['bottom', 412, 787], ['left', 752, 280], ['right', 592, 280]] as const) {
    await putPanel(page, dock, panelSize)
    await resize(page, width, height)
    await page.reload()
    const at = `${dock} at ${width} x ${height}`
    await expect(page.locator('.zoom-canvas')).toBeVisible()
    // Later rounds start in row 42, so they go back to reach it again.
    if ((await row(page).textContent()) === '42') await control(page, '−1 петля').tap()
    await expect(row(page), at).toHaveText('41')
    await expect(banner(page), at).toHaveCount(0)
    await finish(page)
    await expect(banner(page), at).toContainText('ще 3')
    await checkLayout(page)
    const button = (await page.getByRole('button', { name: 'Закрити нагадування' }).boundingBox())!
    const chart = (await page.locator('.zoom-canvas').boundingBox())!
    const strip = (await banner(page).boundingBox())!
    expect(button.y + button.height, at).toBeLessThanOrEqual(chart.y + chart.height)
    expect(strip.height, at).toBeLessThanOrEqual(chart.height / 2 + 1)
    await expect.poll(async () => (await currentRow(page)).top, at).toBeGreaterThanOrEqual(strip.y + strip.height - chart.y)
    expect((await currentRow(page)).bottom, at).toBeLessThan(chart.height)
    await page.screenshot({ path: info.outputPath(`${dock}-${width}x${height}.png`) })
  }
})

for (const panelSize of ['full', 'compact', 'mini'])
for (const [width, height, usual] of [[1920, 1000, 'card'], [360, 640, 'strip']] as const)
  test(`shows a ${usual} without moving anything at ${width} x ${height}${panelSize === 'full' ? '' : `, ${panelSize}`}`, async ({ page }, info) => {
    const text = 'Почати зменшення з обох боків'
    await open(page, [{ id: 'a', text, row: 42 }])
    await resize(page, width, height)
    for (const dock of ['left', 'right', 'bottom', 'top']) {
      await putPanel(page, dock, panelSize)
      // The small panels along the top or bottom and the smallest one have no space left over.
      const place = panelSize === 'mini' || (panelSize === 'compact' && (dock === 'top' || dock === 'bottom')) ? 'strip' : usual
      await page.reload()
      const at = `${dock} at ${width} x ${height}`
      await expect(page.locator('.zoom-canvas')).toBeVisible()
      if ((await row(page).textContent()) === '42') await control(page, '−1 петля').tap()
      await expect(row(page), at).toHaveText('41')
      const boxes = async () => {
        await page.waitForFunction(() => document.getAnimations().length === 0 && !document.querySelector('button:active'))
        return page
          .locator('.tracker-head, .counter, .tracker-line, .tools button, .controls button, .zoom-canvas')
          .evaluateAll((all) => all.map((e) => `${e.className || e.getAttribute('aria-label')} ${JSON.stringify(e.getBoundingClientRect())}`))
      }
      const before = await boxes()
      await finish(page)
      await expect(banner(page), at).toBeVisible()
      await expect(page.locator(place === 'card' ? '.panel .mark-banner' : '.tracker-canvas .mark-banner'), at).toHaveCount(1)
      await expect(banner(page).locator('p'), at).toHaveText(`Ряд 42: ${text}`)
      expect(await boxes(), at).toEqual(before)
      await checkLayout(page)
      const shown = (await banner(page).boundingBox())!
      // The button is at the right end, beside the text.
      const close = (await page.getByRole('button', { name: 'Закрити нагадування' }).boundingBox())!
      expect(close.x + close.width, at).toBeCloseTo(shown.x + shown.width, 0)
      expect(close.y, at).toBeCloseTo(shown.y, 0)
      // The card covers no control, and the strip does not cover the current row.
      const chart = (await page.locator('.zoom-canvas').boundingBox())!
      if (place === 'card') {
        const covered = await page.locator('.counter, .tracker-line, .tools button, .controls button, .zoom-canvas').evaluateAll((all, b) =>
          all.filter((e) => {
            const r = e.getBoundingClientRect()
            return r.left < b.x + b.width && r.right > b.x && r.top < b.y + b.height && r.bottom > b.y
          }).length, shown)
        expect(covered, at).toBe(0)
      }
      const hidden = place === 'card' ? 28 : shown.y + shown.height - chart.y
      await expect.poll(async () => (await currentRow(page)).top, at).toBeGreaterThanOrEqual(hidden)
      expect((await currentRow(page)).bottom, at).toBeLessThan(chart.height)
      await page.screenshot({ path: info.outputPath(`${place}-${dock}.png`) })

      const drawing = () => page.locator('.zoom-canvas').evaluate((e: HTMLCanvasElement) => e.toDataURL())
      const picture = await drawing()
      await dismiss(page)
      await expect(banner(page), at).toHaveCount(0)
      expect(await boxes(), at).toEqual(before)
      expect(await drawing(), at).toBe(picture)
    }
  })

const LONG = 'Довгий опис того, що саме треба зробити в цьому ряді, '.repeat(2)
const longMarks = (row: number) => [1, 2, 3, 4].map((n) => ({ id: `${row} ${n}`, text: `${n} ${LONG}`.slice(0, 100), row }))

for (const [width, height, dock, panelSize] of [
  [320, 568, 'bottom', 'full'], [320, 568, 'bottom', 'mini'], [320, 568, 'left', 'mini'], [320, 568, 'right', 'full'], [752, 280, 'top', 'full'], [752, 280, 'left', 'mini'],
  [1280, 828, 'left', 'full'], [1920, 1000, 'bottom', 'full'],
] as const)
  test(`expands long marks at ${width} x ${height}, ${dock}, ${panelSize}`, async ({ page }, info) => {
    await open(page, [...longMarks(42), { id: 'next', text: LONG.slice(0, 100), row: 43 }])
    await putPanel(page, dock, panelSize)
    await resize(page, width, height)
    await page.reload()
    await finish(page)
    await expect(row(page)).toHaveText('42')
    // One line, however long the text is, with the beginning in view.
    expect((await banner(page).boundingBox())!.height).toBeLessThanOrEqual(50)
    const line = await banner(page).locator('p').evaluate((e) => ({ cut: e.scrollWidth > e.clientWidth, width: e.clientWidth, overflow: getComputedStyle(e).textOverflow }))
    expect(line).toMatchObject({ cut: true, overflow: 'ellipsis' })
    expect(line.width).toBeGreaterThan(60)
    await expect(arrow(page)).toHaveAttribute('aria-expanded', 'false')
    await checkLayout(page)
    await page.screenshot({ path: info.outputPath('collapsed.png') })

    const inPanel = (await page.locator('.panel .mark-banner').count()) === 1
    expect(inPanel).toBe(width >= 1280)
    const status = await page.locator('.status').textContent()
    await arrow(page).tap()
    await expect(page.locator('.mark-banner [aria-expanded]')).toHaveAttribute('aria-expanded', 'true')
    await expect(collapse(page)).toBeFocused()
    await checkLayout(page)
    await page.screenshot({ path: info.outputPath('expanded.png') })
    // All of every text can be scrolled to, and the button stays.
    const texts = full(page).locator('p')
    await expect(texts).toHaveText(longMarks(42).map((m) => m.text.trim()))
    await texts.last().evaluate((e) => e.scrollIntoView({ block: 'end' }))
    await expect(texts.last()).toBeInViewport()
    await expect(collapse(page)).toBeInViewport({ ratio: 1 })

    // It takes every tap: none reaches a button or the chart below it.
    const area = (await full(page).boundingBox())!
    const host = (await page.locator(inPanel ? '.panel' : '.tracker-canvas').boundingBox())!
    if (inPanel) expect(area.height).toBeCloseTo(host.height + 6, 0)
    else expect(area.y + area.height).toBeLessThanOrEqual(host.y + host.height + 1)
    for (const x of [0.06, 0.3, 0.5, 0.9])
      for (const y of [0.45, 0.7, 0.95]) await page.touchscreen.tap(area.x + area.width * x, area.y + area.height * y)
    await expect(full(page)).toBeVisible()
    expect(await page.locator('.status').textContent()).toBe(status)
    await collapse(page).tap()
    await expect(full(page)).toHaveCount(0)
    await expect(arrow(page)).toBeFocused()
    await expect(arrow(page)).toHaveAttribute('aria-expanded', 'false')
    expect(await page.locator('.status').textContent()).toBe(status)

    // Escape closes it as well.
    await arrow(page).tap()
    await page.keyboard.press('Escape')
    await expect(full(page)).toHaveCount(0)
    await expect(arrow(page)).toBeFocused()

    // The marks of another row start with one line, also after coming back.
    await arrow(page).tap()
    await expect(full(page)).toBeVisible()
    // By script, because the button may be covered.
    await page.locator('.controls .finish').evaluate((e: HTMLElement) => e.click())
    await expect(row(page)).toHaveText('43')
    await expect(banner(page)).toContainText('Ряд 43:')
    await expect(full(page)).toHaveCount(0)
    await undo(page)
    await expect(banner(page)).toContainText('Ряд 42:')
    await expect(full(page)).toHaveCount(0)
    await dismiss(page)
    await expect(banner(page)).toHaveCount(0)
  })
