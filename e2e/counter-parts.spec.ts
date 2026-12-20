import { expect, test, type Page } from '@playwright/test'
import { allText, counterCard, INPUTS, PHONES, rowNumber, seedCalculation } from './counted'
import { checkLayout, resize } from './layout'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const dialog = (page: Page) => page.getByRole('dialog')
const back = (page: Page) => page.getByRole('link', { name: 'Назад' }).tap()

/** Everything that mentions stitches, once. */
const stitchLines = (text: string) => [...new Set((text.replaceAll('\u00a0', ' ').match(/.*(пет[ле]|stitch).*/gi) ?? []).map((s) => s.trim()))]

test('starts a counter for every part that is knitted, and opens it afterwards', async ({ page }, info) => {
  await seedCalculation(page)
  const parts = page.locator('.parts li')
  await expect(parts).toHaveText([/Низ.*Рядів: 18 · петель: 244/, /Основна частина.*Рядів: 147 · петель: 203/, /^Рукав 1Рядів: 116 · петель: 44\s→\s73Почати/, /^Рукав 2Рядів: 116 · петель: 44\s→\s73Почати/])
  await button(page, 'Почати лічильник: Рукав 2').tap()

  // Every row of the sleeve has another number of stitches, so they are shown, but not counted.
  await expect(page.locator('.status')).toHaveText('Ряд 1 з 116')
  await button(page, '+1 ряд').tap()
  await expect(rowNumber(page)).toHaveText('2')
  await expect(page.locator('.tracker-line p')).toHaveText('Петель: 44 → 73Завершено рядів: 1')
  expect(stitchLines(await allText(page))).toEqual(['Петель: 44 → 73'])
  await expect(page.getByRole('button', { name: /петля/ })).toHaveCount(0)
  await page.screenshot({ path: info.outputPath('sleeve.png') })
  await button(page, 'Налаштування лічильника').tap()
  await expect(dialog(page).getByLabel('Усього рядів')).toHaveValue('116')
  expect(await allText(page, 'dialog')).not.toMatch(/пет[ле]/i)
  await page.keyboard.press('Escape')
  await back(page)

  await expect(page.getByRole('link', { name: 'Відкрити: Рукав 2' })).toBeVisible()
  await expect(button(page, 'Почати лічильник: Рукав 1')).toBeVisible()
  await expect(counterCard(page, 'Рукав 2')).toContainText('Ряди: 1 / 116')
  await expect(counterCard(page, 'Рукав 2')).toContainText('З розрахунку «Основна пряжа»')
  await button(page, 'Почати лічильник: Рукав 1').tap()
  await expect(rowNumber(page)).toHaveText('1')
  await back(page)
  await page.getByRole('link', { name: 'Відкрити: Рукав 2' }).tap()
  await expect(rowNumber(page)).toHaveText('2')

  // Once it is deleted, it can be started again.
  await back(page)
  page.once('dialog', (d) => d.accept())
  await counterCard(page, 'Рукав 2').getByRole('button', { name: 'Видалити' }).tap()
  await expect(button(page, 'Почати лічильник: Рукав 2')).toBeVisible()
  await expect(page.getByRole('link', { name: 'Відкрити: Рукав 1' })).toBeVisible()
})

test('counts the stitches of a straight part until that is turned off', async ({ page }, info) => {
  await seedCalculation(page)
  await button(page, 'Почати лічильник: Основна частина').tap()
  await expect(page.locator('.status')).toHaveText('Ряд 1 · петлі: 0 / 203')
  await button(page, '+1 петля').tap()
  await page.screenshot({ path: info.outputPath('body.png') })

  await button(page, 'Налаштування лічильника').tap()
  const stitches = dialog(page).getByLabel('Рахувати й петлі')
  await expect(stitches).toBeChecked()
  await stitches.tap()
  await expect(dialog(page).getByLabel('Петель у кожному ряду')).toHaveCount(0)
  // What is given up is said before.
  await expect(dialog(page)).toContainText('більше не рахуватимуться: 1')
  await checkLayout(page)
  await dialog(page).getByRole('button', { name: 'Зберегти' }).tap()
  await expect(page.locator('.status')).toHaveText('Ряд 1 з 147')
  expect(await allText(page)).not.toMatch(/пет[ле]/i)

  await button(page, 'Налаштування лічильника').tap()
  await stitches.tap()
  await expect(dialog(page).getByLabel('Петель у кожному ряду')).toHaveValue('203')
  await dialog(page).getByRole('button', { name: 'Зберегти' }).tap()
  await expect(page.locator('.status')).toHaveText('Ряд 1 · петлі: 0 / 203')
})

