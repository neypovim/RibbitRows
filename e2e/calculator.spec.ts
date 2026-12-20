import { expect, test, type Page } from '@playwright/test'
import { readCalculations } from './database'
import { checkLayout, resize } from './layout'

const total = (page: Page, name: string) => page.locator('.results').getByRole('group', { name })

async function fill(page: Page, values: Record<string, string>) {
  for (const [label, value] of Object.entries(values)) await page.getByLabel(label, { exact: true }).fill(value)
}
const YARN = { 'Grams per skein': '50', 'Meters per skein': '100', 'Stitches per 10 cm': '20', 'Rows per 10 cm': '28' }

test('calculates yarn for a piece, with and without a swatch', async ({ page }, info) => {
  await resize(page, 390, 844)
  await page.goto('')
  await checkLayout(page)
  await page.screenshot({ path: info.outputPath('calc-home.png') })
  await page.getByRole('link', { name: 'Calculators' }).tap()
  await checkLayout(page)
  await page.getByRole('link', { name: 'Yarn and parts calculator' }).tap()
  await expect(page.getByRole('status').getByRole('listitem')).toHaveText([
    'Yarn: enter grams per skein, meters per skein', 'Gauge: enter stitches per 10 cm, rows per 10 cm', 'Parts: add at least one',
  ])

  await fill(page, YARN)
  await page.getByRole('button', { name: 'Add a part' }).tap()
  await fill(page, { 'Name of the part': 'Blanket', 'Width, cm': '50', 'Length, cm': '60' })
  // The same numbers as calculated by hand for the unit tests.
  await expect(page.locator('.piece summary')).toContainText('cast on 100 · 168 rows')
  await expect(page.getByText('Rough estimate', { exact: true }).first()).toBeVisible()
  await expect(total(page, 'Minimum')).toContainText('Skeins: 4')
  await expect(total(page, 'Minimum')).toContainText('330 m, 165 g')
  await expect(total(page, 'Enough for sure')).toContainText('360 m, 180 g')
  await expect(total(page, 'Enough for sure')).toContainText('need it: 20 g')
  await expect(page.getByText('same dye lot')).toBeVisible()
  await checkLayout(page)
  await page.screenshot({ path: info.outputPath('calc-rough.png'), fullPage: true })

  await fill(page, { 'Swatch width, cm': '15', 'Swatch height, cm': '15' })
  await expect(page.getByRole('status').getByRole('listitem')).toHaveText(['Swatch: enter weight'])
  await fill(page, { 'Swatch weight, g': '120' })
  await expect(page.getByRole('alert')).toContainText('does not fit')
  await fill(page, { 'Swatch weight, g': '12' })
  await expect(page.getByRole('alert')).toHaveCount(0)
  await expect(page.getByText('Rough estimate', { exact: true })).toHaveCount(0)
  await expect(total(page, 'From your swatch')).toContainText('320 m, 160 g')
  await expect(total(page, 'From your swatch')).toContainText('need it: 40 g')

  // The factor of cables is used only if the swatch is not cabled itself.
  await page.getByLabel('Stitch pattern').selectOption('cables')
  await expect(page.getByLabel('Yarn compared with plain, times')).toHaveValue('1.25')
  await expect(total(page, 'From your swatch')).toContainText('400 m, 200 g')
  await page.getByLabel('Swatch pattern').selectOption('cables')
  await expect(page.getByLabel('Yarn compared with plain, times')).toHaveCount(0)
  await expect(total(page, 'From your swatch')).toContainText('320 m, 160 g')

  await page.getByRole('button', { name: 'Copy' }).tap()
  await expect(page.locator('.piece')).toHaveCount(2)
  await expect(total(page, 'From your swatch')).toContainText('640 m, 320 g')
  await page.locator('.piece').last().getByRole('button', { name: 'Delete' }).tap()
  await expect(page.locator('.piece')).toHaveCount(1)
})

