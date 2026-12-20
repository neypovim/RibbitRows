import { readFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import { readCalculations } from './database'
import { checkLayout, resize } from './layout'

async function fill(page: Page, values: Record<string, string>) {
  for (const [label, value] of Object.entries(values)) await page.getByLabel(label, { exact: true }).fill(value)
}
async function tapAction(page: Page, name: string) {
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight))
  await page.locator('.calculator-actions').getByRole('button', { name, exact: true }).tap()
}
const drafts = (page: Page) => page.evaluate(() => Object.keys(localStorage).filter((key) => key.includes('draft')).length)
/** Without the ids of the pieces, which are new every time the calculator is opened. */
const standaloneInputs = (page: Page) => page.evaluate(() => localStorage.getItem('yarn-calculator')!.replace(/"id":"[^"]*"/g, ''))
const MARGIN = 'Запас, %'

test('saves, edits, copies, exports, deletes and imports calculations in Ukrainian without a connection', async ({ page, context }, info) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await resize(page, 360, 640)
  await page.goto('')
  await page.getByLabel('Language').selectOption('uk')
  await page.evaluate(async () => void (await navigator.serviceWorker.ready))
  await context.setOffline(true)
  await page.reload()

  // From the calculator to a new project.
  await page.goto('#/calculators/yarn')
  await fill(page, { 'Грамів у мотку': '50', 'Метрів у мотку': '100', 'Петель на 10 см': '20', 'Рядів на 10 см': '28' })
  await page.getByRole('button', { name: 'Додати деталь' }).tap()
  await fill(page, { 'Ширина, см': '50', 'Довжина, см': '60' })
  const standalone = await standaloneInputs(page)
  await tapAction(page, 'Зберегти в проєкт')
  const dialog = page.getByRole('dialog')
  // Without any projects there is only a new one.
  await dialog.getByLabel('Назва проєкту').fill('Плед')
  await dialog.getByRole('button', { name: 'Зберегти' }).tap()
  await expect(page.getByRole('heading', { name: 'Пряжа', exact: true, level: 1 })).toBeVisible()
  const project = page.getByRole('link', { name: 'Назад' })

  // Edited, with a break in between.
  await page.getByLabel(MARGIN).fill('25')
  await page.reload()
  await expect(page.getByText('Відновлено ваші незбережені зміни.')).toBeVisible()
  await tapAction(page, 'Зберегти')
  await expect(page.locator('.calculator-actions').getByRole('status')).toHaveText('Збережено.')
  await checkLayout(page)
  // The message does not cover the way back.
  await page.evaluate(() => scrollTo(0, 0))
  await project.tap({ timeout: 2000 })
  await expect(page.locator('.calculation')).toContainText('Мотків: 5 · 330–360 м · 165–180 г')

  // A second one, for the same project, and a copy of it with other inputs.
  await page.getByRole('link', { name: 'Розрахувати пряжу' }).tap()
  await expect(page.getByLabel(MARGIN)).toHaveValue('10')
  await tapAction(page, 'Зберегти в проєкт')
  await dialog.getByLabel('Назва розрахунку').fill('Кайма')
  await dialog.getByRole('button', { name: 'Зберегти' }).tap()
  await expect(page.getByRole('heading', { name: 'Кайма' })).toBeVisible()
  await page.getByLabel('Метрів у мотку').fill('200')
  await tapAction(page, 'Зберегти як копію')
  await dialog.getByRole('button', { name: 'Зберегти' }).tap()
  await expect(page.getByRole('heading', { name: 'Кайма (копія)' })).toBeVisible()
  expect(await drafts(page)).toBe(0)
  await project.tap()
  await expect(page.locator('.calculation > a')).toHaveText(['Пряжа', 'Кайма', 'Кайма (копія)'])
  await checkLayout(page)
  await page.screenshot({ path: info.outputPath('project.png'), fullPage: true })
  const address = page.url()
  const section = await page.locator('.calculation').allTextContents()
  const saved = await readCalculations(page)

  await page.getByRole('button', { name: 'Експортувати копію' }).tap()
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Зберегти файл' }).tap()
  const backup = { name: 'backup.json', mimeType: 'application/json', buffer: readFileSync(await (await download).path()) }

  // Taking the imported version drops what was changed after the export, saved or not.
  const border = page.locator('.calculation', { hasText: 'Кайма' }).first()
  await border.getByRole('link', { name: 'Відкрити' }).tap()
  await page.getByLabel(MARGIN).fill('40')
  await tapAction(page, 'Зберегти')
  await expect(page.locator('.calculator-actions').getByRole('status')).toHaveText('Збережено.')
  await page.getByLabel(MARGIN).fill('50')
  expect(await drafts(page)).toBe(1)
  await page.goto('#/')
  await page.locator('input[type=file]').setInputFiles(backup)
  await dialog.getByRole('button', { name: 'Взяти імпортовану' }).tap()
  await expect(dialog).toHaveCount(0)
  expect(await drafts(page)).toBe(0)
  expect(await readCalculations(page)).toEqual(saved)

  // Deleting the project takes everything along, and the backup brings it back.
  await page.goto(address)
  await border.getByRole('link', { name: 'Відкрити' }).tap()
  await expect(page.getByLabel(MARGIN)).toHaveValue('10')
  await page.getByLabel(MARGIN).fill('50')
  await page.goto(address)
  page.once('dialog', (d) => void d.accept())
  await page.getByRole('button', { name: 'Видалити' }).last().tap()
  await expect(page.getByRole('heading', { name: 'Проєкти' })).toBeVisible()
  await expect(page.locator('.project-card')).toHaveCount(0)
  expect(await drafts(page)).toBe(0)
  expect(await readCalculations(page)).toEqual([])
  await page.locator('input[type=file]').setInputFiles(backup)
  await expect(page.locator('.project-card')).toHaveCount(1)
  await page.goto(address)
  await expect(page.locator('.calculation')).toHaveText(section)

  // The calculator without a project never noticed.
  expect(await standaloneInputs(page)).toBe(standalone)
  expect(errors).toEqual([])
})
