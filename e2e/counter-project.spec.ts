import { expect, test, type Page } from '@playwright/test'
import { allText, PHONES, putRow, rowNumber, seedCalculation } from './counted'
import { checkLayout, resize } from './layout'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const card = (page: Page, name: string) => page.locator('.project-card', { hasText: name })

async function addCounter(page: Page, project: string, name: string, rows = '', row = '1') {
  await page.goto(`#/project/${project}`)
  await button(page, 'Додати лічильник').tap()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Назва лічильника').fill(name)
  await dialog.getByLabel('Усього рядів').fill(rows)
  await dialog.getByLabel('Який ряд вʼяжете зараз').fill(row)
  await dialog.getByRole('button', { name: 'Зберегти' }).tap()
  await expect(dialog).toHaveCount(0)
}

test('shows a project that only has counters', async ({ page }) => {
  await seedCalculation(page)
  await expect(page.getByText('Схем узорів ще немає.')).toBeVisible()
  await page.goto('#/')
  await expect(card(page, 'Светр')).toContainText('Схем узорів ще немає.')
  await expect(card(page, 'Светр').locator('.percent')).toHaveCount(0)

  // Without an end, there is a row but no percentage.
  await addCounter(page, 's', 'Шарф', '', '12')
  await expect(page.getByText('Схем узорів ще немає.')).toHaveCount(0)
  await page.goto('#/')
  await expect(card(page, 'Светр')).toContainText('Шарф: Ряд 12')
  await expect(card(page, 'Светр')).not.toContainText('Схем узорів')
  await expect(card(page, 'Светр').locator('.percent, .progress-frog')).toHaveCount(0)

  await page.goto('#/project/s')
  await button(page, 'Почати лічильник: Рукав 1').tap()
  await expect(rowNumber(page)).toHaveText('1')
  await putRow(page, 'Рукав 1', 30)
  await page.goto('#/')
  // 29 of 116 rows. The scarf has no number to compare with.
  await expect(card(page, 'Светр').locator('.percent')).toHaveText('25%')

  // The only one is finished, and gone on with nothing else.
  await page.goto('#/project/s')
  page.on('dialog', (d) => void d.accept())
  await page.locator('article.card', { has: page.getByRole('link', { name: 'Шарф', exact: true }) }).getByRole('button', { name: 'Видалити' }).tap()
  await expect(page.getByRole('link', { name: 'Шарф', exact: true })).toHaveCount(0)
  await page.goto('#/')
  await expect(card(page, 'Светр')).toContainText('Рукав 1: Ряд 30 з 116')
  expect(await allText(page, '.project-card:has-text("Рукав 1")')).not.toMatch(/пет[ле]/i)
  await putRow(page, 'Рукав 1', 117)
  await expect(card(page, 'Светр')).toContainText('Усі ряди завершено!')
  await expect(card(page, 'Светр').locator('.percent svg')).toBeVisible()
})

test('weighs charts and counters by their rows', async ({ page }) => {
  await seedCalculation(page)
  await page.goto('#/')
  const frog = card(page, 'Frog sweater')
  await expect(frog.locator('.percent')).toHaveText('37%')
  // 40 of 106 rows and a bit, and 50 of 100.
  await addCounter(page, 'a', 'Рукав', '100', '51')
  await page.goto('#/')
  await expect(frog.locator('.percent')).toHaveText('43%')
  await expect(frog).toContainText('Ряд 41 з 106 · петля 12')
  await expect(frog.locator('.chart-picture')).toBeVisible()
})

for (const language of ['uk', 'en'] as const)
  test(`fits the project cards on phones in ${language}`, async ({ page }, info) => {
    await seedCalculation(page)
    await addCounter(page, 's', 'Лівий рукав светра з дуже довгою назвою, яка не вміщується', '1888', '1088')
    await page.goto('#/')
    await page.evaluate((l) => localStorage.setItem('ribbit-rows.language', l), language)
    await page.reload()
    await expect(card(page, 'Светр')).toContainText(language === 'uk' ? 'Ряд 1088 з 1888' : 'Row 1088 of 1888')
    for (const [width, height] of PHONES) {
      await resize(page, width, height)
      await checkLayout(page)
      const cut = await card(page, 'Светр').evaluate((e) => [...e.querySelectorAll('.project-body *')].filter((x) => x.getBoundingClientRect().right > e.getBoundingClientRect().right).map((x) => x.textContent))
      expect(cut, `${width}`).toEqual([])
      await card(page, 'Светр').screenshot({ path: info.outputPath(`card-${width}x${height}.png`) })
    }
  })
