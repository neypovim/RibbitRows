import { expect, test, type Page } from '@playwright/test'
import { FROG, FROG_PALETTE, frogData } from '../test-support/cells'
import { checkLayout, resize } from './layout'
import { seedFrog } from './seed'

const START = frogData()
const canvas = (page: Page) => page.locator('.zoom-canvas')
const tool = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const hint = (page: Page) => page.locator('.editor-hint')
const entry = (page: Page, name: string) => page.locator('.legend').getByRole('button', { name: `${name}:` })

/** Where a cell is while the whole chart is shown, with a margin of 20. */
async function position(page: Page, column: number, line: number) {
  const { width, height } = (await canvas(page).boundingBox())!
  const scale = Math.min((width - 40) / (FROG.stitches * FROG.cellRatio), (height - 40) / FROG.rows)
  return {
    x: (width - scale * FROG.stitches * FROG.cellRatio) / 2 + (column + 0.5) * scale * FROG.cellRatio,
    y: (height - scale * FROG.rows) / 2 + (line + 0.5) * scale,
  }
}

const stored = (page: Page) =>
  page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve) => {
      const open = indexedDB.open('ribbit-rows')
      open.onsuccess = () => resolve(open.result)
    })
    const get = (store: string) =>
      new Promise<any>((resolve) => {
        const request = db.transaction(store).objectStore(store).get('c')
        request.onsuccess = () => resolve(request.result)
      })
    const [cells, progress] = [await get('cells'), await get('progress')]
    db.close()
    return { data: [...cells.data] as number[], colours: cells.palette.map((e: { color: string }) => e.color) as string[], progress }
  })
const PROGRESS = { chartId: 'c', kind: 'rows', completedRows: [1, 2, 3], currentRow: 4, stitchesDone: 5 }
const with_ = (changes: Record<number, number>) => START.map((n, i) => changes[i] ?? n)

async function openEditor(page: Page) {
  await seedFrog(page)
  await page.goto('#/project/p')
  await page.getByRole('link', { name: 'Edit cells' }).click()
  await expect(canvas(page)).toBeVisible()
}