test('fills in a sweater from a template, and leaves open what has no standard', async ({ page }, info) => {
  await resize(page, 390, 844)
  await page.goto('#/calculators/yarn')
  await fill(page, { ...YARN, 'Grams per skein': '100', 'Meters per skein': '200' })
  await page.getByRole('button', { name: 'Sweater' }).tap()
  await expect(page.getByLabel('Hem height')).toHaveValue('')
  await checkLayout(page)
  await page.screenshot({ path: info.outputPath('calc-template.png'), fullPage: true })
  await fill(page, { 'Hem height': '6', 'Cuff height': '5', 'Sleeve width above the cuff, all around': '22', 'Around the neckline': '46' })
  await page.getByRole('button', { name: 'Add these parts' }).tap()
  await expect(page.locator('.piece')).toHaveCount(5)
  await expect(page.getByRole('status').getByRole('listitem')).toHaveText(['Gauge: enter rib stitches per 10 cm, rib rows per 10 cm', 'Part “Neckband”: enter length'])
  // Body and sleeves do not wait for the rest, but their total does not look like the whole sweater.
  await expect(page.getByRole('status')).toContainText('Parts counted: 2 of 5. Not counted: Hem, Cuff, Neckband.')
  await expect(total(page, 'Enough for sure (counted parts only)')).toContainText('The counted parts take')
  await expect(page.locator('.result-bar')).toContainText('Partial total')
  await expect(page.getByText('same dye lot')).toHaveCount(0)
  await fill(page, { 'Rib stitches per 10 cm': '22', 'Rib rows per 10 cm': '30' })
  const neckband = page.locator('.piece', { hasText: 'Neckband' })
  await expect(neckband.locator('summary')).toHaveText('NeckbandEnter length')
  await neckband.locator('summary').tap()
  await neckband.getByLabel('Length, cm').fill('3')
  await expect(page.getByText('Partial total')).toHaveCount(0)
  await expect(total(page, 'Minimum')).toContainText('978 m')
  await expect(total(page, 'Enough for sure')).toContainText('Skeins: 6')
  await page.screenshot({ path: info.outputPath('calc-sweater.png'), fullPage: true })
  for (const [width, height] of [[360, 640], [844, 390], [1280, 828]] as const) {
    await resize(page, width, height)
    await checkLayout(page)
  }
  await page.screenshot({ path: info.outputPath('calc-wide.png') })
})

test('names the missing rib gauge and sizes in Ukrainian, and shows a partial total', async ({ page }, info) => {
  await resize(page, 360, 640)
  await page.goto('')
  await page.getByLabel('Language').selectOption('uk')
  await page.goto('#/calculators/yarn')
  await fill(page, { 'Грамів у мотку': '50', 'Метрів у мотку': '100', 'Петель на 10 см': '20', 'Рядів на 10 см': '28' })
  const add = async (values: Record<string, string>, pattern: string, shape = 'tube') => {
    await page.getByRole('button', { name: 'Додати деталь' }).tap()
    const card = page.locator('.piece').last()
    await card.getByLabel('Форма').selectOption(shape)
    await card.getByLabel('Візерунок').selectOption(pattern)
    for (const [label, value] of Object.entries(values)) await card.getByLabel(label, { exact: true }).fill(value)
    return card.locator('summary')
  }
  const todo = page.getByRole('status').getByRole('listitem')

  // All sizes are there, so only the gauge is asked for.
  const hem = await add({ 'Назва деталі': 'Нижня резинка', 'Обхват, см': '106,5', 'Довжина, см': '10' }, 'rib')
  await expect(hem).toContainText('Введіть щільність резинки в розділі «Щільність»')
  await expect(todo).toHaveText(['Щільність: введіть кількість петель резинки на 10 см, кількість рядів резинки на 10 см'])
  await expect(page.locator('.total')).toHaveCount(0)
  await fill(page, { 'Петель резинки на 10 см': '24', 'Рядів резинки на 10 см': '30' })
  await expect(hem).toContainText('набрати петель: 256')
  await expect(total(page, 'Точно вистачить')).toContainText('Мотків: 2')
  await expect(page.getByRole('status')).toHaveCount(0)

  const cuff = await add({ 'Назва деталі': 'Манжет', 'Обхват, см': '22' }, 'rib')
  await expect(cuff).toContainText('Введіть довжину')
  await expect(todo).toHaveText(['Деталь «Манжет»: введіть довжину'])
  await expect(page.getByRole('status')).toContainText('Враховано деталей: 1 з 2. Не враховано: Манжет.')
  await expect(total(page, 'Точно вистачить (лише враховані деталі)')).toContainText('Мотків: 2')
  await checkLayout(page)
  await page.screenshot({ path: info.outputPath('calc-partial.png'), fullPage: true })

  // A saved one is marked in the list of the project too.
  await page.locator('.calculator-actions').getByRole('button', { name: 'Зберегти в проєкт' }).tap()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Назва проєкту').fill('Светр')
  await dialog.getByRole('button', { name: 'Зберегти' }).tap()
  await page.getByRole('link', { name: 'Назад' }).tap()
  await expect(page.locator('.calculation')).toContainText('Частковий підсумок')
  await expect(page.locator('.calculation')).toContainText('Не враховано: Манжет.')
  await checkLayout(page)
  await page.screenshot({ path: info.outputPath('project-partial.png'), fullPage: true })
})

