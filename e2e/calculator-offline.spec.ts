import { expect, test } from '@playwright/test'
import { checkLayout, resize } from './layout'

test('calculates mittens in Ukrainian on a small phone without a connection', async ({ page, context }, info) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await resize(page, 360, 640)
  await page.goto('')
  await page.getByLabel('Language').selectOption('uk')
  await page.evaluate(async () => void (await navigator.serviceWorker.ready))
  await context.setOffline(true)
  await page.reload()
  await page.getByRole('link', { name: 'Калькулятори' }).tap()
  await checkLayout(page)
  await page.getByRole('link', { name: 'Розрахунок пряжі та деталей' }).tap()

  const fill = async (values: Record<string, string>) => {
    for (const [label, value] of Object.entries(values)) await page.getByLabel(label, { exact: true }).fill(value)
  }
  await fill({ 'Грамів у мотку': '50', 'Метрів у мотку': '100', 'Петель на 10 см': '20', 'Рядів на 10 см': '28' })
  await fill({ 'Ширина зразка, см': '12,5', 'Висота зразка, см': '10', 'Вага зразка, г': '7' })
  await page.getByRole('button', { name: 'Рукавиці' }).tap()
  await fill({ 'Висота манжета': '5', 'Довжина звуженого кінця': '4,5', 'Обхват великого пальця': '7', 'Довжина великого пальця': '5,5' })
  await checkLayout(page)
  await page.getByRole('button', { name: 'Додати ці деталі' }).tap()
  await fill({ 'Петель резинки на 10 см': '24', 'Рядів резинки на 10 см': '30' })

  // 7 g / 125 cm2 = 0.056 g/cm2, and 0.01 g in a stitch. For two mittens, 19 cm around and 16.5 cm long:
  // cuffs 190 cm2 x 7.2 = 1368 stitches = 13.68 g. Hands 456, tips 85.5 and thumbs 77 cm2 = 618.5 cm2 = 34.636 g.
  // 48.316 g = 96.6 m. With 10%: 53.1 g, so 2 skeins.
  const total = page.locator('.results').getByRole('group', { name: 'За вашим зразком' })
  await expect(total).toContainText('Мотків: 2')
  await expect(total).toContainText('97 м, 48 г')
  await expect(page.getByText('Приблизна оцінка')).toHaveCount(0)
  await page.locator('.piece summary', { hasText: 'Кінчик' }).tap()
  await page.locator('.piece', { hasText: 'Кінчик' }).getByLabel('Візерунок').selectOption('cables')
  await expect(page.getByLabel('Витрата порівняно з гладдю, разів')).toHaveValue('1,25')
  await checkLayout(page)
  await page.screenshot({ path: info.outputPath('calc-uk.png'), fullPage: true })

  const before = await total.textContent()
  await page.reload()
  await expect(total).toHaveText(before!)
  await page.locator('.result-bar').tap()
  await expect(total).toBeInViewport()
  await page.getByRole('link', { name: 'Назад' }).tap()
  await page.getByRole('link', { name: 'Назад' }).tap()
  await expect(page.getByRole('heading', { name: 'Проєкти' })).toBeVisible()
  await checkLayout(page)
  await page.screenshot({ path: info.outputPath('calc-uk-home.png') })
  expect(errors).toEqual([])
})
