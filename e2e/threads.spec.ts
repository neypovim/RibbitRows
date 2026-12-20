import { expect, test, type Page } from '@playwright/test'
import { FROG_PALETTE, frogData } from '../test-support/cells'
import { checkLayout, resize } from './layout'
import { seedFrog } from './seed'

const legend = (page: Page, name: string) => page.locator('.legend').getByRole('button', { name: new RegExp(`^${name}[,:]`) })
const code = (page: Page, name: string) => page.getByLabel(`Code: ${name}`)
const dialog = (page: Page) => page.getByRole('dialog')
const cells = (n: number) => frogData().filter((v) => v === n).length
const openThreads = (page: Page) => page.getByRole('button', { name: 'Threads', exact: true }).tap()
const close = (page: Page) => dialog(page).getByRole('button', { name: 'Close' }).tap()

const storedCodes = (page: Page) =>
  page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve) => {
      const open = indexedDB.open('ribbit-rows')
      open.onsuccess = () => resolve(open.result)
    })
    const cells = await new Promise<any>((resolve) => {
      const request = db.transaction('cells').objectStore('cells').get('c')
      request.onsuccess = () => resolve(request.result)
    })
    db.close()
    return cells.palette.map((e: { thread?: { code: string } }) => e.thread?.code ?? null) as (string | null)[]
  })

test('takes a thread code for every color, and shows it in the legend', async ({ page }, info) => {
  await resize(page, 360, 640)
  await seedFrog(page, 'embroidery')
  await page.goto('#/chart/c/cells')
  await checkLayout(page)
  await openThreads(page)
  await expect(dialog(page).getByRole('status')).toHaveText('Colors with a thread: 0 of 5')
  await expect(dialog(page).getByRole('listitem').first()).toContainText(`Stitches: ${cells(1)}`)

  // Enter goes on to the next color.
  await code(page, 'lime').fill(' 310 ')
  await code(page, 'lime').press('Enter')
  await expect(code(page, 'green')).toBeFocused()
  await page.keyboard.type('blanc')
  // Text is undone here, not the chart.
  await page.keyboard.press('Control+z')
  await code(page, 'green').fill('blanc')
  await code(page, 'ink').fill('123456789012345')
  await expect(code(page, 'ink')).toHaveValue('123456789012')
  await code(page, 'ink').fill('   ')
  await code(page, 'coral').fill('310')
  await code(page, 'coral').press('Enter')
  await expect(dialog(page).getByRole('status')).toHaveText('Colors with a thread: 3 of 5')
  await expect(code(page, 'lime')).toHaveValue('310')
  await expect(code(page, 'green')).toHaveValue('BLANC')
  await expect(dialog(page).getByText(`Same thread: lime. Stitches together: ${cells(1) + cells(5)}.`)).toBeVisible()
  await expect.poll(() => storedCodes(page)).toEqual(['310', 'blanc', null, null, '310'])
  for (const [width, height] of [[320, 568], [844, 390], [360, 640]] as const) {
    await resize(page, width, height)
    await checkLayout(page)
    await expect(dialog(page).getByRole('button', { name: 'Close' })).toBeInViewport({ ratio: 1 })
    await page.screenshot({ path: info.outputPath(`threads-${width}.png`) })
  }

  // A code that is still being typed counts, too.
  await code(page, 'cream').fill('B5200')
  await close(page)
  await expect(dialog(page)).toHaveCount(0)
  await expect(legend(page, 'cream')).toHaveText(`4B5200${cells(4)}`)
  await expect(legend(page, 'green')).toHaveAccessibleName(`green, Code BLANC: ${cells(2)} stitches`)
  await expect(legend(page, 'ink')).toHaveText(`3${cells(3)}`)
  for (const [width, height] of [[320, 568], [1280, 800], [844, 390], [360, 640]] as const) {
    await resize(page, width, height)
    await checkLayout(page)
    expect(await legend(page, 'cream').locator('strong').evaluate((e) => e.scrollWidth - e.clientWidth)).toBe(0)
    await page.screenshot({ path: info.outputPath(`legend-${width}.png`) })
  }

  await page.keyboard.press('Control+z')
  await expect(legend(page, 'cream')).toHaveText(`4${cells(4)}`)
  await expect.poll(() => storedCodes(page)).toEqual(['310', 'blanc', null, null, '310'])

  // A new color needs a new thread. Undoing brings both back.
  await legend(page, 'lime').tap()
  await page.getByRole('button', { name: 'Replace color' }).tap()
  await page.getByLabel('Other color…').fill('#123456')
  const toast = page.locator('.toast')
  await expect(toast).toContainText('Thread removed: 310.')
  await expect.poll(() => storedCodes(page)).toEqual([null, 'blanc', null, null, '310'])
  await toast.getByRole('button', { name: 'Undo' }).tap()
  await expect.poll(() => storedCodes(page)).toEqual(['310', 'blanc', null, null, '310'])

  await page.reload()
  await openThreads(page)
  await code(page, 'lime').fill('')
  await page.keyboard.press('Escape')
  await expect(dialog(page)).toHaveCount(0)
  await expect.poll(() => storedCodes(page)).toEqual([null, 'blanc', null, null, '310'])
})

