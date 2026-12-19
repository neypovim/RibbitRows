import { expect, test, type Page } from '@playwright/test'
import { GRID, generateChart } from '../test-support/chart'

const DAY = 24 * 60 * 60 * 1000

/** Three projects as in the mockup: in progress with a backup due, just started, and finished. */
async function seed(page: Page) {
  await page.goto('')
  await page.getByLabel('Language').selectOption('uk')
  await expect(page.getByText('Проєктів ще немає')).toBeVisible()
  await page.evaluate(
    async ({ png, grid, day }) => {
      const blob = await (await fetch(`data:image/png;base64,${png}`)).blob()
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const open = indexedDB.open('ribbit-rows')
        open.onsuccess = () => resolve(open.result)
        open.onerror = () => reject(open.error)
      })
      const tx = db.transaction(['projects', 'charts', 'images', 'progress', 'localState'], 'readwrite')
      const now = Date.now()
      const add = (id: string, name: string, craft: string, rows: number, stitches: number, completed: number, done: number, age: number) => {
        tx.objectStore('projects').add({ id, name, craft, createdAt: now - 60 * day, updatedAt: now - age * day })
        tx.objectStore('localState').add({ projectId: id, lastExportedAt: id === 'a' ? now - 15 * day : now, reminderSnoozedUntil: 0 })
        tx.objectStore('images').add({ id: `i${id}`, projectId: id, blob, mimeType: 'image/png', width: 2176, height: 2284 })
        tx.objectStore('charts').add({
          id: `c${id}`, projectId: id, imageId: `i${id}`, name: 'Схема A', order: 0, rows, stitches,
          crop: [{ x: grid.left, y: grid.top }, { x: grid.right, y: grid.top }, { x: grid.right, y: grid.bottom }, { x: grid.left, y: grid.bottom }],
          firstRowEdge: 'bottom', stitchNumberingSide: 'right', firstRowDirection: 'rtl', alternating: true, rowOffset: 0, stitchOffset: 0,
        })
        tx.objectStore('progress').add({
          chartId: `c${id}`, kind: 'rows', completedRows: Array.from({ length: completed }, (_, i) => i + 1),
          currentRow: Math.min(completed + 1, rows), stitchesDone: done,
        })
      }
      add('a', 'Frog sweater', 'knitting', 106, 72, 40, 11, 1)
      add('b', 'Шапка з косами', 'embroidery', 74, 60, 8, 30, 3)
      add('c', 'Серветка', 'embroidery', 58, 40, 58, 40, 17)
      await new Promise((resolve, reject) => {
        tx.oncomplete = resolve
        tx.onerror = () => reject(tx.error)
      })
      db.close()
    },
    { png: generateChart([0xd9a92e, 0x24332a]).toString('base64'), grid: GRID, day: DAY },
  )
  await page.reload()
  await expect(page.locator('.project-card')).toHaveCount(3)
  await page.evaluate(() => document.fonts.ready)
}

/** Everything that can be tapped is at least 44 px in both directions, and nothing sticks out sideways. */
async function checkLayout(page: Page) {
  const problems = await page.evaluate(() => {
    const small = [...document.querySelectorAll<HTMLElement>('button, a, select, input:not([hidden])')]
      // The link of a card covers the whole card.
      .filter((e) => !e.closest('.project-card'))
      .map((e) => ({ name: e.getAttribute('aria-label') ?? e.textContent, box: e.getBoundingClientRect() }))
      .filter(({ box }) => box.width < 43.5 || box.height < 43.5)
      .map(({ name, box }) => `${name}: ${box.width} x ${box.height}`)
    const wide = document.documentElement.scrollWidth - innerWidth
    return wide > 0 ? [...small, `page is ${wide} px too wide`] : small
  })
  expect(problems).toEqual([])
}

