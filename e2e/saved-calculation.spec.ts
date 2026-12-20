import { expect, test, type Page } from '@playwright/test'
import { readCalculations, setFormulaVersion } from './database'
import { checkLayout, resize } from './layout'

const DEMO = 'test-support/backup-v3.json'

async function fill(page: Page, values: Record<string, string>) {
  for (const [label, value] of Object.entries(values)) await page.getByLabel(label, { exact: true }).fill(value)
}
const dialog = (page: Page) => page.getByRole('dialog')
/** Taps a button below the totals. It is scrolled to as by hand, because the bar with the result covers the bottom of the window. */
async function tapAction(page: Page, name: string) {
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight))
  await page.locator('.calculator-actions').getByRole('button', { name, exact: true }).tap()
}
const heading = (page: Page, name: string) => page.getByRole('heading', { name, exact: true, level: 1 })

async function importDemo(page: Page) {
  await page.goto('')
  await page.locator('input[type=file]').setInputFiles(DEMO)
  await expect(page.locator('.project-card')).toHaveCount(1)
}
async function openSaved(page: Page, name: string) {
  const { id } = (await readCalculations(page)).find((c) => c.name === name)!
  await page.goto(`#/calculation/${id}`)
  await expect(heading(page, name)).toBeVisible()
}

test('saves to a new project, edits, and saves a copy to another project', async ({ page }, info) => {
  await importDemo(page)
  await resize(page, 360, 640)
  await page.goto('#/calculators/yarn')
  await fill(page, { 'Grams per skein': '50', 'Meters per skein': '100', 'Stitches per 10 cm': '20', 'Rows per 10 cm': '28' })
  await page.getByRole('button', { name: 'Add a part' }).tap()
  await fill(page, { 'Width, cm': '50', 'Length, cm': '60' })
  const standalone = await page.evaluate(() => localStorage.getItem('yarn-calculator'))

  // Cancelling, or going back, saves nothing.
  await tapAction(page, 'Save to project')
  await expect(dialog(page).getByLabel('Name of the calculation')).toHaveValue('Yarn')
  await expect(dialog(page).getByRole('combobox', { name: 'Project', exact: true }).locator('option')).toHaveText(['Demo sweater', 'New project'])
  await checkLayout(page)
  await page.keyboard.press('Escape')
  await expect(dialog(page)).toHaveCount(0)
  await tapAction(page, 'Save to project')
  await dialog(page).getByRole('combobox', { name: 'Project', exact: true }).selectOption('New project')
  const confirm = dialog(page).getByRole('button', { name: 'Save' })
  await expect(confirm).toBeDisabled()
  await dialog(page).getByLabel('Project name').fill('Blanket')
  await dialog(page).getByText('Embroidery').tap()
  await dialog(page).getByLabel('Name of the calculation').fill(' ')
  await expect(confirm).toBeDisabled()
  await dialog(page).getByLabel('Name of the calculation').fill('Main yarn')
  await checkLayout(page)
  await page.screenshot({ path: info.outputPath('save-dialog.png') })
  await confirm.tap()

  await expect(heading(page, 'Main yarn')).toBeVisible()
  await expect(page.getByText('in the project “Blanket”')).toBeVisible()
  const update = page.getByRole('button', { name: 'Save', exact: true })
  await expect(update).toBeDisabled()
  await expect(page.getByRole('button', { name: 'Discard changes' })).toHaveCount(0)
  await checkLayout(page)

  // Saving again updates the same calculation.
  await fill(page, { 'Safety margin, %': '20' })
  await expect(page.getByRole('button', { name: 'Discard changes' })).toHaveCount(1)
  await checkLayout(page)
  await tapAction(page, 'Save')
  await expect(update).toBeDisabled()
  let saved = (await readCalculations(page)).filter((c) => c.name === 'Main yarn')
  expect(saved.map((c) => c.inputs.margin)).toEqual(['20'])

  // A copy takes the changes along, and the original stays as it was saved.
  await fill(page, { 'Safety margin, %': '30' })
  await tapAction(page, 'Save as copy')
  await expect(dialog(page).getByLabel('Name of the calculation')).toHaveValue('Main yarn (copy)')
  await expect(dialog(page).getByRole('combobox', { name: 'Project', exact: true }).locator('option:checked')).toHaveText('Blanket')
  await dialog(page).getByRole('combobox', { name: 'Project', exact: true }).selectOption('Demo sweater')
  await dialog(page).getByRole('button', { name: 'Save' }).tap()
  await expect(heading(page, 'Main yarn (copy)')).toBeVisible()
  await expect(page.getByText('in the project “Demo sweater”')).toBeVisible()
  await expect(page.getByLabel('Safety margin, %')).toHaveValue('30')
  await openSaved(page, 'Main yarn')
  await expect(page.getByLabel('Safety margin, %')).toHaveValue('20')
  await expect(page.getByText('unsaved changes')).toHaveCount(0)

  // None of this changed the calculator without a project.
  expect(await page.evaluate(() => localStorage.getItem('yarn-calculator'))).toBe(standalone)
  await page.goto('#/calculators/yarn')
  await expect(page.getByLabel('Safety margin, %')).toHaveValue('10')
})