test('remembers the inputs on this device until they are cleared', async ({ page }) => {
  await page.goto('#/calculators/yarn')
  await fill(page, YARN)
  await page.getByRole('button', { name: 'Scarf' }).tap()
  await fill(page, { 'Width, cm': '20', 'Length, cm': '150' })
  const before = await total(page, 'Enough for sure').textContent()
  await page.reload()
  await expect(page.locator('.piece')).toHaveCount(1)
  await expect(total(page, 'Enough for sure')).toHaveText(before!)
  page.on('dialog', (d) => void d.accept())
  await page.getByRole('button', { name: 'Reset everything' }).tap()
  await expect(page.locator('.piece')).toHaveCount(0)
  await page.reload()
  await expect(page.getByLabel('Grams per skein')).toHaveValue('')
})

test('clears the pieces for a new calculation, with a way back', async ({ page }, info) => {
  await resize(page, 360, 640)
  await page.goto('')
  await page.getByLabel('Language').selectOption('uk')
  await page.goto('#/calculators/yarn')
  const clear = page.getByRole('button', { name: 'Очистити деталі', exact: true })
  const pieces = page.locator('.piece')
  const toast = page.locator('.toast')
  await expect(clear).toBeDisabled()
  const kept = { 'Грамів у мотку': '50', 'Метрів у мотку': '100', 'Петель на 10 см': '20', 'Рядів на 10 см': '28', 'Запас, %': '15' }
  await fill(page, kept)
  await page.getByRole('button', { name: 'Додати деталь' }).tap()
  await fill(page, { 'Назва деталі': 'Плед', 'Ширина, см': '50', 'Довжина, см': '60' })

  // Saved to a project first, so that there is something that must not change.
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight))
  await page.locator('.calculator-actions').getByRole('button', { name: 'Зберегти в проєкт' }).tap()
  await page.getByRole('dialog').getByLabel('Назва проєкту').fill('Плед')
  await page.getByRole('dialog').getByRole('button', { name: 'Зберегти' }).tap()
  await expect(page.getByRole('link', { name: 'Назад' })).toBeVisible()
  await expect(page.getByText('Розрахунок пряжі в проєкті')).toBeVisible()
  // A saved calculation cannot be cleared.
  await expect(clear).toHaveCount(0)
  const saved = await readCalculations(page)
  expect(saved).toHaveLength(1)

  await page.goto('#/calculators/yarn')
  await expect(pieces).toHaveCount(1)
  const result = await total(page, 'Точно вистачить').textContent()
  await clear.tap()
  await expect(pieces).toHaveCount(0)
  await expect(page.locator('.total, .result-bar')).toHaveCount(0)
  await expect(clear).toBeDisabled()
  await expect(toast).toContainText('Очищено. Пряжа й щільність лишилися.')
  await checkLayout(page)
  await page.screenshot({ path: info.outputPath('cleared.png') })
  await toast.getByRole('button', { name: 'Скасувати дію' }).tap()
  await expect(toast).toHaveCount(0)
  await expect(pieces).toHaveCount(1)
  await expect(total(page, 'Точно вистачить')).toHaveText(result!)
  await clear.scrollIntoViewIfNeeded()
  await page.screenshot({ path: info.outputPath('clear-button.png') })

  // The half-filled form of a template goes too, and the offer to undo ends with the page.
  await page.getByRole('button', { name: 'Шапка' }).tap()
  await expect(page.locator('.template-form')).toHaveCount(1)
  await clear.tap()
  await expect(page.locator('.template-form')).toHaveCount(0)
  await expect(toast).toHaveCount(1)
  await page.goto('#/')
  await expect(page.getByRole('heading', { name: 'Проєкти' })).toBeVisible()
  await expect(toast).toHaveCount(0)

  // A new calculation, with the same yarn and gauge.
  await page.goto('#/calculators/yarn')
  await page.reload()
  await expect(pieces).toHaveCount(0)
  for (const [label, value] of Object.entries(kept)) await expect(page.getByLabel(label, { exact: true })).toHaveValue(value)
  await page.getByRole('button', { name: 'Шарф' }).tap()
  await fill(page, { 'Ширина, см': '20', 'Довжина, см': '150' })
  await expect(total(page, 'Точно вистачить')).toContainText('360 м, 180 г')
  expect(await readCalculations(page)).toEqual(saved)
})

