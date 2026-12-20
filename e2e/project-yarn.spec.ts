import { expect, test, type Page } from '@playwright/test'
import { readCalculations, setFormulaVersion } from './database'
import { checkLayout, resize } from './layout'

const card = (page: Page, name: string) => page.locator('.calculation').filter({ has: page.locator('a', { hasText: new RegExp(`^${name.replace(/[()]/g, '\\$&')}$`) }) })
const names = (page: Page) => page.locator('.calculation > a')

async function openDemo(page: Page, language = 'en') {
  await resize(page, 360, 640)
  await page.goto('')
  await page.getByLabel('Language').selectOption(language)
  await page.locator('input[type=file]').setInputFiles('test-support/backup-v3.json')
  // By its address, because the message about the import covers the link for a few seconds.
  await page.goto((await page.getByRole('link', { name: 'Demo sweater' }).getAttribute('href'))!)
  await expect(names(page)).toHaveCount(4)
}

test('lists the calculations of a project with their results', async ({ page }, info) => {
  await openDemo(page)
  const body = card(page, 'Body yarn')
  await expect(body).toContainText('From your swatch')
  await expect(body).toContainText(/Skeins: \d+ · \d+\sm · \d+\sg/)
  const contrast = card(page, 'Contrast yarn')
  await expect(contrast).toContainText('Rough estimate')
  await expect(contrast).toContainText(/\d+–\d+\sm · \d+–\d+\sg/)
  await expect(card(page, 'Unfinished')).toContainText('Gauge: enter stitches per 10 cm, rows per 10 cm')
  await checkLayout(page)
  await page.screenshot({ path: info.outputPath('section.png'), fullPage: true })

  // The same numbers as in the calculator.
  const skeins = (await body.textContent())!.match(/Skeins: \d+/)![0]
  await body.getByRole('link', { name: 'Open' }).tap()
  await expect(page.getByRole('heading', { name: 'Body yarn' })).toBeVisible()
  await expect(page.locator('.result-bar')).toContainText(skeins)
  await page.getByRole('link', { name: 'Back' }).tap()
  await expect(page.getByRole('heading', { name: 'Demo sweater' })).toBeVisible()
})

test('tells which calculations were saved with newer or older formulas', async ({ page }, info) => {
  await openDemo(page)
  const newer = 'Created with a newer version of the app'
  const older = 'Formulas have improved since this was saved'
  // Version 99, as in the demo backup.
  expect((await readCalculations(page)).find((c) => c.name === 'From a newer version')?.formulaVersion).toBe(99)
  await expect(card(page, 'From a newer version')).toContainText(newer)
  await expect(page.locator('.note')).toHaveCount(1)
  await expect(card(page, 'From a newer version')).toContainText('Skeins:')

  await setFormulaVersion(page, 'Body yarn', 0)
  await page.reload()
  await expect(card(page, 'Body yarn')).toContainText(older)
  await expect(card(page, 'From a newer version')).not.toContainText(older)
  await expect(page.locator('.note')).toHaveCount(2)
  await checkLayout(page)
  await page.screenshot({ path: info.outputPath('notes.png'), fullPage: true })

  // Saving an old one again is enough to bring it up to date.
  await card(page, 'Body yarn').getByRole('link', { name: 'Open' }).tap()
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight))
  await page.getByRole('button', { name: 'Save', exact: true }).tap()
  await expect(page.locator('.note')).toHaveCount(0)
  await page.getByRole('link', { name: 'Back' }).tap()
  await expect(card(page, 'From a newer version')).toContainText(newer)
  await expect(page.locator('.note')).toHaveCount(1)
})

test('duplicates, renames and deletes a calculation', async ({ page }) => {
  await openDemo(page)
  const before = await names(page).allTextContents()
  await card(page, 'Body yarn').getByRole('button', { name: 'Duplicate' }).tap()
  await expect(names(page)).toHaveText([...before, 'Body yarn (copy)'])
  // It is as old or new as what it was copied from.
  await card(page, 'From a newer version').getByRole('button', { name: 'Duplicate' }).tap()
  await expect(card(page, 'From a newer version (copy)')).toContainText('Created with a newer version')

  page.once('dialog', (d) => void d.accept('  Sleeve yarn  '))
  await card(page, 'Body yarn (copy)').getByRole('button', { name: 'Rename' }).tap()
  await expect(names(page)).toHaveText([...before, 'Sleeve yarn', 'From a newer version (copy)'])

  // Unsaved changes are deleted together with their calculation.
  await card(page, 'Sleeve yarn').getByRole('link', { name: 'Open' }).tap()
  await page.getByLabel('Safety margin, %').fill('25')
  await page.getByRole('link', { name: 'Back' }).tap()
  const drafts = () => page.evaluate(() => Object.keys(localStorage).filter((key) => key.includes('draft')).length)
  expect(await drafts()).toBe(1)
  page.once('dialog', (d) => void d.dismiss())
  await card(page, 'Sleeve yarn').getByRole('button', { name: 'Delete' }).tap()
  await expect(card(page, 'Sleeve yarn')).toHaveCount(1)
  page.once('dialog', (d) => void d.accept())
  await card(page, 'Sleeve yarn').getByRole('button', { name: 'Delete' }).tap()
  await expect(names(page)).toHaveText([...before, 'From a newer version (copy)'])
  expect(await drafts()).toBe(0)
})

test('starts a calculation from a project, but not for embroidery', async ({ page }) => {
  await openDemo(page)
  for (const [name, craft] of [['Hat', 'Knitting'], ['Towel', 'Embroidery']] as const) {
    await page.goto('#/')
    await page.getByLabel('Project name').fill(name)
    await page.getByText(craft, { exact: true }).last().tap()
    await page.getByRole('button', { name: 'Create', exact: true }).tap()
    await expect(page.getByRole('heading', { name })).toBeVisible()
    await expect(page.getByText('No yarn calculations yet.')).toHaveCount(craft === 'Knitting' ? 1 : 0)
    await checkLayout(page)
  }
  // Not the project that was changed last.
  await page.goto('#/')
  await page.getByRole('link', { name: 'Hat' }).click()
  await page.getByRole('link', { name: 'Calculate yarn' }).tap()
  await page.getByRole('button', { name: 'Save to project' }).tap()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('combobox', { name: 'Project', exact: true }).locator('option:checked')).toHaveText('Hat')
  // Whatever is saved with an embroidery project is shown there.
  await dialog.getByRole('combobox', { name: 'Project', exact: true }).selectOption('Towel')
  await dialog.getByRole('button', { name: 'Save' }).tap()
  await page.getByRole('link', { name: 'Back' }).tap()
  await expect(page.getByRole('heading', { name: 'Towel' })).toBeVisible()
  await expect(names(page)).toHaveText(['Yarn'])
})

test('fits a small phone in Ukrainian', async ({ page }, info) => {
  await openDemo(page, 'uk')
  await setFormulaVersion(page, 'Body yarn', 0)
  await page.reload()
  await expect(page.locator('.note')).toHaveText([/формули покращилися/, /новішій версії/])
  await checkLayout(page)
  await page.screenshot({ path: info.outputPath('section-uk.png'), fullPage: true })
})
