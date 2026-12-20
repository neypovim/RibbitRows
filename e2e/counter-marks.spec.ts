import { expect, test, type Page } from '@playwright/test'
import { checkLayout, resize } from './layout'
import { seed } from './seed'

const dialog = (page: Page) => page.getByRole('dialog')
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const inDialog = (page: Page, name: string) => dialog(page).getByRole('button', { name, exact: true })
const banner = (page: Page) => page.locator('.mark-banner')
const row = (page: Page) => page.locator('.counter.lime .counter-value')

async function addCounter(page: Page, fields: Record<string, string>) {
  await seed(page)
  await resize(page, 360, 640)
  await page.goto('#/project/a')
  await button(page, 'Додати лічильник').tap()
  for (const [label, value] of Object.entries(fields)) await dialog(page).getByLabel(label).fill(value)
  await inDialog(page, 'Зберегти').tap()
  await page.getByRole('link', { name: fields['Назва лічильника']!, exact: true }).tap()
  await expect(row(page)).toBeVisible()
}
/** Every so many rows. */
async function addRepeating(page: Page, text: string, every: string, to = '') {
  await button(page, 'Мітки').tap()
  await inDialog(page, 'Додати мітку').tap()
  await dialog(page).getByLabel('Що зробити').fill(text)
  await dialog(page).getByText('Повторювати', { exact: true }).tap()
  await dialog(page).getByLabel('Через скільки рядів повторювати').fill(every)
  await dialog(page).getByLabel('Останній').fill(to)
}

test('reminds in a counter without an end, however far it goes', async ({ page }, info) => {
  await addCounter(page, { 'Назва лічильника': 'Шарф', 'Який ряд вʼяжете зараз': '1199' })
  await addRepeating(page, 'Прибавка з обох боків, а потім перевірити ширину за викрійкою', '6')
  await expect(dialog(page).getByLabel('Останній')).toHaveAttribute('placeholder', 'без кінця')
  await expect(dialog(page)).toContainText('Ряди: 6, 12, 18, …')
  await expect(dialog(page)).not.toContainText('2000')
  for (const width of [320, 360, 412]) {
    await resize(page, width, 640)
    await checkLayout(page)
  }
  await resize(page, 360, 640)
  await inDialog(page, 'Зберегти').tap()
  await expect(dialog(page).getByRole('listitem')).toContainText('Ряди: 6, 12, 18, …')
  await inDialog(page, 'Закрити').tap()

  await expect(banner(page)).toHaveCount(0)
  const places = async () => {
    await page.waitForFunction(() => document.getAnimations().length === 0 && !document.querySelector('button:active'))
    return page.locator('.controls button, .counter').evaluateAll((all) => all.map((e) => JSON.stringify(e.getBoundingClientRect())))
  }
  const before = await places()
  await button(page, '+1 ряд').tap()
  await expect(row(page)).toHaveText('1200')
  await expect(banner(page).locator('p')).toContainText('Прибавка з обох боків')
  // Nothing moves under a finger that keeps tapping.
  expect(await places()).toEqual(before)

  // One line, and the whole text over the numbers. The buttons stay free.
  const whole = page.getByRole('group', { name: 'Нагадування' })
  for (const [width, height] of [[320, 568], [360, 640], [412, 915], [568, 320], [640, 280]] as const) {
    await resize(page, width, height)
    await button(page, 'Показати весь текст').tap()
    await expect(whole).toContainText('перевірити ширину за викрійкою')
    const gap = await page.evaluate(() => {
      const [text, controls] = ['.mark-full', '.controls'].map((s) => document.querySelector(s)!.getBoundingClientRect())
      return Math.max(controls!.top - text!.bottom, controls!.left - text!.right)
    })
    expect(gap).toBeGreaterThanOrEqual(0)
    await checkLayout(page)
    await page.screenshot({ path: info.outputPath(`whole-${width}x${height}.png`) })
    await whole.getByRole('button', { name: 'Згорнути' }).tap()
    await expect(whole).toHaveCount(0)
    await page.screenshot({ path: info.outputPath(`line-${width}x${height}.png`) })
  }
  await button(page, 'Закрити нагадування').tap()
  await expect(banner(page)).toHaveCount(0)
  // Kept in the counter.
  await page.reload()
  await expect(banner(page)).toHaveCount(1)
  await button(page, '+1 ряд').tap()
  await expect(banner(page)).toHaveCount(0)
  await button(page, 'Скасувати дію').tap()
  await expect(banner(page)).toHaveCount(1)
})

test('keeps to the last row that is known', async ({ page }) => {
  await addCounter(page, { 'Назва лічильника': 'Рукав', 'Усього рядів': '20', 'Який ряд вʼяжете зараз': '11' })
  await addRepeating(page, 'Прибавка', '6', '21')
  await expect(dialog(page).getByRole('alert')).toContainText('від 1 до 20')
  await dialog(page).getByLabel('Останній').fill('')
  await expect(dialog(page)).toContainText('Ряди: 6, 12, 18')
  await inDialog(page, 'Зберегти').tap()
  // A single one beyond the end, after the counter gets shorter.
  await inDialog(page, 'Додати мітку').tap()
  await dialog(page).getByLabel('Що зробити').fill('Закрити петлі')
  await dialog(page).getByLabel('Ряд', { exact: true }).fill('20')
  await inDialog(page, 'Зберегти').tap()
  await inDialog(page, 'Закрити').tap()
  await button(page, '+1 ряд').tap()
  await expect(banner(page).locator('p')).toHaveText('Ряд 12: Прибавка')
  await button(page, 'Налаштування лічильника').tap()
  await dialog(page).getByLabel('Усього рядів').fill('15')
  await inDialog(page, 'Зберегти').tap()
  await button(page, 'Мітки').tap()
  await expect(dialog(page).getByRole('listitem').nth(1)).toContainText('З ряду 20, після останнього ряду')
})