test('asks whether the swatch still fits after the yarn has changed', async ({ page }, info) => {
  await resize(page, 360, 640)
  await page.goto('')
  await page.getByLabel('Language').selectOption('uk')
  await page.goto('#/calculators/yarn')
  const hint = page.locator('.swatch-note')
  const result = total(page, 'За вашим зразком')
  const bar = page.locator('.result-bar')
  // The swatch before the yarn: the first numbers are no change.
  await fill(page, { 'Ширина зразка, см': '15', 'Висота зразка, см': '15', 'Вага зразка, г': '12' })
  await fill(page, { 'Грамів у мотку': '50', 'Метрів у мотку': '100', 'Петель на 10 см': '20', 'Рядів на 10 см': '28' })
  await page.getByRole('button', { name: 'Шарф' }).tap()
  await fill(page, { 'Ширина, см': '50', 'Довжина, см': '60' })
  await expect(result).toContainText('320 м, 160 г')
  await expect(hint).toHaveCount(0)

  // Another yarn. The total is still there, and the hint is too after a break.
  await fill(page, { 'Метрів у мотку': '200' })
  await expect(hint).toContainText('Зразок міг бути вʼязаний з іншої пряжі.')
  await expect(result).toContainText('640 м, 160 г')
  await expect(bar).toContainText('Перевірте зразок')
  await page.reload()
  await expect(hint).toHaveCount(1)
  await checkLayout(page)
  await hint.scrollIntoViewIfNeeded()
  await page.screenshot({ path: info.outputPath('swatch-hint.png') })

  // Confirmed, also for the next time.
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight))
  await hint.getByRole('button', { name: 'Зразок підходить' }).tap()
  await expect(hint).toHaveCount(0)
  await expect(result).toContainText('640 м, 160 г')
  await expect(bar).toContainText('За вашим зразком')
  await page.reload()
  await expect(result).toBeVisible()
  await expect(hint).toHaveCount(0)

  // Another gauge, and back again. Then a new swatch.
  await fill(page, { 'Петель на 10 см': '22' })
  await expect(hint).toHaveCount(1)
  await fill(page, { 'Петель на 10 см': '20' })
  await expect(hint).toHaveCount(0)
  await fill(page, { 'Петель на 10 см': '22' })
  await expect(hint).toHaveCount(1)
  await fill(page, { 'Вага зразка, г': '13' })
  await expect(hint).toHaveCount(0)
})

test('works when storage is blocked', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      get() {
        throw new DOMException('blocked', 'SecurityError')
      },
    })
  })
  await page.goto('#/calculators/yarn')
  await fill(page, YARN)
  await page.getByRole('button', { name: 'Scarf' }).tap()
  await fill(page, { 'Width, cm': '50', 'Length, cm': '60' })
  await expect(total(page, 'Enough for sure')).toContainText('360 m, 180 g')
  expect(errors).toEqual([])
})
