import { expect, type Page } from '@playwright/test'
import { FROG, FROG_PALETTE, frogData } from '../test-support/cells'
import type { PaletteEntry } from '../src/domain/types'
import { GRID, generateChart } from '../test-support/chart'

const DAY = 24 * 60 * 60 * 1000

/** Three projects as in the mockup: in progress with a backup due, just started, and finished. */
export async function seed(page: Page) {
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
          source: 'image', id: `c${id}`, projectId: id, imageId: `i${id}`, name: 'Схема A', order: 0, rows, stitches,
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

/** A chart made of cells, with three rows done. */
export async function seedFrog(page: Page, craft: 'knitting' | 'embroidery' = 'knitting', palette: PaletteEntry[] = FROG_PALETTE) {
  await page.goto('')
  await expect(page.getByText('No projects yet.')).toBeVisible()
  await page.evaluate(
    async ({ grid, palette, data, craft }) => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const open = indexedDB.open('ribbit-rows')
        open.onsuccess = () => resolve(open.result)
        open.onerror = () => reject(open.error)
      })
      const tx = db.transaction(['projects', 'charts', 'cells', 'progress', 'localState'], 'readwrite')
      const now = Date.now()
      tx.objectStore('projects').add({ id: 'p', name: 'Frog', craft, createdAt: now, updatedAt: now })
      tx.objectStore('localState').add({ projectId: 'p', lastExportedAt: now, reminderSnoozedUntil: 0 })
      tx.objectStore('charts').add({
        ...grid, source: 'cells', id: 'c', projectId: 'p', cellsRevision: 'r1', name: 'Front', order: 0,
        firstRowEdge: 'bottom', stitchNumberingSide: 'right', firstRowDirection: 'rtl', alternating: true, rowOffset: 0, stitchOffset: 0,
      })
      tx.objectStore('cells').add({ chartId: 'c', projectId: 'p', palette, data: Uint8Array.from(data) })
      tx.objectStore('progress').add({ chartId: 'c', kind: 'rows', completedRows: [1, 2, 3], currentRow: 4, stitchesDone: 5 })
      await new Promise((resolve, reject) => {
        tx.oncomplete = resolve
        tx.onerror = () => reject(tx.error)
      })
      db.close()
    },
    { grid: FROG, palette, data: frogData(), craft },
  )
  await page.reload()
}