test('fits a very small phone in Ukrainian', async ({ page }, info) => {
  await resize(page, 320, 568)
  await seedFrog(page, 'embroidery')
  await page.getByLabel('Language').selectOption('uk')
  await page.goto('#/chart/c/cells')
  await checkLayout(page)
  await page.screenshot({ path: info.outputPath('editor-uk-320.png') })
  await page.getByRole('button', { name: 'Нитки', exact: true }).tap()
  await page.getByLabel('Код: lime').fill('b5200')
  await page.getByLabel('Код: coral').fill('B5200')
  await expect(dialog(page).getByText('Та сама нитка: coral')).toHaveCount(0)
  await page.getByLabel('Код: coral').press('Enter')
  await expect(dialog(page).getByText('Та сама нитка: coral')).toHaveCount(1)
  await checkLayout(page)
  expect(await dialog(page).evaluate((e) => [e, ...e.querySelectorAll('li, input')].filter((x) => x.scrollWidth > x.clientWidth + 1).length)).toBe(0)
  await page.screenshot({ path: info.outputPath('threads-uk.png') })
  await dialog(page).getByRole('button', { name: 'Закрити' }).tap()
  await checkLayout(page)
  await page.screenshot({ path: info.outputPath('legend-uk.png') })
})

test('lists as many colors as it counts, and says when some are below', async ({ page }, info) => {
  // No cell has the last seven.
  const unused = Array.from({ length: 7 }, (_, i) => ({ id: `unused${i}`, name: `unused ${i + 1}`, color: `#80${i}080` }))
  await resize(page, 412, 1000)
  await seedFrog(page, 'embroidery', [...FROG_PALETTE, ...unused])
  await page.goto('#/chart/c/cells')
  await openThreads(page)
  const rows = dialog(page).getByRole('listitem')
  const more = dialog(page).locator('.more-below')
  await expect(rows).toHaveCount(12)
  await expect(dialog(page).getByRole('status')).toHaveText('Colors with a thread: 0 of 12')
  await expect(rows.last()).toContainText('Stitches: 0')
  // The list ends between two colors here, and looked complete with 11 of them.
  await expect(rows.nth(10)).toBeInViewport({ ratio: 1 })
  await expect(more).toHaveText('↓ More below: 1')
  await page.screenshot({ path: info.outputPath('below.png') })
  await rows.last().scrollIntoViewIfNeeded()
  await expect(rows.last()).toBeInViewport({ ratio: 0.99 })
  await expect(more).toHaveCount(0)

  // It follows the window, and the rows that grow.
  await resize(page, 320, 568)
  await expect(more).toHaveCount(1)
  await checkLayout(page)
  await page.screenshot({ path: info.outputPath('below-320.png') })
  await resize(page, 412, 1100)
  await expect(more).toHaveCount(0)
  for (const { name } of unused) await code(page, name).fill('310')
  await code(page, 'unused 7').press('Enter')
  await expect(dialog(page).getByRole('status')).toHaveText('Colors with a thread: 7 of 12')
  await expect(rows).toHaveCount(12)
  await expect(more).toHaveCount(1)
  await page.keyboard.press('Escape')
  await expect(dialog(page)).toHaveCount(0)
})

for (const [language, threads, label] of [['en', 'Threads', 'Stitches'], ['uk', 'Нитки', 'Стібки']] as const)
  test(`does not break words in the list at 320 px in ${language}`, async ({ page }, info) => {
    await resize(page, 320, 568)
    await seedFrog(page, 'embroidery')
    await page.getByLabel('Language').selectOption(language)
    await page.goto('#/chart/c/cells')
    await page.getByRole('button', { name: threads, exact: true }).tap()
    await expect(dialog(page).getByRole('listitem').first()).toContainText(label)
    await checkLayout(page)
    await page.screenshot({ path: info.outputPath(`words-${language}.png`) })
    const broken = await dialog(page).evaluate((element) => {
      const words: string[] = []
      const texts = document.createTreeWalker(element, NodeFilter.SHOW_TEXT)
      while (texts.nextNode()) {
        const node = texts.currentNode as Text
        for (const { 0: word, index } of node.data.matchAll(/\S+/g)) {
          const range = document.createRange()
          range.setStart(node, index)
          range.setEnd(node, index + word.length)
          if (new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size > 1) words.push(word)
        }
      }
      return words
    })
    expect(broken).toEqual([])
  })

test('leaves knitting as it was', async ({ page }) => {
  await seedFrog(page)
  await page.goto('#/chart/c/cells')
  await expect(page.getByRole('button', { name: 'Replace color' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Threads' })).toHaveCount(0)
})
