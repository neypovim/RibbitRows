import { expect, test, type Page } from '@playwright/test'
import { checkLayout, resize } from './layout'
import { seed } from './seed'

/** What a newer version of the app does in another tab, or did before this one was opened. */
const upgrade = (page: Page) =>
  page.evaluate(async () => {
    await new Promise<void>((resolve, reject) => {
      const open = indexedDB.open('ribbit-rows', 990)
      open.onupgradeneeded = () => open.result.createObjectStore('later')
      open.onsuccess = () => {
        open.result.close()
        resolve()
      }
      open.onerror = () => reject(open.error)
    })
  })

test('only asks to be updated once a newer version has upgraded the database', async ({ page, context }, info) => {
  await resize(page, 360, 640)
  await seed(page)
  await page.getByLabel('Мова').selectOption('en')
  await page.locator('.project-card').first().click()
  const exportButton = page.getByRole('button', { name: 'Export backup' })
  await expect(exportButton).toBeVisible()

  // In another tab, while this one is open.
  const other = await context.newPage()
  await other.goto('manifest.webmanifest')
  await upgrade(other)
  const title = page.getByRole('heading', { name: 'Update the app', exact: true })
  await expect(title).toBeVisible()
  await expect(exportButton).toHaveCount(0)
  await page.evaluate(() => (location.hash = '#/'))
  await page.reload()
  await expect(title).toBeVisible()
  await expect(page.getByText('nothing can be changed or exported')).toBeVisible()
  await expect(page.locator('.project-card, input, select')).toHaveCount(0)

  for (const language of ['en', 'uk'] as const) {
    await page.evaluate((l) => localStorage.setItem('ribbit-rows.language', l), language)
    await page.reload()
    await expect(page.getByRole('heading', { name: language === 'en' ? 'Update the app' : 'Оновіть застосунок' })).toBeVisible()
    for (const [width, height] of [[320, 568], [360, 640], [740, 360]] as const) {
      await resize(page, width, height)
      await checkLayout(page)
      await expect(page.getByRole('button')).toBeInViewport({ ratio: 1 })
      await page.screenshot({ path: info.outputPath(`${language}-${width}.png`) })
    }
  }

  // There is nothing newer here, and it says so.
  await page.evaluate(async () => void (await navigator.serviceWorker.ready))
  await page.getByRole('button', { name: 'Оновити зараз' }).tap()
  await expect(page.getByText('Не вдалося завантажити нову версію.')).toBeVisible()
})