test('lists only parts that can be counted, and not all of many', async ({ page }) => {
  const [hem, body, sleeve] = INPUTS.pieces
  await seedCalculation(page, { inputs: { ...INPUTS, pieces: [{ ...hem!, height: '' }, { ...body!, name: '' }, { ...sleeve!, name: 'Мотив', quantity: '20' }] } })
  await expect(page.locator('.parts li')).toHaveText([/^Деталь/, /^Мотив 1/, /^Мотив 2/, /^Мотив 3/, /^Мотив 4/, 'і ще 16 «Мотив»'])
  await button(page, 'Почати лічильник: Деталь').tap()
  await expect(page.getByRole('heading', { name: 'Деталь', level: 1 })).toBeVisible()
})

test('shows only the cast-on of a part that ends in a point', async ({ page }) => {
  await seedCalculation(page, { inputs: { ...INPUTS, pieces: [{ ...INPUTS.pieces[2]!, name: 'Шаль', quantity: '1', top: '0' }] } })
  await expect(page.locator('.parts li')).toHaveText(/^ШальРядів: 116 · петель при наборі: 44Почати/)
  await button(page, 'Почати лічильник: Шаль').tap()
  await expect(page.locator('.tracker-line p')).toContainText('Петель при наборі: 44')
})

for (const language of ['uk', 'en'] as const)
  test(`fits the stitches of a shaped part on its counter in ${language}`, async ({ page }, info) => {
    // Long numbers.
    await seedCalculation(page, { language, inputs: { ...INPUTS, pieces: [{ ...INPUTS.pieces[2]!, width: '522', top: '936.5' }] } })
    const en = language === 'en'
    await button(page, `${en ? 'Start counter' : 'Почати лічильник'}: Рукав 2`).tap()
    const line = page.locator('.tracker-line p')
    const stitches = `${en ? 'Stitches' : 'Петель'}: 1044 → 1873`
    for (const side of ['none', 'wrong']) {
      await button(page, en ? 'Counter settings' : 'Налаштування лічильника').tap()
      await dialog(page).locator('select').selectOption(side)
      await dialog(page).getByRole('button', { name: en ? 'Save' : 'Зберегти' }).tap()
      await expect(dialog(page)).toHaveCount(0)
      await expect(line).toContainText(stitches)
      if (side === 'wrong') await expect(line).toContainText(en ? '→ wrong side' : '→ виворітний ряд')
      expect(stitchLines(await allText(page))).toEqual([stitches])
      for (const [width, height] of PHONES) {
        await resize(page, width, height)
        await checkLayout(page)
        // Completely inside its line, which is one row high. Only the complete rows may be left out.
        const shown = await line.evaluate((e) => {
          const box = e.getBoundingClientRect()
          return box.height < 30 && [...e.children].filter((x) => x.textContent && !/rows|рядів/.test(x.textContent))
            .every((x) => x.getBoundingClientRect().bottom <= box.bottom + 1 && x.getBoundingClientRect().right <= box.right + 1 && x.scrollWidth <= x.clientWidth + 1)
        })
        expect(shown, `${side} at ${width}`).toBe(true)
        await page.screenshot({ path: info.outputPath(`${side}-${width}x${height}.png`) })
      }
      await resize(page, 360, 640)
    }
  })

test('offers no counters for embroidery', async ({ page }) => {
  await seedCalculation(page, { craft: 'embroidery' })
  await expect(page.getByText('Основна пряжа')).toBeVisible()
  await expect(page.getByText('Рукав 1')).toHaveCount(0)
  await expect(page.getByRole('button', { name: /лічильник/ })).toHaveCount(0)
})

for (const language of ['uk', 'en'] as const)
  test(`fits the list of parts on phones in ${language}`, async ({ page }, info) => {
    await seedCalculation(page, { language })
    const start = language === 'uk' ? 'Почати лічильник' : 'Start counter'
    await button(page, `${start}: Рукав 1`).tap()
    await expect(rowNumber(page)).toHaveText('1')
    await page.getByRole('link', { name: language === 'uk' ? 'Назад' : 'Back' }).tap()
    await expect(page.locator('.parts li')).toHaveCount(4)
    for (const [width, height] of PHONES) {
      await resize(page, width, height)
      await checkLayout(page)
      // No word of a button or a name is broken.
      const broken = await page.locator('.parts :is(button, .button, strong)').evaluateAll((all) => all.flatMap((e) => {
        const text = document.createRange()
        const node = e.firstChild!
        return [...node.textContent!.matchAll(/\S+/g)].filter((word) => {
          text.setStart(node, word.index)
          text.setEnd(node, word.index + word[0].length)
          return text.getClientRects().length > 1
        }).map(([word]) => word)
      }))
      expect(broken, `${width}`).toEqual([])
      await page.screenshot({ path: info.outputPath(`project-${width}x${height}.png`), fullPage: true })
    }
  })
