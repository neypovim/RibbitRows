import { expect, test, type Page } from '@playwright/test'
import { generateChart } from '../test-support/chart'
import { seed } from './seed'

interface Stored { chartId: string; sourceKey: string; type: string; bytes: number; width: number }

const storedThumbnails = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<Stored[]>((resolve, reject) => {
        const open = indexedDB.open('ribbit-rows')
        open.onerror = () => reject(open.error)
        open.onsuccess = () => {
          const all = open.result.transaction('thumbnails').objectStore('thumbnails').getAll()
          all.onsuccess = () => {
            open.result.close()
            resolve(all.result.map(({ chartId, sourceKey, blob, width }) => ({ chartId, sourceKey, type: blob.type, bytes: blob.size, width })))
          }
        }
      }),
  )

/** Counts full image decodes, and object URLs that are still in use. */
const watch = (page: Page) =>
  page.addInitScript(() => {
    const counts = { decoded: 0, urls: new Set<string>() }
    Object.assign(window, { counts })
    const decode = window.createImageBitmap.bind(window) as (blob: Blob) => Promise<ImageBitmap>
    window.createImageBitmap = ((blob: Blob) => {
      counts.decoded++
      return decode(blob)
    }) as typeof window.createImageBitmap
    const create = URL.createObjectURL.bind(URL)
    const revoke = URL.revokeObjectURL.bind(URL)
    URL.createObjectURL = (blob: Blob) => {
      const url = create(blob)
      counts.urls.add(url)
      return url
    }
    URL.revokeObjectURL = (url) => {
      counts.urls.delete(url)
      revoke(url)
    }
  })
const counts = (page: Page) =>
  page.evaluate(() => {
    const { decoded, urls } = (window as unknown as { counts: { decoded: number; urls: Set<string> } }).counts
    return { decoded, urls: urls.size }
  })

test('makes thumbnails for existing charts once, and frees them', async ({ page }) => {
  await watch(page)
  await seed(page)
  const pictures = page.locator('.chart-picture')
  await expect(pictures).toHaveCount(3)
  await expect(page.locator('.knit')).toHaveCount(0)
  const stored = await storedThumbnails(page)
  expect(stored.map((s) => s.chartId).sort()).toEqual(['ca', 'cb', 'cc'])
  for (const s of stored) {
    expect(s).toMatchObject({ type: 'image/png', width: 480 })
    expect(s.bytes).toBeLessThan(400_000)
  }

  // Cropped to the grid: the white margin of the image is gone.
  const white = await pictures.first().evaluate((img: HTMLImageElement) => {
    const canvas = document.createElement('canvas')
    canvas.width = img.naturalWidth
    canvas.height = img.naturalHeight
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(img, 0, 0)
    const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height)
    let count = 0
    for (let i = 0; i < data.length; i += 4) if (data[i]! > 240 && data[i + 1]! > 240 && data[i + 2]! > 240) count++
    return count
  })
  expect(white).toBe(0)

  await page.reload()
  await expect(pictures).toHaveCount(3)
  expect(await counts(page)).toEqual({ decoded: 0, urls: 3 })
  await page.getByRole('link', { name: 'Frog sweater', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Схеми узорів' })).toBeVisible()
  expect((await counts(page)).urls).toBe(0)
})

test('follows a replaced image, and shows knitting without a chart', async ({ page }) => {
  await page.goto('')
  await page.getByLabel('Project name').fill('Hat')
  await page.getByRole('button', { name: 'Create' }).click()
  await page.getByRole('link', { name: 'Back' }).click()
  await expect(page.locator('.project-card .knit')).toBeVisible()

  await page.getByRole('link', { name: 'Hat' }).click()
  await page.getByRole('link', { name: 'Add pattern chart' }).click()
  await page.getByLabel('Chart image').setInputFiles({ name: 'Panel.png', mimeType: 'image/png', buffer: generateChart() })
  await page.getByRole('button', { name: 'Save' }).click()
  // Saved with the chart, before the list is opened.
  await expect.poll(async () => (await storedThumbnails(page)).length).toBe(1)
  const [first] = await storedThumbnails(page)

  // A photo gets a lossy thumbnail.
  await page.getByRole('link', { name: 'Grid settings' }).click()
  const jpeg = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 900
    canvas.height = 700
    canvas.getContext('2d')!.fillRect(0, 0, 900, 700)
    return canvas.toDataURL('image/jpeg').split(',')[1]!
  })
  await page.getByLabel('Replace the image').setInputFiles({ name: 'photo.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(jpeg, 'base64') })
  await expect(page.getByText('Grid settings and progress stay.')).toBeVisible()
  // A tilted grid is straightened on the way.
  await page.getByLabel('Move corners independently').check()
  await page.getByRole('button', { name: 'Top left: move right' }).click()
  await page.getByRole('button', { name: 'Save' }).click()
  await expect.poll(async () => (await storedThumbnails(page))[0]?.type).toBe('image/webp')
  const after = await storedThumbnails(page)
  expect(after).toHaveLength(1)
  expect(after[0]!.sourceKey).not.toBe(first!.sourceKey)

  await page.getByRole('link', { name: 'Back' }).click()
  await page.getByRole('link', { name: 'Back' }).click()
  await expect(page.locator('.chart-picture')).toBeVisible()

  // Not in the backup, but made again when it is imported.
  await page.getByRole('link', { name: 'Hat' }).click()
  await page.getByRole('button', { name: 'Export backup' }).click()
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Save file' }).click()
  const file = await (await download).path()
  page.on('dialog', (d) => void d.accept())
  await page.getByRole('button', { name: 'Delete' }).last().click()
  await expect(page.getByText('No projects yet.')).toBeVisible()
  expect(await storedThumbnails(page)).toEqual([])
  await page.locator('input[type=file]').setInputFiles({ name: 'hat.json', mimeType: 'application/json', buffer: (await import('node:fs')).readFileSync(file) })
  await expect(page.locator('.chart-picture')).toBeVisible()
  expect(await storedThumbnails(page)).toHaveLength(1)
})
