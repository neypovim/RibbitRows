import { readFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import { FROG, FROG_PALETTE, frogCell, frogData } from '../test-support/cells'
import { checkLayout } from './layout'

async function seedFrog(page: Page) {
  await page.goto('')
  await expect(page.getByText('No projects yet.')).toBeVisible()
  await page.evaluate(
    async ({ grid, palette, data }) => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const open = indexedDB.open('ribbit-rows')
        open.onsuccess = () => resolve(open.result)
        open.onerror = () => reject(open.error)
      })
      const tx = db.transaction(['projects', 'charts', 'cells', 'progress', 'localState'], 'readwrite')
      const now = Date.now()
      tx.objectStore('projects').add({ id: 'p', name: 'Frog', craft: 'knitting', createdAt: now, updatedAt: now })
      tx.objectStore('localState').add({ projectId: 'p', lastExportedAt: now, reminderSnoozedUntil: 0 })
      tx.objectStore('charts').add({
        ...grid, source: 'cells', id: 'c', projectId: 'p', cellsRevision: 'r1', name: 'Front', order: 0,
        firstRowEdge: 'bottom', stitchNumberingSide: 'right', firstRowDirection: 'rtl', alternating: true, rowOffset: 0, stitchOffset: 0,
      })
      tx.objectStore('cells').add({ chartId: 'c', projectId: 'p', palette, data: Uint8Array.from(data) })
      tx.objectStore('progress').add({ chartId: 'c', kind: 'rows', completedRows: [1, 2, 3], currentRow: 4, stitchesDone: 5 })
      await new Promise((resolve, reject) => {
        tx.oncomplete = resolve
        tx.onerror = () => reject(tx.error)
      })
      db.close()
    },
    { grid: FROG, palette: FROG_PALETTE, data: frogData() },
  )
  await page.reload()
}

const canvas = (page: Page) => page.locator('.zoom-canvas')

/** Where a cell is after "Whole chart": beside the row numbers, below the stitch numbers, with a margin of 20. */
async function cellPosition(page: Page, column: number, line: number, at = 0.5) {
  const { width, height } = (await canvas(page).boundingBox())!
  const scale = Math.min((width - 54 - 40) / (FROG.stitches * FROG.cellRatio), (height - 28 - 40) / FROG.rows)
  const w = scale * FROG.cellRatio
  return {
    x: (width - 54 - w * FROG.stitches) / 2 + (column + at) * w,
    y: 28 + (height - 28 - scale * FROG.rows) / 2 + (line + at) * scale,
  }
}

/** One cell of every color, and an empty one, all away from the worked rows. */
const samples = [0, 1, 2, 3, 4, 5].map((n) => {
  for (let line = 1; line < FROG.rows - 6; line++)
    for (let column = 1; column < FROG.stitches - 1; column++)
      if ([0, 1].every((d) => frogCell(column + d, line) === n)) return { column, line, color: FROG_PALETTE[n - 1]?.color ?? '#e6e9e0' }
  throw new Error(`No cell with color ${n}`)
})

async function checkColours(page: Page) {
  await page.getByRole('button', { name: 'Whole chart' }).click()
  for (const { column, line, color } of samples) {
    const p = await cellPosition(page, column, line, 0.35)
    const pixel = () =>
      canvas(page).evaluate((c: HTMLCanvasElement, { x, y }) => {
        const ratio = c.width / c.clientWidth
        const [r, g, b] = c.getContext('2d')!.getImageData(Math.round(x * ratio), Math.round(y * ratio), 1, 1).data
        return `#${[r, g, b].map((n) => n!.toString(16).padStart(2, '0')).join('')}`
      }, p)
    await expect.poll(pixel, `cell ${column}, ${line}`).toBe(color)
  }
}

test('tracks a chart made of cells', async ({ page }, info) => {
  await seedFrog(page)
  // The card shows the cells, without any image.
  const picture = page.locator('.chart-picture')
  await expect(picture).toBeVisible()
  expect(await picture.evaluate((i: HTMLImageElement) => [i.naturalWidth, i.naturalHeight])).toEqual([480, 419])
  await expect(page.locator('.chart-done')).toHaveCount(1)
  await page.screenshot({ path: info.outputPath('cells-card.png') })

  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('#/chart/c')
  const status = page.locator('.status')
  await expect(status).toContainText('Row 4 · 5 / 36')
  await page.screenshot({ path: info.outputPath('cells-start.png') })
  await checkColours(page)
  await page.screenshot({ path: info.outputPath('cells-whole.png') })

  // Taps find the right cell. Row 20 is worked from left to right, so stitch 10 is its 27th.
  await canvas(page).tap({ position: await cellPosition(page, FROG.stitches - 10, FROG.rows - 20) })
  await expect(status).toContainText('Row 20 · 27 / 36')
  await page.getByRole('button', { name: '+1 stitch' }).tap()
  await expect(status).toContainText('Row 20 · 28 / 36')
  await page.getByRole('button', { name: 'Finish row' }).tap()
  await expect(status).toContainText('Row 21 · 0 / 36')
  await page.getByRole('button', { name: 'Undo' }).tap()
  await page.getByRole('button', { name: 'Undo' }).tap()
  await page.getByRole('button', { name: 'Undo' }).tap()
  await expect(status).toContainText('Row 4 · 5 / 36')

  for (const [width, height] of [[1280, 828], [844, 390], [360, 640]] as const) {
    await page.setViewportSize({ width, height })
    await checkLayout(page)
    await checkColours(page)
    await page.getByRole('button', { name: 'Current stitch' }).click()
    await page.screenshot({ path: info.outputPath(`cells-${width}.png`) })
  }
})

test('changes the numbering of a chart made of cells, and keeps it in a backup', async ({ page }) => {
  await seedFrog(page)
  await page.goto('#/chart/c/grid')
  await expect(page.getByText('Grid: 36 stitches × 44 rows')).toBeVisible()
  await expect(page.locator('input[type=file]')).toHaveCount(0)
  await checkLayout(page)
  await page.getByLabel('Chart name').fill('Back')
  await page.getByLabel('Garment rows before chart row 1').fill('60')
  await page.getByRole('button', { name: 'Save' }).click()
  const status = page.locator('.status')
  await expect(status).toContainText('Row 4 · 5 / 36')
  await expect(status).toContainText('garment row 64')
  await checkColours(page)

  await page.goto('#/project/p')
  await page.getByRole('button', { name: 'Export backup' }).click()
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Save file' }).click()
  const buffer = readFileSync(await (await download).path())
  page.on('dialog', (d) => void d.accept())
  await page.getByRole('button', { name: 'Delete' }).last().click()
  await expect(page.getByText('No projects yet.')).toBeVisible()
  await page.locator('input[type=file]').setInputFiles({ name: 'frog.json', mimeType: 'application/json', buffer })
  await expect(page.locator('.chart-picture')).toBeVisible()
  await page.goto('#/chart/c')
  await expect(status).toContainText('Row 4 · 5 / 36')
  await checkColours(page)
})
