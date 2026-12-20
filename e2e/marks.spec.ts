import { expect, test, type Page } from '@playwright/test'
import { checkLayout, resize } from './layout'
import { seed } from './seed'

const dialog = (page: Page) => page.getByRole('dialog')
const button = (page: Page, name: string) => dialog(page).getByRole('button', { name, exact: true })
const list = (page: Page) => dialog(page).getByRole('listitem')

/** A chart of 106 rows, with row 41 as the current one. */
async function open(page: Page, width = 360, height = 640) {
  await seed(page)
  await resize(page, width, height)
  await page.goto('#/chart/ca')
  await expect(page.locator('.counter.lime')).toContainText('41')
}

async function addOnce(page: Page, text: string, row: number) {
  await button(page, 'Додати позначку').tap()
  await dialog(page).getByLabel('Що зробити').fill(text)
  await dialog(page).getByLabel('Ряд', { exact: true }).fill(String(row))
  await button(page, 'Зберегти').tap()
}

test('adds, changes and deletes marks on a small phone', async ({ page }, info) => {
  await open(page)
  await checkLayout(page)
  await page.getByRole('button', { name: 'Позначки' }).tap()
  await expect(dialog(page)).toContainText('Позначок ще немає')

  // Once, in the current row unless another one is typed.
  await button(page, 'Додати позначку').tap()
  const row = dialog(page).getByLabel('Ряд', { exact: true })
  await expect(row).toHaveValue('41')
  await expect(button(page, 'Зберегти')).toBeDisabled()
  await dialog(page).getByLabel('Що зробити').fill('Почати зменшення')
  await row.fill('107')
  await expect(dialog(page).getByRole('alert')).toContainText('від 1 до 106')
  await expect(button(page, 'Зберегти')).toBeDisabled()
  await row.fill('46')
  await checkLayout(page)
  await page.screenshot({ path: info.outputPath('once.png') })
  await button(page, 'Зберегти').tap()
  await expect(list(page)).toHaveText(/Почати зменшення.*Ряди: 46/)

  // Every 6 rows, then only in a part of the chart.
  await button(page, 'Додати позначку').tap()
  await dialog(page).getByLabel('Що зробити').fill('Прибавка')
  await dialog(page).getByText('Повторювати', { exact: true }).tap()
  await dialog(page).getByLabel('Через скільки рядів повторювати').fill('6')
  await expect(dialog(page)).toContainText('Ряди: 6, 12, 18, …, 102')
  await dialog(page).getByLabel('Перший ряд').fill('20')
  await dialog(page).getByLabel('Останній').fill('19')
  await expect(dialog(page).getByRole('alert')).toBeVisible()
  await dialog(page).getByLabel('Останній').fill('32')
  await expect(dialog(page)).toContainText('Ряди: 20, 26, 32')
  await checkLayout(page)
  await page.screenshot({ path: info.outputPath('repeating.png') })
  await button(page, 'Зберегти').tap()
  await expect(list(page)).toHaveText([/Прибавка/, /Почати зменшення/])
  await checkLayout(page)
  await page.screenshot({ path: info.outputPath('list.png') })

  // Escape leaves the form, but not the dialog.
  await button(page, 'Змінити: Прибавка').tap()
  await expect(dialog(page).getByLabel('Перший ряд')).toHaveValue('20')
  await page.keyboard.press('Escape')
  await button(page, 'Змінити: Прибавка').tap()
  await dialog(page).getByLabel('Останній').fill('')
  await button(page, 'Зберегти').tap()
  await expect(list(page).first()).toContainText('Ряди: 20, 26, 32, …, 104')

  await button(page, 'Видалити: Прибавка').tap()
  await expect(list(page)).toHaveCount(1)
  await checkLayout(page)
  await button(page, 'Скасувати дію').tap()
  await expect(list(page)).toHaveCount(2)
  await button(page, 'Видалити: Почати зменшення').tap()
  await expect(list(page)).toHaveCount(1)
  await button(page, 'Закрити').tap()
  await expect(dialog(page)).toHaveCount(0)

  await page.reload()
  await page.getByRole('button', { name: 'Позначки' }).tap()
  await expect(list(page)).toHaveText(/Прибавка.*Ряди: 20, 26, 32, …, 104/)
})

test('lists many long marks without leaving the screen', async ({ page }) => {
  await open(page, 320, 568)
  await page.getByRole('button', { name: 'Позначки' }).tap()
  for (const row of [50, 60, 70]) await addOnce(page, `${'Довгийтекстбезпробілів'.repeat(4)} ${row}`, row)
  await expect(list(page)).toHaveCount(3)
  await checkLayout(page)
  await button(page, 'Закрити').scrollIntoViewIfNeeded()
  await expect(button(page, 'Закрити')).toBeInViewport({ ratio: 1 })
})
