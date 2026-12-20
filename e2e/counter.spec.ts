import { readFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import { checkLayout, resize } from './layout'
import { seed } from './seed'

const dialog = (page: Page) => page.getByRole('dialog')
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const card = (page: Page, name: string) => page.locator('.card', { has: page.getByRole('link', { name, exact: true }) })
const rowNumber = (page: Page) => page.locator('.counter.lime .counter-value')
const stitchNumber = (page: Page) => page.locator('.counter.cream .counter-value')

const LONG = 'Прибавка: по одній з кожного боку, через одну від краю, перехресною, щоб не було дірочки'

/** All that can be read, or heard with a screen reader. */
const allText = (page: Page) =>
  page.locator('main').evaluate((e) => [(e as HTMLElement).innerText, ...[...e.querySelectorAll('*')].flatMap((x) => [x.getAttribute('aria-label'), x.getAttribute('title'), x.matches('.sr-only') ? x.textContent : ''])].join('\n'))

async function openProject(page: Page, language: 'uk' | 'en' = 'en') {
  await seed(page)
  await resize(page, 360, 640)
  if (language === 'en') await page.getByLabel('Мова').selectOption('en')
  await page.goto('#/project/a')
}
async function add(page: Page, fields: Record<string, string>) {
  await button(page, 'Add counter').tap()
  for (const [label, value] of Object.entries(fields)) await dialog(page).getByLabel(label).fill(value)
  await dialog(page).getByRole('button', { name: 'Save' }).tap()
  await expect(dialog(page)).toHaveCount(0)
}
async function exportProject(page: Page) {
  await button(page, 'Export backup').tap()
  const download = page.waitForEvent('download')
  await button(page, 'Save file').tap()
  return JSON.parse(readFileSync(await (await download).path(), 'utf8'))
}

test('counts rows without an end, and never mentions stitches', async ({ page }, info) => {
  await openProject(page)
  await expect(page.getByText('No counters yet.')).toBeVisible()
  await button(page, 'Add counter').tap()
  const save = dialog(page).getByRole('button', { name: 'Save' })
  await expect(save).toBeDisabled()
  await checkLayout(page)
  await page.screenshot({ path: info.outputPath('add.png') })
  await page.keyboard.press('Escape')
  await expect(dialog(page)).toHaveCount(0)

  await add(page, { 'Name of the counter': ' Scarf ' })
  await expect(card(page, 'Scarf')).toContainText('Completed rows: 0')
  await checkLayout(page)
  await page.screenshot({ path: info.outputPath('project.png'), fullPage: true })
  await card(page, 'Scarf').getByRole('link', { name: 'Open' }).tap()

  await expect(rowNumber(page)).toHaveText('1')
  await expect(button(page, '−1 row')).toBeDisabled()
  await expect(button(page, 'Undo')).toBeDisabled()
  // Quick taps are all counted.
  for (let i = 0; i < 5; i++) await button(page, '+1 row').tap()
  await expect(rowNumber(page)).toHaveText('6')
  await button(page, '−1 row').tap()
  await expect(rowNumber(page)).toHaveText('5')
  await expect(page.getByText('Completed rows: 4')).toBeVisible()
  await button(page, 'Undo').tap()
  await expect(rowNumber(page)).toHaveText('6')
  await expect(page.getByRole('progressbar')).toHaveCount(0)
  expect(await allText(page)).not.toMatch(/stitch/i)

  await page.reload()
  await expect(rowNumber(page)).toHaveText('6')
  await expect(page.locator('.status')).toHaveText('Row 6')
  await page.getByRole('link', { name: 'Back' }).tap()
  await expect(card(page, 'Scarf')).toContainText('Completed rows: 5')
  const file = await exportProject(page)
  expect(file.schemaVersion).toBe(6)
  expect(file.counters).toMatchObject([{ name: 'Scarf' }])
})

test('counts a known number of rows and stitches, and keeps all rows when it gets shorter', async ({ page }) => {
  await openProject(page)
  await button(page, 'Add counter').tap()
  await dialog(page).getByLabel('Name of the counter').fill('Back')
  await dialog(page).getByLabel('Rows in all').fill('12')
  await dialog(page).getByLabel('Stitches in every row').fill('3')
  const start = dialog(page).getByLabel('Row you are in now')
  for (const bad of ['13', '0', '', '1.5']) {
    await start.fill(bad)
    await expect(dialog(page).getByRole('alert')).toBeVisible()
    await expect(dialog(page).getByRole('button', { name: 'Save' })).toBeDisabled()
  }
  await start.fill('10')
  await dialog(page).getByLabel('Side of row 1').selectOption('Right side')
  await dialog(page).getByRole('button', { name: 'Save' }).tap()
  await card(page, 'Back').getByRole('link', { name: 'Open' }).tap()

  await expect(page.locator('.status')).toHaveText('Row 10 · 0 / 3 stitches · → wrong side')
  await button(page, '+1 stitch').tap()
  await button(page, '+1 stitch').tap()
  await expect(stitchNumber(page)).toHaveText('3')

  // Shorter than what is done already.
  await button(page, 'Counter settings').tap()
  await expect(dialog(page).getByLabel('Row you are in now')).toHaveCount(0)
  await dialog(page).getByLabel('Rows in all').fill('8')
  await expect(dialog(page)).toContainText('No row is lost')
  await dialog(page).getByLabel('Stitches in every row').fill('2')
  await expect(dialog(page)).toContainText('no longer be counted: 1')
  await dialog(page).getByRole('button', { name: 'Save' }).tap()
  await expect(page.locator('.status')).toHaveText('All rows are complete!')
  await expect(rowNumber(page)).toHaveText('10')
  await expect(button(page, 'Finish row')).toBeDisabled()

  // Longer again: it goes on in the same row.
  await button(page, 'Counter settings').tap()
  await dialog(page).getByLabel('Rows in all').fill('11')
  await dialog(page).getByRole('button', { name: 'Save' }).tap()
  await expect(page.locator('.status')).toHaveText('Row 10 · 1 / 2 stitches · → wrong side')
  await button(page, '+1 stitch').tap()
  await expect(page.locator('.status')).toHaveText('Row 11 · 0 / 2 stitches · ← right side')
  await button(page, 'Finish row').tap()
  await expect(page.locator('.status')).toHaveText('All rows are complete!')
  await button(page, 'Undo').tap()
  await expect(rowNumber(page)).toHaveText('11')

  await page.getByRole('link', { name: 'Back' }).tap()
  await expect(card(page, 'Back')).toContainText('Rows: 10 / 11')
  // Deleting asks first, and leaves the chart alone.
  page.once('dialog', (d) => d.dismiss())
  await card(page, 'Back').getByRole('button', { name: 'Delete' }).tap()
  await expect(card(page, 'Back')).toHaveCount(1)
  page.once('dialog', (d) => d.accept())
  await card(page, 'Back').getByRole('button', { name: 'Delete' }).tap()
  await expect(card(page, 'Back')).toHaveCount(0)
  await expect(card(page, 'Схема A')).toContainText('Rows: 40 / 106')
})

test('is not offered for embroidery', async ({ page }) => {
  await openProject(page)
  await page.goto('#/project/b')
  await expect(page.getByRole('heading', { name: 'Pattern charts' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Counters' })).toHaveCount(0)
  await expect(button(page, 'Add counter')).toHaveCount(0)
})

for (const language of ['uk', 'en'] as const)
  test(`fits every screen in ${language}`, async ({ page }, info) => {
    await openProject(page, language)
    // Large numbers, and names that are too long for the header.
    const file = {
      ...JSON.parse(readFileSync('test-support/backup-v2.json', 'utf8')), schemaVersion: 6, calculations: [],
    }
    const name = 'Лівий рукав светра з дуже довгою назвою, яка не вміщується'
    const counters = [
      { id: 'k1', projectId: file.project.id, name, order: 0, rows: 1888, firstRowSide: 'wrong' },
      { id: 'k2', projectId: file.project.id, name, order: 1, rows: 1888, stitches: 1888, firstRowSide: 'right' },
      { id: 'k3', projectId: file.project.id, name: 'Шарф', order: 2 },
      { id: 'k4', projectId: file.project.id, name: 'Манжет', order: 3, rows: 9, firstRowSide: 'right', marks: [{ id: 'm', text: LONG, every: 2, from: 2 }] },
      { id: 'k5', projectId: file.project.id, name: 'Шапка', order: 4, stitches: 1888, marks: [{ id: 'm', text: LONG, every: 2, from: 2 }] },
    ]
    const rows = Array.from({ length: 1087 }, (_, i) => i + 1)
    const progress = [...file.progress, ...counters.map((c) => ({ chartId: c.id, kind: 'rows', completedRows: c.id === 'k4' ? [1] : rows, currentRow: c.id === 'k4' ? 2 : 1088, stitchesDone: c.stitches ? 1087 : 0 }))]
    await page.goto('#/')
    await page.locator('input[type=file]').setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ ...file, counters, progress })) })
    await expect(page.locator('.project-card')).toHaveCount(4)
    for (const { id } of counters) {
      await page.goto(`#/counter/${id}`)
      await expect(rowNumber(page)).toHaveText(id === 'k4' ? '2' : '1088')
      await expect(page.locator('.mark-banner')).toHaveCount('k4 k5'.includes(id) ? 1 : 0)
      for (const [width, height] of [[320, 568], [360, 640], [412, 915], [412, 640], [568, 320], [740, 360], [640, 280], [768, 1024], [1280, 800]] as const) {
        await resize(page, width, height)
        await checkLayout(page)
        const problems = await page.evaluate(() => {
          const boxes = [...document.querySelectorAll<HTMLElement>('.counter, .tracker-line, .mark-banner, .controls button, .tracker-head')].map((e) => ({ name: e.className, box: e.getBoundingClientRect() }))
          const found = boxes.filter(({ box }) => box.top < 0 || box.left < 0 || box.right > innerWidth || box.bottom > innerHeight).map(({ name }) => `${name} is cut`)
          for (const [i, a] of boxes.entries()) for (const b of boxes.slice(i + 1))
            if (a.box.left < b.box.right - 1 && b.box.left < a.box.right - 1 && a.box.top < b.box.bottom - 1 && b.box.top < a.box.bottom - 1) found.push(`${a.name} overlaps ${b.name}`)
          // The numbers are large, and use all of the space.
          const body = document.querySelector('.count-body')!.getBoundingClientRect()
          const part = innerWidth > innerHeight && innerHeight <= 560 ? 0.45 : 0.99
          for (const selector of ['.counters', '.controls'])
            if (document.querySelector(selector)!.getBoundingClientRect().width < body.width * part) found.push(`${selector} is too narrow`)
          for (const e of document.querySelectorAll('.counter-value')) if (parseFloat(getComputedStyle(e).fontSize) < 36) found.push('a number is too small')
          for (const e of document.querySelectorAll<HTMLElement>('.counter'))
            for (const part of e.querySelectorAll('span')) if (part.getBoundingClientRect().right > e.getBoundingClientRect().right) found.push(`${part.className} sticks out`)
          return found
        })
        expect(problems, `${id} at ${width} x ${height}`).toEqual([])
        await page.screenshot({ path: info.outputPath(`${id}-${width}x${height}.png`) })
      }
      if (id !== 'k2' && id !== 'k5') expect(await allText(page)).not.toMatch(/stitch|пет[ле]/i)
    }
    await resize(page, 320, 568)
    await page.goto(`#/project/${file.project.id}`)
    await checkLayout(page)
    await page.getByRole('button', { name: language === 'uk' ? 'Додати лічильник' : 'Add counter' }).tap()
    await checkLayout(page)
    await page.screenshot({ path: info.outputPath('dialog-320.png') })
  })
