import { expect, test, type Page } from '@playwright/test'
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
  await page.getByRole('link', { name: 'Yarn calculator' }).tap()
  await expect(page.getByRole('status').getByRole('listitem')).toHaveText([
    'Yarn: enter grams per skein, meters per skein', 'Gauge: enter stitches per 10 cm, rows per 10 cm', 'Pieces: add at least one',
  ])

  await fill(page, YARN)
  await page.getByRole('button', { name: 'Add a piece' }).tap()
  await fill(page, { 'Name of the piece': 'Blanket', 'Width, cm': '50', 'Length, cm': '60' })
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
  await page.getByRole('button', { name: 'Add these pieces' }).tap()
  await expect(page.locator('.piece')).toHaveCount(5)
  await expect(page.getByRole('status').getByRole('listitem')).toHaveText(['Gauge: enter rib stitches per 10 cm, rib rows per 10 cm', 'Piece “Neckband”: enter length'])
  await fill(page, { 'Rib stitches per 10 cm': '22', 'Rib rows per 10 cm': '30' })
  const neckband = page.locator('.piece', { hasText: 'Neckband' })
  await expect(neckband.locator('summary')).toHaveText('NeckbandEnter length')
  await neckband.locator('summary').tap()
  await neckband.getByLabel('Length, cm').fill('3')
  await expect(total(page, 'Minimum')).toContainText('978 m')
  await expect(total(page, 'Enough for sure')).toContainText('Skeins: 6')
  await page.screenshot({ path: info.outputPath('calc-sweater.png'), fullPage: true })
  for (const [width, height] of [[360, 640], [844, 390], [1280, 828]] as const) {
    await resize(page, width, height)
    await checkLayout(page)
  }
  await page.screenshot({ path: info.outputPath('calc-wide.png') })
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
  await page.getByRole('button', { name: 'Clear everything' }).tap()
  await expect(page.locator('.piece')).toHaveCount(0)
  await page.reload()
  await expect(page.getByLabel('Grams per skein')).toHaveValue('')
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
