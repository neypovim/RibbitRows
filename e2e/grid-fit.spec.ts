import { expect, test, type Page } from '@playwright/test'
import { CHART, GRID, generateChart } from '../test-support/chart'

interface Corner { x: number; y: number }

/** The crop as it is stored on the device. */
const storedCrop = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<Corner[]>((resolve, reject) => {
        const open = indexedDB.open('ribbit-rows')
        open.onerror = () => reject(open.error)
        open.onsuccess = () => {
          const all = open.result.transaction('charts').objectStore('charts').getAll()
          all.onsuccess = () => {
            open.result.close()
            resolve(all.result[0].crop)
          }
        }
      }),
  )

async function openGridFit(page: Page) {
  await page.goto('')
  await page.getByLabel('Project name').fill('Grid')
  await page.getByRole('button', { name: 'Create' }).click()
  await page.getByRole('link', { name: 'Add pattern chart' }).click()
  await page.getByLabel('Chart image').setInputFiles({ name: 'Panel.png', mimeType: 'image/png', buffer: generateChart() })
  const canvas = page.getByRole('img', { name: 'Chart image with crop handles.' })
  await expect(canvas).toBeVisible()
  await page.getByLabel('Stitches', { exact: true }).fill('72')
  await page.getByLabel('Rows', { exact: true }).fill('106')
  await canvas.evaluate((c) => c.closest('section')!.scrollIntoView())
  const box = (await canvas.boundingBox())!
  const scale = Math.min((box.width - 40) / CHART.width, (box.height - 40) / CHART.height)
  /** Fractions of the image to screen, while the whole image is shown. */
  const at = (x: number, y: number) => ({
    x: box.x + (box.width - CHART.width * scale) / 2 + x * CHART.width * scale,
    y: box.y + (box.height - CHART.height * scale) / 2 + y * CHART.height * scale,
  })
  return { canvas, box, at }
}

test('fits the grid edge by edge and keeps it when the counts change', async ({ page }, info) => {
  const { canvas, at } = await openGridFit(page)
  const drag = async (from: Corner, to: Corner, beforeRelease?: () => Promise<unknown>) => {
    await page.mouse.move(from.x, from.y)
    await page.mouse.down()
    await page.mouse.move(to.x, to.y, { steps: 5 })
    await beforeRelease?.()
    await page.mouse.up()
  }
  const middle = 0.5
  await drag(at(0.05, middle), at(GRID.left, middle + 0.1), () => page.screenshot({ path: info.outputPath('loupe.png') }))
  await drag(at(0.95, middle), at(GRID.right, middle))
  // The midpoint of the top and bottom edges follows the new left and right edges.
  const centre = (GRID.left + GRID.right) / 2
  await drag(at(centre, 0.05), at(centre, GRID.top))
  await drag(at(centre, 0.95), at(centre, GRID.bottom))

  // Typing new counts, even through an empty field, must not touch the edges.
  await page.getByLabel('Rows', { exact: true }).fill('')
  await page.getByLabel('Rows', { exact: true }).fill('53')
  await page.getByLabel('Stitches', { exact: true }).fill('36')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.locator('.status')).toContainText('0 / 36')
  const before = await storedCrop(page)
  const cell = { x: CHART.cellWidth / CHART.width, y: CHART.cellHeight / CHART.height }
  for (const [value, target, size] of [
    [before[0]!.x, GRID.left, cell.x], [before[1]!.x, GRID.right, cell.x],
    [before[0]!.y, GRID.top, cell.y], [before[2]!.y, GRID.bottom, cell.y],
  ] as const) expect(Math.abs(value - target)).toBeLessThan(size / 2)

  // Nudging moves exactly one side by whole image pixels.
  await page.getByRole('link', { name: 'Back' }).click()
  await page.getByRole('link', { name: 'Grid settings' }).click()
  await expect(canvas).toBeVisible()
  const right = page.getByRole('button', { name: 'Right edge: move right' })
  const size = (await right.boundingBox())!
  expect(Math.min(size.width, size.height)).toBeGreaterThanOrEqual(48)
  for (let i = 0; i < 3; i++) await right.click()
  await page.getByLabel('Step').selectOption('5')
  await page.getByRole('button', { name: 'Top edge: move up' }).click()
  await page.getByLabel('Rows', { exact: true }).fill('106')
  await page.getByLabel('Stitches', { exact: true }).fill('72')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.locator('.status')).toContainText('0 / 72')
  const after = await storedCrop(page)
  expect((after[1]!.x - before[1]!.x) * CHART.width).toBeCloseTo(3, 6)
  expect((after[0]!.y - before[0]!.y) * CHART.height).toBeCloseTo(-5, 6)
  expect(after[0]!.x).toBe(before[0]!.x)
  expect(after[2]!.y).toBe(before[2]!.y)
})

