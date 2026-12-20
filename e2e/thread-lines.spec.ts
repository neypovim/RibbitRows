import { expect, test } from '@playwright/test'
import { checkLayout, resize } from './layout'
import { seed } from './seed'

test('takes the threads of a picture chart by hand', async ({ page }, info) => {
  await resize(page, 320, 568)
  await seed(page)
  // A knitting project has none.
  await page.goto('#/project/a')
  await expect(page.getByRole('link', { name: 'Відкрити' }).first()).toBeVisible()
  await expect(page.getByRole('button', { name: 'Нитки' })).toHaveCount(0)

  await page.goto('#/project/b')
  await checkLayout(page)
  await page.getByRole('button', { name: 'Нитки' }).tap()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('Введіть нитки з її легенди')
  await dialog.getByRole('button', { name: 'Додати нитку' }).tap()

  const [code, name, count] = [dialog.getByLabel('Код нитки, якщо є'), dialog.getByLabel('Назва або символ'), dialog.getByLabel('Хрестики')]
  const another = dialog.getByRole('button', { name: 'Зберегти й додати ще' })
  await expect(code).toBeFocused()
  await count.fill('12')
  // Neither a code nor a name.
  await expect(another).toBeDisabled()
  await code.fill('310')
  await count.fill('1,5')
  await expect(dialog.getByRole('alert')).toContainText('Введіть ціле число')
  await expect(another).toBeDisabled()
  await count.fill('1200')
  await checkLayout(page)
  await page.screenshot({ path: info.outputPath('form.png') })
  await count.press('Enter')
  await expect(dialog.getByRole('status')).toHaveText('Додано: Код 310')
  await expect(code).toBeFocused()
  await expect(count).toHaveValue('')
  await name.fill('Золото ★')
  await count.fill('35')
  await dialog.getByRole('button', { name: 'Зберегти', exact: true }).tap()
  await expect(dialog.getByRole('listitem')).toHaveCount(2)
  await expect(dialog).toContainText(/Ниток: 2 · хрестиків: 1.?235/)

  await dialog.getByRole('button', { name: 'Змінити: Золото ★' }).tap()
  await code.fill('e3852')
  await dialog.getByRole('button', { name: 'Зберегти', exact: true }).tap()
  await expect(dialog.getByRole('listitem').nth(1)).toContainText('Код E3852 · Золото ★')
  await checkLayout(page)
  await page.screenshot({ path: info.outputPath('list.png') })
  await dialog.getByRole('button', { name: 'Видалити: Код 310' }).tap()
  await expect(dialog.getByRole('listitem')).toHaveCount(1)
  await dialog.getByRole('button', { name: 'Скасувати' }).tap()
  await expect(dialog.getByRole('listitem').first()).toContainText('Код 310')

  await page.reload()
  await page.getByRole('button', { name: 'Нитки' }).tap()
  await expect(dialog.getByRole('listitem')).toHaveCount(2)
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
})
