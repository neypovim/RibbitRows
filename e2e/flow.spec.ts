import { expect, test, type Page } from '@playwright/test'
import { GRID, generateChart } from '../test-support/chart'

const png = (name: string, buffer: Buffer) => ({ name, mimeType: 'image/png', buffer })

async function createChart(page: Page) {
  await page.goto('')
  await page.getByLabel('Project name').fill('Frog sweater')
  await page.getByRole('button', { name: 'Create' }).click()
  await page.getByRole('link', { name: 'Add pattern chart' }).click()
  await page.getByLabel('Chart image').setInputFiles(png('Panel.png', generateChart()))
  await expect(page.getByText('2,176 × 2,284').or(page.getByText('2176 × 2284'))).toBeVisible()
  await page.getByLabel('Stitches', { exact: true }).fill('72')
  await page.getByLabel('Rows', { exact: true }).fill('106')
  await page.getByLabel('Garment rows before chart row 1').fill('62')
  await page.getByLabel('Garment stitches before chart stitch 1').fill('11')
}

test('track, undo, back up and restore a chart', async ({ page }, info) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await createChart(page)

  // Dragging the top-left handle must change the crop that is stored.
  const crop = page.getByRole('img', { name: 'Chart image with crop handles.' })
  await crop.scrollIntoViewIfNeeded()
  const box = (await crop.boundingBox())!
  const scale = Math.min((box.width - 40) / 2176, (box.height - 40) / 2284)
  const at = (x: number, y: number) => ({
    x: box.x + (box.width - 2176 * scale) / 2 + x * 2176 * scale,
    y: box.y + (box.height - 2284 * scale) / 2 + y * 2284 * scale,
  })
  for (const [from, to] of [[at(0.05, 0.05), at(GRID.left, GRID.top)], [at(0.95, 0.95), at(GRID.right, GRID.bottom)]] as const) {
    await page.mouse.move(from.x, from.y)
    await page.mouse.down()
    await page.mouse.move(to.x, to.y, { steps: 4 })
    await page.mouse.up()
  }
  await page.screenshot({ path: info.outputPath('grid-fit.png'), fullPage: true })
  await page.getByRole('button', { name: 'Save' }).click()

  const status = page.locator('.status')
  await expect(status).toContainText('← Row 1 · 0 / 72 stitches')
  await expect(status).toContainText('Next: stitch 1 (garment 12) · garment row 63')

  await expect(page.getByRole('button', { name: 'Undo' })).toBeDisabled()
  await page.getByRole('button', { name: '+1 stitch' }).click()
  await expect(page.getByRole('button', { name: 'Undo' })).toBeEnabled()
  for (let i = 0; i < 2; i++) await page.getByRole('button', { name: '+1 stitch' }).click()
  await expect(status).toContainText('Row 1 · 3 / 72')
  await page.getByRole('button', { name: '−1 stitch' }).click()
  await page.getByRole('button', { name: 'Finish row' }).click()
  await expect(status).toContainText('→ Row 2 · 0 / 72 stitches')
  await expect(status).toContainText('Next: stitch 72')

  for (const name of ['+1 stitch', '−1 stitch', 'Finish row']) {
    const size = (await page.getByRole('button', { name }).boundingBox())!
    expect(size.height).toBeGreaterThanOrEqual(64)
    expect(size.width).toBeGreaterThanOrEqual(88)
  }

  // The current stitch is centred, so a tap there works exactly one stitch.
  await page.getByRole('button', { name: 'Current stitch' }).click()
  const canvas = page.getByRole('img', { name: /Tap a cell/ })
  const area = (await canvas.boundingBox())!
  const middle = { x: area.width / 2, y: area.height / 2 }
  await page.screenshot({ path: info.outputPath('tracker.png') })
  await canvas.tap({ position: middle })
  await expect(status).toContainText('Row 2 · 1 / 72')

  // A drag pans and must not move the position.
  await page.mouse.move(area.x + middle.x, area.y + middle.y)
  await page.mouse.down()
  await page.mouse.move(area.x + middle.x - 80, area.y + middle.y - 60, { steps: 5 })
  await page.mouse.up()
  await expect(status).toContainText('Row 2 · 1 / 72')

  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(status).toContainText('Row 2 · 0 / 72')
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(status).toContainText('Row 1 · 2 / 72')

  await page.reload()
  await expect(status).toContainText('Row 1 · 2 / 72')

  await page.getByRole('link', { name: 'Back' }).click()
  await page.getByRole('button', { name: 'Export backup' }).click()
  await expect(page.getByText(/File size: \d+ kB/)).toBeVisible()
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Save file' }).click()
  const file = info.outputPath('backup.json')
  await (await download).saveAs(file)

  page.on('dialog', (d) => void d.accept())
  await page.getByRole('button', { name: 'Delete' }).last().click()
  await expect(page.getByText('No projects yet.')).toBeVisible()

  const chooser = page.locator('input[type=file]')
  await chooser.setInputFiles(file)
  await expect(page.getByText('Imported “Frog sweater”.')).toBeVisible()
  await chooser.setInputFiles(file)
  await expect(page.getByText('This backup matches the project')).toBeVisible()
  await page.getByRole('link', { name: 'Frog sweater' }).click()
  await page.getByRole('link', { name: 'Open' }).click()
  await expect(status).toContainText('Row 1 · 2 / 72')
  expect(errors).toEqual([])
})

