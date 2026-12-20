import { expect, test, type Page } from '@playwright/test'
import { frogPng } from '../test-support/cells'
import { encodePng } from '../test-support/chart'
import { checkLayout, resize } from './layout'

const frog = () => ({ name: 'Frog.png', mimeType: 'image/png', buffer: frogPng() })
const stitches = (page: Page) => page.getByLabel('Stitches', { exact: true })
const rows = (page: Page) => page.getByLabel('Rows', { exact: true })

/** The chart as it is stored, with a color for each cell. */
const storedCells = (page: Page) =>
  page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve) => {
      const open = indexedDB.open('ribbit-rows')
      open.onsuccess = () => resolve(open.result)
    })
    const all = (store: string) =>
      new Promise<any[]>((resolve) => {
        const request = db.transaction(store).objectStore(store).getAll()
        request.onsuccess = () => resolve(request.result)
      })
    const [cells, charts, images] = [await all('cells'), await all('charts'), await all('images')]
    db.close()
    return { count: cells.length, palette: cells[0].palette.map((e: { color: string }) => e.color), data: [...cells[0].data] as number[], chart: charts[0], images: images.length }
  })

test('creates a project with a chart from a picture', async ({ page }, info) => {
  await resize(page, 390, 844)
  await page.goto('')
  await checkLayout(page)
  await page.screenshot({ path: info.outputPath('picture-home.png') })
  await page.getByRole('link', { name: 'Create chart from picture' }).click()
  await page.getByLabel('Picture', { exact: true }).setInputFiles(frog())

  // 504 x 440 pixels. Knitted stitches are 1.4 times wider than tall.
  await expect(stitches(page)).toHaveValue('60')
  await expect(rows(page)).toHaveValue('73')
  await expect(page.getByText('Colors used: 6')).toBeVisible()
  await rows(page).fill('44')
  await expect(stitches(page)).toHaveValue('36')

  // Embroidery can have more colors. The number to start with is the same.
  const colours = page.getByLabel(/Number of colors/)
  await expect(colours).toHaveAttribute('max', '12')
  await page.getByText('Embroidery', { exact: true }).click()
  await expect(colours).toHaveAttribute('max', '32')
  await expect(colours).toHaveValue('6')
  await colours.fill('32')
  await expect(page.getByText('Number of colors: 32')).toBeVisible()
  await page.getByText('Knitting', { exact: true }).click()
  await expect(page.getByText('Number of colors: 12')).toBeVisible()
  await colours.fill('6')

  // Embroidery has square cells, and a gauge comes before the default of the craft.
  await page.getByText('Embroidery', { exact: true }).click()
  await expect(stitches(page)).toHaveValue('50')
  await page.getByLabel('Stitches per 10 cm').fill('20')
  await page.getByLabel('Rows per 10 cm').fill('28')
  await expect(stitches(page)).toHaveValue('36')
  await page.getByLabel('Rows per 10 cm').fill('280')
  await expect(page.getByRole('alert')).toContainText('Check the gauge')
  await page.getByLabel('Rows per 10 cm').fill('')
  await page.getByLabel('Stitches per 10 cm').fill('')
  await page.getByText('Knitting', { exact: true }).click()
  await expect(stitches(page)).toHaveValue('36')

  // Unlocked, each side changes alone.
  await page.getByLabel('Keep the proportions of the picture').uncheck()
  await rows(page).fill('301')
  await expect(page.getByRole('alert')).toContainText('at most 60,000 cells')
  await expect(stitches(page)).toHaveValue('36')
  await rows(page).fill('44')

  const create = page.getByRole('button', { name: 'Create chart' })
  await page.getByLabel('Leave the background empty').check()
  await expect(page.getByText('Colors used: 5')).toBeVisible()
  await page.getByLabel(/Number of colors/).fill('3')
  await expect(page.getByText('Colors used: 3')).toBeVisible()

  // The frog has flat colors. The mode can be changed, and each has its own setting.
  await expect(page.getByLabel('Illustration')).toBeChecked()
  await expect(page.getByLabel(/Mix colors/)).toHaveCount(0)
  await page.getByLabel(/^Detail/).fill('100')
  await expect(page.getByText('covers 20% of a cell')).toBeVisible()
  await page.getByText('Photo', { exact: true }).click()
  await expect(page.getByLabel(/^Detail/)).toHaveCount(0)
  await page.getByLabel(/Mix colors/).check()
  await page.getByText('Illustration', { exact: true }).click()
  await page.getByLabel(/Number of colors/).fill('5')
  await expect(page.getByText('Colors used: 5')).toBeVisible()
  await expect(create).toBeDisabled()
  await page.getByLabel('Project name').fill('Frog sweater')
  await expect(page.getByLabel('Chart name')).toHaveValue('Frog')
  await checkLayout(page)
  await page.screenshot({ path: info.outputPath('picture-form.png'), fullPage: true })
  await create.click()

  // The editor opens, to fix the result.
  await page.getByRole('link', { name: 'Done' }).click()
  await expect(page.locator('.status')).toContainText('Row 1 · 0 / 36')
  const stored = await storedCells(page)
  expect(stored).toMatchObject({ count: 1, images: 0, chart: { source: 'cells', stitches: 36, rows: 44, cellRatio: 1.4, name: 'Frog' } })
  const { frogData, FROG_PALETTE } = await import('../test-support/cells')
  expect(stored.data.map((n) => (n ? stored.palette[n - 1] : ''))).toEqual(frogData().map((n) => (n ? FROG_PALETTE[n - 1]!.color : '')))
  await page.goto('')
  await expect(page.locator('.chart-picture')).toBeVisible()
})