test('projects page matches the mockup', async ({ page }, info) => {
  await seed(page)
  const card = (name: string) => page.locator('.project-card', { hasText: name })
  await expect(page.getByText('3 проєкти · все зберігається лише на цьому пристрої')).toBeVisible()
  await expect(card('Frog sweater').locator('.percent')).toHaveText('37%')
  await expect(card('Frog sweater')).toContainText('Ряд 41 з 106 · петля 12')
  await expect(card('Шапка з косами')).toContainText('стібок')
  await expect(card('Серветка')).toContainText('Усі ряди завершено!')
  await expect(card('Серветка').locator('.percent svg')).toBeVisible()
  await expect(card('Серветка').locator('.progress-frog')).toHaveCount(0)
  await expect(card('Frog sweater').locator('.progress-frog')).toBeVisible()

  for (const [width, height] of [[1280, 828], [390, 844], [320, 640]] as const) {
    await page.setViewportSize({ width, height })
    await checkLayout(page)
    await page.screenshot({ path: info.outputPath(`projects-${width}.png`), fullPage: true })
  }

  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByRole('link', { name: 'Frog sweater', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Frog sweater' })).toBeVisible()
  await checkLayout(page)
  await page.screenshot({ path: info.outputPath('project.png'), fullPage: true })
  await page.getByRole('link', { name: 'Назад' }).click()

  await page.getByRole('button', { name: 'Новий проєкт' }).click()
  await expect(page.getByLabel('Назва проєкту')).toBeFocused()
  await page.getByLabel('Назва проєкту').fill('Шарф')
  await page.getByText('Вишивка', { exact: true }).last().click()
  await expect(page.getByRole('radio', { name: 'Вишивка' })).toBeChecked()

  await expect(page.locator('.reminder')).toContainText('Frog sweater')
  await page.getByRole('button', { name: 'Нагадати за 3 дні' }).click()
  await expect(page.locator('.reminder')).toHaveCount(0)

  // All three fonts come with the app, the Cyrillic one included.
  const fonts = await page.evaluate(() => [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family.replaceAll('"', '')))
  expect(new Set(fonts)).toEqual(new Set(['Bricolage Grotesque', 'DM Sans', 'Ubuntu Sans']))
})

test('tracker matches the mockup', async ({ page }, info) => {
  await seed(page)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('#/chart/ca')
  const row = page.locator('.counter.lime')
  const stitch = page.locator('.counter.cream')
  await expect(row).toContainText('41')
  await expect(stitch).toContainText('12')
  await expect(page.locator('.tracker-line')).toContainText('Справа наліво · лицьовий ряд')
  await expect(page.locator('.tracker-line')).toContainText('✓ 11 / 72')
  expect(await row.locator('.counter-value').evaluate((e) => getComputedStyle(e).fontSize)).toBe('80px')
  await page.evaluate(() => document.fonts.ready)

  const canvas = page.locator('.zoom-canvas')
  for (const [width, height] of [[390, 844], [360, 640], [844, 390], [1280, 828]] as const) {
    await page.setViewportSize({ width, height })
    await checkLayout(page)
    const chart = (await canvas.boundingBox())!
    expect(chart.height, `chart height at ${width} x ${height}`).toBeGreaterThan(170)
    // The controls stay on the screen, shadow included.
    const add = (await page.locator('.controls .finish').boundingBox())!
    expect(add.y + add.height + 4).toBeLessThanOrEqual(height)
    await page.getByRole('button', { name: 'Поточна петля' }).click()
    await page.screenshot({ path: info.outputPath(`tracker-${width}x${height}.png`) })
  }
  await page.setViewportSize({ width: 390, height: 844 })

  // Numbers beside the chart are not cells.
  const box = (await canvas.boundingBox())!
  await canvas.tap({ position: { x: box.width - 10, y: box.height / 2 } })
  await canvas.tap({ position: { x: 100, y: 10 } })
  await expect(stitch).toContainText('12')

  const add = page.getByRole('button', { name: '+1 петля' })
  await add.click()
  await expect(stitch).toContainText('13')
  await page.getByRole('button', { name: 'Закрити ряд' }).click()
  await expect(row).toContainText('42')
  await expect(page.locator('.tracker-line')).toContainText('Зліва направо · виворітний ряд')

  // Pressed buttons move down, unless the user prefers less motion.
  const pressed = async () => {
    await add.hover()
    await page.mouse.down()
    await page.waitForFunction(() => document.getAnimations().length === 0)
    const transform = await add.evaluate((e) => getComputedStyle(e).transform)
    await page.mouse.up()
    return transform
  }
  expect(await pressed()).toBe('matrix(1, 0, 0, 1, 0, 4)')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  expect(await pressed()).toBe('none')

  await page.goto('#/chart/cc')
  await expect(page.locator('.tracker-line')).toContainText('Усі ряди завершено!')
  await expect(page.locator('.progress-frog')).toHaveCount(0)
  await expect(add.or(page.getByRole('button', { name: '+1 стібок' }))).toBeDisabled()
  await page.screenshot({ path: info.outputPath('tracker-finished.png') })
})