test('replaces a chart image and keeps settings, progress and undo', async ({ page }, info) => {
  await createChart(page)
  await page.getByRole('button', { name: 'Save' }).click()
  const status = page.locator('.status')
  await page.getByRole('button', { name: 'Finish row' }).click()
  await page.getByRole('button', { name: '+1 stitch' }).click()
  await expect(status).toContainText('Row 2 · 1 / 72')
  await page.getByRole('link', { name: 'Back' }).click()
  await page.getByRole('link', { name: 'Grid settings' }).click()

  // An unreadable file leaves the current image in place.
  const input = page.getByLabel('Replace the image')
  await input.setInputFiles(png('broken.png', Buffer.from('not an image')))
  await expect(page.getByText('This image could not be read.')).toBeVisible()
  await expect(page.getByRole('img', { name: 'Chart image with crop handles.' })).toBeVisible()

  await input.setInputFiles(png('new.png', generateChart([0xf0c0d0, 0xffffff])))
  await expect(page.getByText('Grid settings and progress stay.')).toBeVisible()
  await expect(page.getByLabel('Stitches', { exact: true })).toHaveValue('72')
  await expect(page.getByLabel('Chart name')).toHaveValue('Panel')
  await page.screenshot({ path: info.outputPath('replace.png'), fullPage: true })
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(status).toContainText('Row 2 · 1 / 72')
  await page.screenshot({ path: info.outputPath('replaced.png') })
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(status).toContainText('Row 2 · 0 / 72')
})

test('offers three ways to resolve an import conflict', async ({ page }, info) => {
  await createChart(page)
  await page.getByRole('button', { name: 'Save' }).click()
  const status = page.locator('.status')
  await page.getByRole('button', { name: 'Finish row' }).click()
  await expect(status).toContainText('Row 2 · 0 / 72')
  await page.getByRole('link', { name: 'Back' }).click()
  await page.getByRole('button', { name: 'Export backup' }).click()
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Save file' }).click()
  const file = info.outputPath('backup.json')
  await (await download).saveAs(file)

  await page.getByRole('link', { name: 'Open' }).click()
  await page.getByRole('button', { name: 'Finish row' }).click()
  await expect(status).toContainText('Row 3 · 0 / 72')
  await page.getByRole('link', { name: 'Back' }).click()
  await page.getByRole('link', { name: 'Back' }).click()

  const chooser = page.locator('input[type=file]')
  const dialog = page.getByRole('dialog')
  const open = async () => {
    await chooser.setInputFiles(file)
    await expect(dialog).toBeVisible()
  }

  await open()
  await expect(dialog.locator('.version').first()).toContainText('Newer')
  await expect(dialog.locator('.version').first()).toContainText('Completed rows: 2')
  await expect(dialog.locator('.version').last()).toContainText('Completed rows: 1')
  // The dialog has its own look, not that of the header it is opened from.
  const size = (selector: string) => dialog.locator(selector).evaluate((e) => parseFloat(getComputedStyle(e).fontSize))
  expect(await size('h2')).toBeLessThan(24)
  expect(await dialog.locator('.muted').evaluate((e) => getComputedStyle(e).color)).toBe('rgb(76, 93, 79)')
  await page.screenshot({ path: info.outputPath('conflict.png') })
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(page.getByText('Your version was kept.')).toBeVisible()

  await open()
  await dialog.getByRole('button', { name: 'Keep both' }).click()
  await expect(page.getByRole('link', { name: 'Frog sweater (imported)' })).toBeVisible()

  await open()
  await dialog.getByRole('button', { name: 'Take imported' }).click()
  await expect(dialog).toBeHidden()
  await page.getByRole('link', { name: 'Frog sweater', exact: true }).click()
  await page.getByRole('link', { name: 'Open' }).click()
  await expect(status).toContainText('Row 2 · 0 / 72')
  await expect(page.getByRole('button', { name: 'Undo' })).toBeDisabled()
})

test('switches language and remembers it', async ({ page }) => {
  await page.goto('')
  await page.getByLabel('Language').selectOption('uk')
  await expect(page.getByRole('heading', { name: 'Проєкти' })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Проєкти' })).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('lang', 'uk')
})

test('large photos are compressed, large charts stay lossless', async ({ page }) => {
  await page.goto('')
  await page.getByLabel('Project name').fill('Photos')
  await page.getByRole('button', { name: 'Create' }).click()
  await page.getByRole('link', { name: 'Add pattern chart' }).click()
  // A noisy 5000 x 3000 image: the worst case for compression.
  const base64 = await page.evaluate(async () => {
    const canvas = document.createElement('canvas')
    canvas.width = 5000
    canvas.height = 3000
    const ctx = canvas.getContext('2d')!
    const data = ctx.createImageData(5000, 3000)
    for (let i = 0; i < data.data.length; i++) data.data[i] = i % 4 === 3 ? 255 : (i * 7919) % 251
    ctx.putImageData(data, 0, 0)
    return canvas.toDataURL('image/jpeg', 0.95).split(',')[1]!
  })
  await page.getByLabel('Chart image').setInputFiles({ name: 'photo.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(base64, 'base64') })
  await expect(page.getByLabel('Image type')).toHaveValue('photo')
  const size = page.getByText(/Stored size/)
  await expect(size).toBeVisible({ timeout: 20_000 })
  const [, amount, unit] = /([\d.]+) (kB|MB)/.exec(await size.innerText())!
  expect(Number(amount) * (unit === 'MB' ? 1e6 : 1e3)).toBeLessThanOrEqual(3_000_000)
  await page.getByLabel('Image type').selectOption('chart')
  await expect(page.getByText('4096 × 2458')).toBeVisible({ timeout: 20_000 })
})