test('suggests the mode for each picture, and keeps thin lines', async ({ page }, info) => {
  await page.goto('#/from-picture')
  const file = page.getByLabel('Picture', { exact: true })
  const status = page.locator('.adjuster').getByRole('status')
  const png = (name: string, colour: (x: number, y: number) => number) => ({ name, mimeType: 'image/png', buffer: encodePng(600, 840, colour) })

  // Two colors. One upright line, 4 pixels wide, inside cells of 10 pixels.
  await file.setInputFiles(png('lines.png', (x, y) => ((x >= 203 && x < 207) || (x > 400 && y > 600) ? 0x2b2054 : 0xfaf4ec)))
  await expect(page.getByLabel('Illustration')).toBeChecked()
  await expect(status).toHaveText('Colors used: 2')
  await page.getByText('Photo', { exact: true }).click()
  await expect(status).not.toHaveText('Colors used: 2')

  // The choice was for that picture only.
  const wave = (n: number) => Math.round(128 + 110 * Math.sin(n))
  await page.getByText('Illustration', { exact: true }).click()
  await file.setInputFiles(png('photo.png', (x, y) => (wave(x / 80) << 16) | (wave(y / 100 + x / 240) << 8) | wave((x + y) / 120)))
  await expect(page.getByLabel('Photo')).toBeChecked()
  await expect(status).toHaveText('Colors used: 6')

  await file.setInputFiles(png('lines.png', (x, y) => ((x >= 203 && x < 207) || (x > 400 && y > 600) ? 0x2b2054 : 0xfaf4ec)))
  await expect(page.getByLabel('Illustration')).toBeChecked()
  await expect(status).toHaveText('Colors used: 2')
  await page.screenshot({ path: info.outputPath('mode.png') })
  await page.getByLabel('Project name').fill('Lines')
  await page.getByRole('button', { name: 'Create chart' }).click()
  await expect(page.getByRole('link', { name: 'Done' })).toBeVisible()
  const { chart, data, palette } = await storedCells(page)
  expect(palette).toEqual(['#faf4ec', '#2b2054'])
  expect([chart.stitches, chart.rows]).toEqual([60, 118])
  expect(Array.from({ length: 118 }, (_, row) => data[row * 60 + 20])).toEqual(Array(118).fill(2))
  expect([data[19], data[21]]).toEqual([1, 1])
})

test('adds a chart from a picture to a project, with its craft', async ({ page }) => {
  await page.goto('')
  await page.getByLabel('Project name').fill('Napkin')
  await page.getByText('Embroidery', { exact: true }).click()
  await page.getByRole('button', { name: 'Create' }).click()
  await page.getByRole('link', { name: 'Create chart from picture' }).click()
  const file = page.getByLabel('Picture', { exact: true })
  await file.setInputFiles({ name: 'broken.png', mimeType: 'image/png', buffer: Buffer.from('not a picture') })
  await expect(page.getByRole('alert')).toContainText('could not be read')
  await file.setInputFiles(frog())
  await expect(rows(page)).toHaveValue('52')
  await expect(page.getByLabel('Project name')).toHaveCount(0)
  await page.getByRole('button', { name: 'Create chart' }).click()
  await page.getByRole('link', { name: 'Done' }).click()
  await expect(page.locator('.status')).toContainText('Row 1 · 0 / 60')
  expect((await storedCells(page)).chart.cellRatio).toBe(1)
})
