import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import { frogPng } from '../test-support/cells'
import { checkLayout, resize } from './layout'

test('makes, edits, tracks and backs up a chart from a picture without a connection', async ({ page, context }, info) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await resize(page, 360, 640)
  await page.goto('')
  await page.getByLabel('Language').selectOption('uk')
  await page.evaluate(async () => void (await navigator.serviceWorker.ready))
  await context.setOffline(true)
  await page.reload()
  await checkLayout(page)
  await page.screenshot({ path: info.outputPath('offline-home.png') })

  // The worker comes from the cache, too.
  await page.getByRole('link', { name: 'Створити схему з картинки' }).tap()
  await page.getByLabel('Картинка', { exact: true }).setInputFiles({ name: 'Жабка.png', mimeType: 'image/png', buffer: frogPng() })
  await page.getByLabel('Залишити тло порожнім').check()
  await expect(page.locator('.adjuster').getByRole('status')).toHaveText('Використано кольорів: 5')
  await page.getByLabel('Назва проєкту').fill('Светр')
  await checkLayout(page)
  await page.screenshot({ path: info.outputPath('offline-create.png') })
  await page.getByRole('button', { name: 'Створити схему' }).tap()

  // The most used color is the green of the frog. Filling the empty corner adds to it.
  const green = page.locator('.legend').getByRole('button', { name: 'Колір 1,' })
  const before = await green.textContent()
  await checkLayout(page)
  await expect(page.locator('.editor-hint')).toHaveText('Оберіть «Малювати», щоб змінювати клітинки')
  // In one line, even here.
  expect((await page.locator('.editor-hint').boundingBox())!.height).toBeLessThan(32)
  await page.screenshot({ path: info.outputPath('offline-editor.png') })
  await green.tap()
  await page.getByRole('button', { name: 'Залити ділянку' }).tap()
  const canvas = page.locator('.zoom-canvas')
  const { width, height } = (await canvas.boundingBox())!
  // 60 stitches x 73 rows with 1.4:1 cells, and a margin of 20.
  const scale = Math.min((width - 40) / 84, (height - 40) / 73)
  await canvas.tap({ position: { x: (width - 84 * scale) / 2 + 3, y: (height - 73 * scale) / 2 + 3 } })
  await expect(green).not.toHaveText(before!)
  const after = (await green.textContent())!
  await expect(page.getByRole('status')).toContainText('збережено')

  await page.getByRole('link', { name: 'Готово' }).tap()
  const status = page.locator('.status')
  await expect(status).toContainText('Ряд 1 · петлі: 0 / 60')
  await page.getByRole('button', { name: 'Закрити ряд' }).tap()
  await page.getByRole('button', { name: '+1 петля' }).tap()
  await expect(status).toContainText('Ряд 2 · петлі: 1 / 60')

  await page.getByRole('link', { name: 'Назад' }).tap()
  await checkLayout(page)
  await page.getByRole('button', { name: 'Експортувати копію' }).tap()
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Зберегти файл' }).tap()
  const buffer = readFileSync(await (await download).path())
  page.on('dialog', (d) => void d.accept())
  await page.getByRole('button', { name: 'Видалити' }).last().tap()
  await expect(page.getByText('Проєктів ще немає')).toBeVisible()
  await page.locator('input[type=file]').setInputFiles({ name: 'copy.json', mimeType: 'application/json', buffer })
  await expect(page.locator('.chart-picture')).toBeVisible()

  // Everything is back: progress, cells and colors.
  await page.getByRole('link', { name: 'Светр' }).click()
  await page.getByRole('link', { name: 'Відкрити' }).tap()
  await expect(status).toContainText('Ряд 2 · петлі: 1 / 60')
  await page.getByRole('link', { name: 'Назад' }).tap()
  await page.getByRole('link', { name: 'Редагувати клітинки' }).tap()
  await expect(green).toHaveText(after)
  expect(errors).toEqual([])
})
