import { expect, test, type Page } from '@playwright/test'
import { allText, counterCard, PHONES, putRow, rowNumber, seedCalculation } from './counted'
import { checkLayout, resize } from './layout'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const dialog = (page: Page) => page.getByRole('dialog')
const note = (page: Page, name: string) => counterCard(page, name).getByRole('group', { name: /Розрахунок змінився/ })

async function start(page: Page, ...names: string[]) {
  for (const name of names) {
    await button(page, `Почати лічильник: ${name}`).tap()
    await expect(rowNumber(page)).toHaveText('1')
    await page.getByRole('link', { name: 'Назад' }).tap()
  }
}
/** Changes a part as the user does: in the saved calculation. */
async function change(page: Page, part: number, label: string, value: string) {
  await page.goto('#/calculation/y')
  const piece = page.locator('.piece').nth(part)
  await piece.locator('summary').tap()
  await piece.getByLabel(label, { exact: true }).fill(value)
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight))
  await page.locator('.calculator-actions').getByRole('button', { name: 'Зберегти', exact: true }).tap()
  await expect(page.getByText('Збережено.', { exact: true })).toBeVisible()
  await page.goto('#/project/s')
}

test('asks before a counter that has started takes over a new number of rows', async ({ page }, info) => {
  await seedCalculation(page)
  await start(page, 'Рукав 1', 'Рукав 2')
  await putRow(page, 'Рукав 1', 90)
  await change(page, 2, 'Довжина, см', '30')

  // The one that has not started follows, without a word.
  await expect(counterCard(page, 'Рукав 2')).toContainText('Ряди: 0 / 84')
  await expect(note(page, 'Рукав 2')).toHaveCount(0)
  const first = note(page, 'Рукав 1')
  await expect(counterCard(page, 'Рукав 1')).toContainText('Ряди: 89 / 116')
  await expect(first).toContainText('У розрахунку тепер 84 ряди, було 116')
  await expect(first).toContainText('раніше за ваш поточний ряд (90)')
  await expect(first).toContainText('жоден ряд не зникне')
  expect(await first.innerText()).not.toMatch(/пет[ле]/i)
  await first.scrollIntoViewIfNeeded()
  await page.screenshot({ path: info.outputPath('note.png') })

  // Kept, also after the app is opened again.
  await first.getByRole('button', { name: 'Залишити' }).tap()
  await expect(first).toHaveCount(0)
  await page.reload()
  await expect(counterCard(page, 'Рукав 1')).toContainText('Ряди: 89 / 116')
  await expect(first).toHaveCount(0)

  // Another change asks again. This time it is taken over, on the page of the counter.
  await change(page, 2, 'Довжина, см', '25')
  await expect(first).toContainText('У розрахунку тепер 70 рядів, було 84')
  await counterCard(page, 'Рукав 1').getByRole('link', { name: 'Рукав 1', exact: true }).tap()
  const strip = page.getByRole('button', { name: /У розрахунку тепер/ })
  await strip.tap()
  await page.keyboard.press('Escape')
  await expect(dialog(page)).toHaveCount(0)
  await expect(page.locator('.status')).toHaveText('Ряд 90 з 116')
  await strip.tap()
  await page.screenshot({ path: info.outputPath('dialog.png') })
  await dialog(page).getByRole('button', { name: 'Оновити' }).tap()
  await expect(dialog(page)).toHaveCount(0)
  await expect(strip).toHaveCount(0)
  await expect(page.locator('.status')).toHaveText('Усі ряди завершено!')
  await expect(rowNumber(page)).toHaveText('90')

  // Longer again: it goes on where it was.
  await change(page, 2, 'Довжина, см', '41,4')
  await expect(first).toContainText('У розрахунку тепер 116 рядів, було 70')
  await expect(first).not.toContainText('поточний ряд')
  await first.getByRole('button', { name: 'Оновити' }).tap()
  await expect(counterCard(page, 'Рукав 1')).toContainText('Ряди: 89 / 116')
  await counterCard(page, 'Рукав 1').getByRole('link', { name: 'Рукав 1', exact: true }).tap()
  await button(page, '+1 ряд').tap()
  await expect(rowNumber(page)).toHaveText('91')
})

test('says which stitches would no longer be counted', async ({ page }) => {
  await seedCalculation(page)
  await start(page, 'Основна частина')
  await putRow(page, 'Основна частина', 20, 190)
  const body = note(page, 'Основна частина')
  await change(page, 1, 'Обхват, см', '90')
  await expect(body).toContainText('У кожному ряду тепер 180 петель, було 203')
  await expect(body).toContainText('більше не рахуватимуться: 11')
  await expect(body).not.toContainText('У розрахунку тепер')
  await body.getByRole('button', { name: 'Оновити' }).tap()
  await page.getByRole('link', { name: 'Відкрити: Основна частина' }).tap()
  await expect(page.locator('.status')).toHaveText('Ряд 20 · петлі: 179 / 180')
  await page.goto('#/project/s')

  // Shaped now, so every row has another number of stitches.
  await page.goto('#/calculation/y')
  const piece = page.locator('.piece').nth(1)
  await piece.locator('summary').tap()
  await piece.getByLabel('Форма').selectOption({ label: 'Звужується або розширюється' })
  await piece.getByLabel('Ширина в кінці, см').fill('60')
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight))
  await page.locator('.calculator-actions').getByRole('button', { name: 'Зберегти', exact: true }).tap()
  await expect(page.getByText('Збережено.', { exact: true })).toBeVisible()
  await page.goto('#/project/s')
  await expect(body).toContainText('рахуватимуться лише ряди')
  await expect(body).toContainText('більше не рахуватимуться: 179')
  await body.getByRole('button', { name: 'Оновити' }).tap()
  await page.getByRole('link', { name: 'Відкрити: Основна частина' }).tap()
  await expect(page.locator('.status')).toHaveText('Ряд 20 з 147')
  // Only to read.
  expect([...new Set((await allText(page)).match(/.*пет[ле].*/gi))]).toEqual(['Петель: 180\u00a0→\u00a0120'])
})

