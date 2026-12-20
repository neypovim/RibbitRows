import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import { SWEATER_INPUTS } from '../test-support/calculations'
import { checkLayout, resize } from './layout'

const v2 = JSON.parse(readFileSync('test-support/backup-v2.json', 'utf8'))
const file = (content: object) => ({ name: 'backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(content)) })

test('imports backups with and without yarn calculations, and compares them in a conflict', async ({ page }, info) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await resize(page, 360, 640)
  await page.goto('')
  const input = page.locator('input[type=file]')
  await input.setInputFiles(file(v2))
  await expect(page.getByText(`Imported “${v2.project.name}”.`)).toBeVisible()

  const calculation = (n: number, formulaVersion: number) => ({
    id: `calculation-${n}`, projectId: v2.project.id, name: `Yarn ${n}`, order: n, inputs: SWEATER_INPUTS, formulaVersion, updatedAt: 1,
  })
  // The second one was made by a newer version of the app.
  const calculations = [calculation(0, 1), calculation(1, 99)]
  const v3 = { ...v2, schemaVersion: 3, project: { ...v2.project, updatedAt: v2.project.updatedAt + 1 }, calculations }
  await input.setInputFiles(file({ ...v3, calculations: [{ ...calculations[0], inputs: {} }] }))
  await expect(page.getByText('This is not a valid Ribbit Rows backup.')).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCount(0)

  await input.setInputFiles(file(v3))
  const versions = page.getByRole('dialog').locator('.version')
  await expect(versions.nth(0)).toContainText('Yarn calculations: 0')
  await expect(versions.nth(1)).toContainText('Yarn calculations: 2')
  await checkLayout(page)
  await page.screenshot({ path: info.outputPath('conflict.png') })
  await page.getByRole('button', { name: 'Take imported' }).tap()
  await expect(page.getByRole('dialog')).toHaveCount(0)

  await page.getByRole('link', { name: v2.project.name }).click()
  await page.getByRole('button', { name: 'Export backup' }).tap()
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Save file' }).tap()
  const exported = JSON.parse(readFileSync(await (await download).path(), 'utf8'))
  expect(exported.schemaVersion).toBe(3)
  expect(exported.calculations).toEqual(calculations)
  expect(errors).toEqual([])
})

// The app does not offer counters for embroidery, but an imported file may have them.
for (const [craft, counted] of [['knitting', false], ['knitting', true], ['embroidery', false], ['embroidery', true]] as const)
  test(`shows what an import of ${craft} would replace${counted ? ', with counters' : ''}`, async ({ page }, info) => {
    await resize(page, 360, 640)
    await page.goto('')
    await page.getByLabel('Language').selectOption('uk')
    const input = page.locator('input[type=file]')
    const marks = [{ id: 'a', text: 'Почати зменшення', row: 1 }, { id: 'b', text: 'Прибавка', every: 2, from: 1 }]
    const [chart, ...others] = v2.charts
    const project = { ...v2.project, craft }
    const palette = v2.cells[0].palette.map((e: object, i: number) => (i < 3 ? { ...e, thread: { code: '310' } } : e))
    const cells = [{ ...v2.cells[0], palette }]
    const counters = counted ? [{ id: 'k', projectId: project.id, name: 'Рукав', order: 0, rows: 116 }] : []
    const progress = [...v2.progress, ...counters.map((c) => ({ chartId: c.id, kind: 'rows', completedRows: [1, 2], currentRow: 3, stitchesDone: 0 }))]
    await input.setInputFiles(file({ ...v2, schemaVersion: 6, project, calculations: [], charts: [{ ...chart, marks }, ...others], cells, counters, progress }))
    await expect(page.getByText(`Імпортовано «${v2.project.name}».`)).toBeVisible()

    // A newer backup without marks and threads.
    const newer = file({ ...v2, project: { ...project, updatedAt: project.updatedAt + 1 } })
    await input.setInputFiles(newer)
    const versions = page.getByRole('dialog').locator('.version')
    await expect(versions.nth(0)).toContainText('Міток: 2')
    await expect(versions.nth(1)).toContainText('Міток: 0')
    // Knitting has no threads.
    await expect(versions.getByText('Ниток:')).toHaveText(craft === 'embroidery' ? ['Ниток: 3', 'Ниток: 0'] : [])
    await expect(versions.getByText('Лічильників:')).toHaveText(counted ? ['Лічильників: 1', 'Лічильників: 0'] : [])
    const dialog = page.getByRole('dialog')
    for (const [language, warning, labels] of [
      ['uk', 'Це не можна скасувати.', ['Залишити мою', 'Залишити обидві', 'Взяти імпортовану']],
      ['en', 'This cannot be undone.', ['Keep mine', 'Keep both', 'Take imported']],
    ] as const) {
      if (language === 'en') {
        await page.keyboard.press('Escape')
        await page.getByLabel('Мова').selectOption('en')
        await input.setInputFiles(newer)
        await expect(versions.nth(0)).toContainText('Marks: 2')
      }
      for (const [width, height] of [[360, 640], [320, 568]] as const) {
        await resize(page, width, height)
        await checkLayout(page)
        await page.screenshot({ path: info.outputPath(`${craft}-${counted}-${language}-${width}.png`) })
        // All of it without scrolling.
        expect(await dialog.evaluate((e) => e.scrollTop)).toBe(0)
        await expect(dialog.getByText(warning)).toBeInViewport({ ratio: 1 })
        // Taking a backup without counters would delete those on the device.
        await expect(dialog.getByRole('alert')).toHaveText(counted ? [language === 'uk' ? /У копії немає лічильників.*\(1\) буде видалено/ : /no counters.*\(1\) are deleted/] : [])
        for (const name of labels) await expect(dialog.getByRole('button', { name })).toBeInViewport({ ratio: 1 })
        expect(await dialog.evaluate((e) => e.scrollHeight - e.clientHeight)).toBeLessThanOrEqual(0)
      }
    }
  })