test('asks about the swatch of a saved calculation too, and forgets it with the changes', async ({ page }) => {
  await importDemo(page)
  await openSaved(page, 'Body yarn')
  const saved = await readCalculations(page)
  const hint = page.locator('.swatch-note')
  await fill(page, { 'Swatch width, cm': '15', 'Swatch height, cm': '15', 'Swatch weight, g': '12' })
  await expect(hint).toHaveCount(0)
  await fill(page, { 'Meters per skein': '777' })
  await expect(hint).toHaveCount(1)
  await page.reload()
  await expect(hint).toHaveCount(1)
  await hint.getByRole('button', { name: 'The swatch is right' }).tap()
  await expect(hint).toHaveCount(0)
  page.once('dialog', (d) => void d.accept())
  await page.locator('.calculator-actions').getByRole('button', { name: 'Discard changes' }).tap()
  await expect(page.getByLabel('Meters per skein')).not.toHaveValue('777')
  await expect(hint).toHaveCount(0)
  expect(await readCalculations(page)).toEqual(saved)
})

test('keeps unsaved changes until they are saved or discarded', async ({ page }, info) => {
  await importDemo(page)
  await resize(page, 360, 640)
  await openSaved(page, 'Body yarn')
  const margin = page.getByLabel('Safety margin, %')
  const note = page.locator('.note')
  const drafts = () => page.evaluate(() => Object.keys(localStorage).filter((key) => key.includes('draft')))
  expect(await drafts()).toEqual([])
  await margin.fill('25')
  // Typing the old value again leaves nothing to save.
  await margin.fill('10')
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeDisabled()
  expect(await drafts()).toEqual([])

  await margin.fill('25')
  await page.reload()
  await expect(margin).toHaveValue('25')
  await expect(note).toContainText('unsaved changes from last time')
  await checkLayout(page)
  await page.screenshot({ path: info.outputPath('restored.png') })
  page.once('dialog', (d) => void d.dismiss())
  await note.getByRole('button', { name: 'Discard changes' }).tap()
  await expect(margin).toHaveValue('25')
  page.once('dialog', (d) => void d.accept())
  await note.getByRole('button', { name: 'Discard changes' }).tap()
  await expect(margin).toHaveValue('10')
  await expect(note).toHaveCount(0)
  expect(await drafts()).toEqual([])

  await margin.fill('35')
  await page.reload()
  await tapAction(page, 'Save')
  await expect(note).toHaveCount(0)
  expect(await drafts()).toEqual([])
  await page.reload()
  await expect(margin).toHaveValue('35')
  await expect(note).toHaveCount(0)
})

test('tells in the calculator if a calculation was saved with other formulas', async ({ page }) => {
  await importDemo(page)
  await resize(page, 360, 640)
  await openSaved(page, 'Body yarn')
  await expect(page.locator('.note')).toHaveCount(0)
  await openSaved(page, 'From a newer version')
  await expect(page.locator('.note')).toContainText('Created with a newer version')
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeDisabled()
  await checkLayout(page)

  await setFormulaVersion(page, 'Body yarn', 0)
  await openSaved(page, 'Body yarn')
  await page.reload()
  await expect(page.locator('.note')).toContainText('Formulas have improved since this was saved')
  await tapAction(page, 'Save')
  await expect(page.locator('.note')).toHaveCount(0)
  await page.goto('#/calculation/nothing')
  await expect(page.getByText('This item no longer exists.')).toBeVisible()
})

test('fits a small phone in Ukrainian', async ({ page }, info) => {
  await importDemo(page)
  await resize(page, 360, 640)
  await page.getByLabel('Language').selectOption('uk')
  await page.goto('#/calculators/yarn')
  await checkLayout(page)
  await tapAction(page, 'Зберегти в проєкт')
  await dialog(page).getByRole('combobox', { name: 'Проєкт', exact: true }).selectOption('Новий проєкт')
  await checkLayout(page)
  await page.screenshot({ path: info.outputPath('save-dialog-uk.png') })
  await page.keyboard.press('Escape')

  // With both notes: made by a newer version, and changed since.
  await openSaved(page, 'From a newer version')
  await page.getByLabel('Запас, %').fill('25')
  await page.reload()
  await expect(page.locator('.note')).toHaveCount(2)
  await checkLayout(page)
  await page.screenshot({ path: info.outputPath('saved-uk-top.png') })
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight))
  await page.screenshot({ path: info.outputPath('saved-uk-actions.png') })
  await tapAction(page, 'Зберегти як копію')
  await checkLayout(page)
})

test('keeps the ids of the saved parts when a draft is opened again', async ({ page }) => {
  await importDemo(page)
  const before = (await readCalculations(page)).find((c) => c.inputs.pieces.length > 1)!
  const [first, ...others] = before.inputs.pieces
  await openSaved(page, before.name)
  const parts = page.locator('.piece')
  await parts.first().locator('summary').tap()
  await parts.first().getByRole('button', { name: 'Delete' }).tap()
  await expect(parts).toHaveCount(others.length)
  // As if the app was closed and opened again, twice.
  for (let i = 0; i < 2; i++) {
    await page.reload()
    await expect(page.getByText('Your unsaved changes from last time are back.')).toBeVisible()
    await expect(parts).toHaveCount(others.length)
  }
  await tapAction(page, 'Save')
  await expect(page.getByText('Saved.', { exact: true })).toBeVisible()
  const after = (await readCalculations(page)).find((c) => c.id === before.id)!
  expect(after.inputs.pieces).toEqual(others)
  expect(after.inputs.pieces.map((p) => p.id)).not.toContain(first!.id)
})