test('edits cells and colors, saves them, and never changes progress', async ({ page }, info) => {
  await resize(page, 390, 844)
  await openEditor(page)
  const counts = (n: number) => START.filter((v) => v === n).length
  await expect(entry(page, 'Empty')).toHaveText(`·${counts(0)}`)
  await expect(entry(page, 'coral')).toHaveText(`5${counts(5)}`)
  await checkLayout(page)
  await page.screenshot({ path: info.outputPath('editor-390.png') })

  // With the hand, a tap changes nothing.
  await canvas(page).tap({ position: await position(page, 0, 0) })
  await expect(tool(page, 'Undo')).toBeDisabled()

  await entry(page, 'coral').tap()
  await tool(page, 'Paint').tap()
  // The cells are too small for a finger, so the first tap only zooms in to the cell.
  await canvas(page).tap({ position: await position(page, 0, 0) })
  await expect(hint(page)).toContainText('Tap again')
  await expect(tool(page, 'Undo')).toBeDisabled()
  await canvas(page).tap()
  await expect(entry(page, 'coral')).toHaveText(`5${counts(5) + 1}`)
  await expect.poll(async () => (await stored(page)).data).toEqual(with_({ 0: 5 }))
  await tool(page, 'Whole chart').tap()

  // A quick stroke has no gaps.
  const box = (await canvas(page).boundingBox())!
  const [a, b] = [await position(page, 2, 0), await position(page, 12, 0)]
  await page.mouse.move(box.x + a.x, box.y + a.y)
  await page.mouse.down()
  await page.mouse.move(box.x + b.x, box.y + b.y)
  await page.mouse.up()
  const stroke = with_(Object.fromEntries([0, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((i) => [i, 5])))
  await expect.poll(async () => (await stored(page)).data).toEqual(stroke)
  await tool(page, 'Undo').tap()
  await page.keyboard.press('Control+z')
  await expect(tool(page, 'Undo')).toBeDisabled()
  await expect.poll(async () => (await stored(page)).data).toEqual(START)
  await tool(page, 'Redo').tap()
  await page.keyboard.press('Control+Shift+z')
  await expect.poll(async () => (await stored(page)).data).toEqual(stroke)
  await tool(page, 'Undo').tap()
  await tool(page, 'Undo').tap()

  // The color picker of the chart, then filling an area.
  await tool(page, 'Pick color from the chart').tap()
  await canvas(page).tap({ position: await position(page, 10, 9) })
  await expect(entry(page, 'ink')).toHaveAttribute('aria-pressed', 'true')
  await expect(tool(page, 'Paint')).toHaveAttribute('aria-pressed', 'true')
  await tool(page, 'Fill an area').tap()
  await canvas(page).tap({ position: await position(page, 0, 0) })
  await expect(entry(page, 'Empty')).not.toHaveText(`·${counts(0)}`)
  await tool(page, 'Undo').tap()
  await expect(entry(page, 'Empty')).toHaveText(`·${counts(0)}`)

  // Replace a color with a new one and with another of the chart, and add one.
  await page.getByRole('button', { name: 'Replace color' }).tap()
  await page.getByLabel('Other color…').fill('#123456')
  await expect.poll(async () => (await stored(page)).colours[2]).toBe('#123456')
  await page.getByRole('button', { name: 'Replace color' }).tap()
  await expect(page.getByRole('status')).toContainText('ink: tap the color')
  await entry(page, 'coral').tap()
  await expect(entry(page, 'coral')).toHaveText(`4${counts(3) + counts(5)}`)
  await expect(entry(page, 'ink')).toHaveCount(0)
  await page.getByLabel('Add color').fill('#3b6fb6')
  await expect(entry(page, 'Color 5')).toHaveText('50')
  const merged = START.map((n) => (n === 3 || n === 5 ? 4 : n === 4 ? 3 : n))
  await expect.poll(async () => (await stored(page)).data).toEqual(merged)

  expect((await stored(page)).progress).toEqual(PROGRESS)
  await page.getByRole('link', { name: 'Done' }).tap()
  await expect(page.locator('.status')).toContainText('Row 4 · 5 / 36')
  await page.reload()
  await page.goto('#/chart/c/cells')
  await expect(entry(page, 'coral')).toHaveText(`4${counts(3) + counts(5)}`)
  await expect(tool(page, 'Undo')).toBeDisabled()

  for (const [width, height] of [[1280, 828], [844, 390], [360, 640]] as const) {
    await resize(page, width, height)
    await checkLayout(page)
    await page.screenshot({ path: info.outputPath(`editor-${width}.png`) })
  }
})

test('paints exactly one cell with an unsteady finger on a small phone', async ({ page }, info) => {
  await resize(page, 360, 640)
  await openEditor(page)
  await expect(hint(page)).toHaveText('Choose “Paint” to change cells')
  await expect(tool(page, 'Move the chart')).toHaveAttribute('aria-pressed', 'true')
  await checkLayout(page)
  await page.screenshot({ path: info.outputPath('hint.png') })
  const client = await page.context().newCDPSession(page)
  const box = (await canvas(page).boundingBox())!
  const middle = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
  const swipe = async (...points: [number, number][]) => {
    for (const [i, [x, y]] of points.entries())
      await client.send('Input.dispatchTouchEvent', { type: i === 0 ? 'touchStart' : 'touchMove', touchPoints: [{ x: middle.x + x, y: middle.y + y, id: 0 }] })
    await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  }

  await entry(page, 'coral').tap()
  await tool(page, 'Paint').tap()
  await expect(hint(page)).toHaveText('Tap a cell to paint it')
  await canvas(page).tap({ position: await position(page, 5, 4) })
  await expect(hint(page)).toContainText('Tap again')
  await expect(tool(page, 'Undo')).toBeDisabled()
  expect((await stored(page)).data).toEqual(START)

  // Cells are 39 x 28 pixels now, with this one in the middle. The finger slips over its border.
  const cell = 4 * FROG.stitches + 5
  await swipe([15, 0], [20, 2], [24, 3])
  await expect(page.getByRole('status')).toContainText('Row 40, stitch 31')
  await expect(hint(page)).toBeEmpty()
  await expect.poll(async () => (await stored(page)).data).toEqual(with_({ [cell]: 5 }))
  await page.screenshot({ path: info.outputPath('one-cell.png') })

  // One tap for each cell from here on, and a longer movement is still a line.
  await swipe([0, 28])
  await swipe([0, 56], [20, 56], [78, 56])
  const below = cell + FROG.stitches
  const all = with_(Object.fromEntries([cell, below, below + FROG.stitches, below + FROG.stitches + 1, below + FROG.stitches + 2].map((i) => [i, 5])))
  await expect.poll(async () => (await stored(page)).data).toEqual(all)
  for (let i = 0; i < 3; i++) await tool(page, 'Undo').tap()
  await expect(tool(page, 'Undo')).toBeDisabled()
  await expect.poll(async () => (await stored(page)).data).toEqual(START)
})

test('replaces a color everywhere on a small phone, with a way back', async ({ page }, info) => {
  await resize(page, 360, 640)
  await openEditor(page)
  const toast = page.locator('.toast')
  const replace = page.getByRole('button', { name: 'Replace color' })
  const count = (n: number) => START.filter((v) => v === n).length
  const COLOURS = FROG_PALETTE.map((e) => e.color)
  await entry(page, 'Empty').tap()
  await expect(replace).toBeDisabled()

  // Started and left again.
  await entry(page, 'ink').tap()
  await replace.tap()
  await expect(page.getByRole('status')).toContainText('ink: tap the color')
  await checkLayout(page)
  await page.screenshot({ path: info.outputPath('replacing.png') })
  await page.getByRole('button', { name: 'Cancel' }).tap()
  await expect(replace).toBeVisible()
  await expect(tool(page, 'Undo')).toBeDisabled()

  // With another color of the chart.
  await replace.tap()
  await entry(page, 'coral').tap()
  await expect(toast).toContainText(`Replaced with: coral. Cells changed: ${count(3)}.`)
  await expect.poll(async () => (await stored(page)).data).toEqual(START.map((n) => (n === 3 || n === 5 ? 4 : n === 4 ? 3 : n)))
  await checkLayout(page)
  await page.screenshot({ path: info.outputPath('replaced.png') })
  // The message does not cover the header.
  await page.getByRole('link', { name: 'Done' }).tap({ trial: true })
  await toast.getByRole('button', { name: 'Undo' }).tap()
  await expect(toast).toHaveCount(0)
  await expect(entry(page, 'ink')).toHaveAttribute('aria-pressed', 'true')
  await expect.poll(async () => await stored(page)).toMatchObject({ data: START, colours: COLOURS, progress: PROGRESS })

  // With a new color, and with one that is typed but exists already.
  await replace.tap()
  await page.getByLabel('Other color…').fill('#123456')
  await expect(toast).toContainText(`Replaced with: ink (#123456). Cells changed: ${count(3)}.`)
  await expect.poll(async () => await stored(page)).toMatchObject({ data: START, colours: COLOURS.map((c, i) => (i === 2 ? '#123456' : c)) })
  await replace.tap()
  await page.getByLabel('Other color…').fill(COLOURS[4]!)
  await expect(toast).toContainText(`Replaced with: coral (${COLOURS[4]}). Cells changed: ${count(3)}.`)
  await expect.poll(async () => (await stored(page)).colours).toEqual([COLOURS[0], COLOURS[1], COLOURS[3], COLOURS[4]])

  // The offer ends with the next change, because it would undo that one instead.
  await tool(page, 'Fill an area').tap()
  await canvas(page).tap({ position: await position(page, 0, 43) })
  await expect(toast).toHaveCount(0)
  for (let i = 0; i < 3; i++) await tool(page, 'Undo').tap()
  await expect(tool(page, 'Undo')).toBeDisabled()
  await expect.poll(async () => await stored(page)).toMatchObject({ data: START, colours: COLOURS })
})

test('adds colors of any kind on a small phone', async ({ page }, info) => {
  await resize(page, 360, 640)
  await openEditor(page)
  const add = page.getByLabel('Add color')
  const COLOURS = FROG_PALETTE.map((e) => e.color)

  // Looking around in the color picker and closing it adds nothing.
  await add.evaluate((input: HTMLInputElement) => {
    const before = input.value
    input.value = '#654321'
    input.dispatchEvent(new Event('input', { bubbles: true }))
    input.value = before
  })
  await expect(tool(page, 'Undo')).toBeDisabled()
  await expect(page.locator('.legend button')).toHaveCount(6)

  // Chosen: ready to paint with it, and one step to undo.
  await add.fill('#3b6fb6')
  await expect(entry(page, 'Color 6')).toHaveAttribute('aria-pressed', 'true')
  await expect(tool(page, 'Paint')).toHaveAttribute('aria-pressed', 'true')
  await expect.poll(async () => await stored(page)).toMatchObject({ data: START, colours: [...COLOURS, '#3b6fb6'] })
  await canvas(page).tap({ position: await position(page, 5, 4) })
  await expect(hint(page)).toContainText('Tap again')
  await canvas(page).tap()
  await expect.poll(async () => (await stored(page)).data).toEqual(with_({ [4 * FROG.stitches + 5]: 6 }))
  await tool(page, 'Undo').tap()
  await tool(page, 'Undo').tap()
  await expect(tool(page, 'Undo')).toBeDisabled()
  await expect.poll(async () => (await stored(page)).colours).toEqual(COLOURS)

  // One that is there already is only selected.
  await add.fill(COLOURS[2]!)
  await expect(page.locator('.toast')).toContainText('already has this color: ink')
  await expect(entry(page, 'ink')).toHaveAttribute('aria-pressed', 'true')
  await expect(tool(page, 'Undo')).toBeDisabled()

  for (let n = 6; n <= 32; n++) {
    await add.fill(`#0000${n.toString(16).padStart(2, '0')}`)
    await expect(entry(page, `Color ${n}`)).toHaveCount(1)
  }
  await expect(add).toBeDisabled()
  await checkLayout(page)
  await page.screenshot({ path: info.outputPath('full-palette.png') })
})

test('takes one color from the color picker, however long the finger looks for it', async ({ page }) => {
  await resize(page, 360, 640)
  await openEditor(page)
  const COLOURS = FROG_PALETTE.map((e) => e.color)
  // Not the one in the message after a replacement.
  const undo = page.locator('.editor-panel').getByRole('button', { name: 'Undo', exact: true })
  /** As a color picker does it: an input event for every movement, and a change event at the end. */
  const drag = async (label: string, colours: string[]) => {
    const input = page.getByLabel(label)
    for (const colour of colours)
      await input.evaluate((e: HTMLInputElement, value) => {
        e.value = value
        e.dispatchEvent(new Event('input', { bubbles: true }))
      }, colour)
    // Nothing has happened so far.
    await expect(undo).toBeDisabled()
    await expect(page.locator('.legend button')).toHaveCount(1 + COLOURS.length)
    expect(await stored(page)).toMatchObject({ data: START, colours: COLOURS })
    await input.dispatchEvent('change')
  }

  await drag('Add color', ['#110000', '#220000', '#330000', '#440000'])
  await expect.poll(async () => (await stored(page)).colours).toEqual([...COLOURS, '#440000'])
  await undo.tap()
  await expect(undo).toBeDisabled()
  await expect.poll(async () => (await stored(page)).colours).toEqual(COLOURS)

  await entry(page, 'ink').tap()
  await page.getByRole('button', { name: 'Replace color' }).tap()
  // On the way, the finger passes a color that the chart has already.
  await drag('Other color…', ['#001100', COLOURS[4]!, '#003300', '#004400'])
  await expect.poll(async () => await stored(page)).toMatchObject({ data: START, colours: COLOURS.map((c, i) => (i === 2 ? '#004400' : c)) })
  await undo.tap()
  await expect(undo).toBeDisabled()
  await expect.poll(async () => (await stored(page)).colours).toEqual(COLOURS)
})

test('paints with one finger, and moves the chart with two', async ({ page }) => {
  await openEditor(page)
  const client = await page.context().newCDPSession(page)
  const box = (await canvas(page).boundingBox())!
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', ...points: { x: number; y: number }[]) =>
    client.send('Input.dispatchTouchEvent', { type, touchPoints: points.map((p, id) => ({ x: box.x + p.x, y: box.y + p.y, id })) })
  const pixels = () => canvas(page).evaluate((c: HTMLCanvasElement) => c.toDataURL())
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  const [start, along, second] = [await position(page, 1, 1), await position(page, 8, 1), await position(page, 25, 20)]
  const untouched = await pixels()

  // One finger with the hand moves the chart.
  await touch('touchStart', start)
  await touch('touchMove', { x: start.x + 40, y: start.y + 40 })
  await touch('touchEnd')
  await expect.poll(pixels).not.toBe(untouched)
  await tool(page, 'Whole chart').tap()
  await expect.poll(pixels).toBe(untouched)

  // A second finger takes back the stroke that has begun, and zooms.
  await entry(page, 'coral').tap()
  await tool(page, 'Paint').tap()
  await touch('touchStart', start)
  await touch('touchMove', along)
  await expect.poll(pixels).not.toBe(untouched)
  await touch('touchStart', along, second)
  await expect.poll(pixels).toBe(untouched)
  await touch('touchMove', { x: along.x - 20, y: along.y - 20 }, { x: second.x + 40, y: second.y + 40 })
  await expect.poll(pixels).not.toBe(untouched)
  // The finger that stays does not paint.
  await touch('touchEnd', { x: along.x - 20, y: along.y - 20 })
  await touch('touchMove', { x: along.x + 30, y: along.y + 10 })
  await touch('touchEnd')
  await expect(tool(page, 'Undo')).toBeDisabled()
  expect((await stored(page)).data).toEqual(START)
  await tool(page, 'Whole chart').tap()
  await expect.poll(pixels).toBe(untouched)

  // After that, one finger paints again.
  await touch('touchStart', start)
  await touch('touchMove', along)
  await touch('touchEnd')
  await expect(tool(page, 'Undo')).toBeEnabled()
  const line = FROG.stitches
  await expect.poll(async () => (await stored(page)).data).toEqual(with_(Object.fromEntries([1, 2, 3, 4, 5, 6, 7, 8].map((c) => [line + c, 5]))))
  expect((await stored(page)).progress).toEqual(PROGRESS)
  expect((await stored(page)).colours).toEqual(FROG_PALETTE.map((e) => e.color))
})