test('keeps a counter whose part was deleted', async ({ page }) => {
  await seedCalculation(page)
  await start(page, 'Рукав 1')
  await putRow(page, 'Рукав 1', 30)
  page.on('dialog', (d) => void d.accept())
  await page.locator('.calculation').getByRole('button', { name: 'Видалити' }).tap()
  await expect(page.locator('.calculation')).toHaveCount(0)
  await expect(counterCard(page, 'Рукав 1')).toContainText('Ряди: 29 / 116')
  await expect(counterCard(page, 'Рукав 1')).not.toContainText('З розрахунку')
})

for (const language of ['uk', 'en'] as const)
  test(`fits the note on phones in ${language}`, async ({ page }, info) => {
    await seedCalculation(page)
    await start(page, 'Рукав 1', 'Основна частина')
    await putRow(page, 'Рукав 1', 90)
    await putRow(page, 'Основна частина', 100, 190)
    // With a reminder in the same row, which is the most that has to fit.
    for (const [name, every] of [['Рукав 1', '30'], ['Основна частина', '20']] as const) {
      await page.getByRole('link', { name: `Відкрити: ${name}` }).tap()
      await button(page, 'Мітки').tap()
      await dialog(page).getByRole('button', { name: 'Додати мітку' }).tap()
      await dialog(page).getByLabel('Що зробити').fill('Прибавка з обох боків через одну від краю')
      await dialog(page).getByText('Повторювати', { exact: true }).tap()
      await dialog(page).getByLabel('Через скільки рядів повторювати').fill(every)
      await dialog(page).getByRole('button', { name: 'Зберегти' }).tap()
      await dialog(page).getByRole('button', { name: 'Закрити', exact: true }).tap()
      await page.getByRole('link', { name: 'Назад' }).tap()
    }
    await change(page, 2, 'Довжина, см', '30')
    await change(page, 1, 'Довжина, см', '30')
    await change(page, 1, 'Обхват, см', '90')
    await page.evaluate((l) => localStorage.setItem('ribbit-rows.language', l), language)
    await page.reload()
    await expect(page.locator('.part-note')).toHaveCount(2)
    for (const [width, height] of PHONES) {
      await resize(page, width, height)
      await checkLayout(page)
      await page.screenshot({ path: info.outputPath(`project-${width}x${height}.png`), fullPage: true })
    }
    const open = language === 'uk' ? 'Відкрити' : 'Open'
    for (const name of ['Рукав 1', 'Основна частина']) {
      await page.goto('#/project/s')
      await page.getByRole('link', { name: `${open}: ${name}` }).tap()
      await expect(page.locator('.count-note')).toBeVisible()
      await expect(page.locator('.mark-banner')).toBeVisible()
      for (const [width, height] of PHONES) {
        await resize(page, width, height)
        await checkLayout(page)
        const problems = await page.evaluate(() => {
          const boxes = [...document.querySelectorAll('.tracker-head, .counter, .tracker-line, .count-note, .mark-banner, .controls button')]
            .map((e) => ({ name: e.className, box: e.getBoundingClientRect() })).filter(({ box }) => box.width > 0)
          const found = boxes.filter(({ box }) => box.top < 0 || box.left < 0 || box.right > innerWidth || box.bottom > innerHeight).map(({ name }) => `${name} is cut`)
          for (const [i, a] of boxes.entries()) for (const b of boxes.slice(i + 1))
            if (a.box.left < b.box.right - 1 && b.box.left < a.box.right - 1 && a.box.top < b.box.bottom - 1 && b.box.top < a.box.bottom - 1) found.push(`${a.name} overlaps ${b.name}`)
          for (const e of document.querySelectorAll('.counter-value')) if (parseFloat(getComputedStyle(e).fontSize) < 36) found.push('a number is too small')
          return found
        })
        expect(problems, `${name} at ${width} x ${height}`).toEqual([])
        await page.screenshot({ path: info.outputPath(`${name === 'Рукав 1' ? 'sleeve' : 'body'}-${width}x${height}.png`) })
        await page.locator('.count-note').tap()
        await checkLayout(page)
        await page.screenshot({ path: info.outputPath(`${name === 'Рукав 1' ? 'sleeve' : 'body'}-dialog-${width}x${height}.png`) })
        await page.keyboard.press('Escape')
      }
    }
  })
