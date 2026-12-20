import { expect, type Page } from '@playwright/test'
import { SWEATER_INPUTS } from '../test-support/calculations'
import type { CalculatorForm } from '../src/domain/calc/form'
import type { Craft } from '../src/domain/types'
import { resize } from './layout'
import { seed } from './seed'

/** In Ukrainian, as the sample project is. The sleeve is knitted twice. */
export const INPUTS: CalculatorForm = { ...SWEATER_INPUTS, pieces: SWEATER_INPUTS.pieces.map((p, i) => ({ ...p, name: ['Низ', 'Основна частина', 'Рукав'][i]! })) }

/** Opens a project without charts that has a saved calculation. */
export async function seedCalculation(page: Page, { craft = 'knitting', inputs = INPUTS, language = 'uk' }: { craft?: Craft; inputs?: CalculatorForm; language?: 'uk' | 'en' } = {}) {
  await seed(page)
  await resize(page, 360, 640)
  await page.evaluate(async ({ craft, inputs }) => {
    const db = await new Promise<IDBDatabase>((resolve) => {
      const open = indexedDB.open('ribbit-rows')
      open.onsuccess = () => resolve(open.result)
    })
    const tx = db.transaction(['projects', 'calculations', 'localState'], 'readwrite')
    const now = Date.now()
    tx.objectStore('projects').add({ id: 's', name: 'Светр', craft, createdAt: now, updatedAt: now })
    tx.objectStore('localState').add({ projectId: 's', lastExportedAt: now, reminderSnoozedUntil: 0 })
    tx.objectStore('calculations').add({ id: 'y', projectId: 's', name: 'Основна пряжа', order: 0, inputs, formulaVersion: 1, updatedAt: now })
    await new Promise((resolve) => (tx.oncomplete = resolve))
    db.close()
  }, { craft, inputs })
  await page.evaluate((l) => localStorage.setItem('ribbit-rows.language', l), language)
  await page.goto('#/project/s')
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Светр', level: 1 })).toBeVisible()
}

export const rowNumber = (page: Page) => page.locator('.counter.lime .counter-value')
export const counterCard = (page: Page, name: string) => page.locator('article.card:not(.calculation)', { has: page.getByRole('link', { name, exact: true }) })

/** All that can be read, or heard with a screen reader. */
export const allText = (page: Page, selector = 'main') =>
  page.locator(selector).evaluate((e) => [(e as HTMLElement).innerText, ...[...e.querySelectorAll('*')].flatMap((x) => [x.getAttribute('aria-label'), x.getAttribute('title'), x.matches('.sr-only') ? x.textContent : ''])].join('\n'))

/** The phones that everything is checked on: upright, and on their side. */
export const PHONES = [[320, 568], [360, 640], [412, 915], [568, 320], [740, 360], [640, 280]] as const

/** Puts a counter into a row, with all rows before it complete. */
export async function putRow(page: Page, name: string, currentRow: number, stitchesDone = 0) {
  await page.evaluate(async ({ name, currentRow, stitchesDone }) => {
    const db = await new Promise<IDBDatabase>((resolve) => {
      const open = indexedDB.open('ribbit-rows')
      open.onsuccess = () => resolve(open.result)
    })
    const tx = db.transaction(['counters', 'progress'], 'readwrite')
    const all = tx.objectStore('counters').getAll()
    all.onsuccess = () => {
      const { id } = all.result.find((c: { name: string }) => c.name === name)
      tx.objectStore('progress').put({ chartId: id, kind: 'rows', completedRows: Array.from({ length: currentRow - 1 }, (_, i) => i + 1), currentRow, stitchesDone })
    }
    await new Promise((resolve) => (tx.oncomplete = resolve))
    db.close()
  }, { name, currentRow, stitchesDone })
  await page.reload()
}