test('zooms to an edge, hides the overlay, and moves corners independently', async ({ page }, info) => {
  const { canvas, box, at } = await openGridFit(page)
  const pixels = () => canvas.evaluate((c) => (c as HTMLCanvasElement).toDataURL())

  // With the overlay off, the slider has nothing to change and a drag pans instead of moving an edge.
  const shown = await pixels()
  await page.getByLabel('Overlay opacity').fill('30')
  await expect.poll(pixels).not.toBe(shown)
  await page.getByLabel('Show the overlay').uncheck()
  await expect(page.getByLabel('Overlay opacity')).toBeDisabled()
  await page.screenshot({ path: info.outputPath('hidden.png') })
  await page.mouse.move(at(0.05, 0.5).x, at(0.05, 0.5).y)
  await page.mouse.down()
  await page.mouse.move(at(0.2, 0.5).x, at(0.2, 0.5).y, { steps: 4 })
  await page.mouse.up()
  await page.getByLabel('Show the overlay').check()

  // Zoomed in, the handle of an edge is in the middle of the screen and can be dragged with more precision.
  await page.getByRole('button', { name: 'Right edge', exact: true }).click()
  await page.screenshot({ path: info.outputPath('edge.png') })
  const centre = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
  await page.mouse.move(centre.x, centre.y)
  await page.mouse.down()
  await page.mouse.move(centre.x + 10, centre.y, { steps: 4 })
  await page.mouse.up()

  await page.getByLabel('Move corners independently').check()
  await page.getByLabel('Step').selectOption('20')
  await page.getByRole('combobox', { name: 'Corner', exact: true }).selectOption('bottomLeft')
  await page.getByRole('button', { name: 'Bottom left: move right' }).click()
  await page.getByRole('button', { name: 'Whole chart' }).click()
  await page.screenshot({ path: info.outputPath('free.png') })
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.locator('.status')).toContainText('0 / 72')
  const crop = await storedCrop(page)
  expect(crop[0]!.x).toBeCloseTo(0.05, 10)
  expect(crop[3]!.x).toBeCloseTo(0.05 + 20 / CHART.width, 10)
  // 10 screen pixels, where a stitch is 28 pixels wide.
  const stitch = (0.9 * CHART.width) / 72
  expect((crop[1]!.x - 0.95) * CHART.width).toBeCloseTo((10 * stitch) / 28, 0)
  expect(crop[1]!.x).toBe(crop[2]!.x)

  // The tracker uses the same tilted grid: a tap on the marked stitch works exactly that stitch.
  await page.getByRole('button', { name: 'Finish row' }).click()
  await page.getByRole('button', { name: 'Current stitch' }).click()
  const tracker = page.getByRole('img', { name: /Tap a cell/ })
  const area = (await tracker.boundingBox())!
  await page.screenshot({ path: info.outputPath('tilted-tracker.png') })
  await tracker.tap({ position: { x: area.width / 2, y: area.height / 2 } })
  await expect(page.locator('.status')).toContainText('Row 2 · 1 / 72')
})

test('resets the grid to how it was when the screen opened', async ({ page }) => {
  await openGridFit(page)
  const reset = page.getByRole('button', { name: 'Reset to original' })
  const nudge = page.getByRole('button', { name: 'Left edge: move right' })
  const rows = page.getByLabel('Rows', { exact: true })
  const stitches = page.getByLabel('Stitches', { exact: true })
  const answer = (accept: boolean) => page.once('dialog', (d) => void (accept ? d.accept() : d.dismiss()))

  // A new chart goes back to the starting shape, but keeps the counts that were typed.
  await expect(reset).toBeDisabled()
  await nudge.click()
  answer(true)
  await reset.click()
  await expect(reset).toBeDisabled()
  await expect(rows).toHaveValue('106')
  await nudge.click()
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.locator('.status')).toContainText('0 / 72')
  const saved = await storedCrop(page)
  expect(saved[0]!.x).toBeCloseTo(0.05 + 1 / CHART.width, 10)

  // A saved chart goes back to the saved shape and counts, not to the defaults.
  await page.getByRole('link', { name: 'Back' }).click()
  await page.getByRole('link', { name: 'Grid settings' }).click()
  await expect(reset).toBeDisabled()
  await page.getByLabel('Move corners independently').check()
  await page.getByRole('button', { name: 'Top left: move down' }).click()
  await stitches.fill('70')
  await rows.fill('100')

  answer(false)
  await reset.click()
  await expect(rows).toHaveValue('100')

  answer(true)
  await reset.click()
  await expect(rows).toHaveValue('106')
  await expect(stitches).toHaveValue('72')
  await expect(page.getByLabel('Move corners independently')).not.toBeChecked()
  await expect(reset).toBeDisabled()
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.locator('.status')).toContainText('0 / 72')
  expect(await storedCrop(page)).toEqual(saved)
})
