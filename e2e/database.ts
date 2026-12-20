import type { Page } from '@playwright/test'
import type { SavedCalculation } from '../src/domain/types'

/** The saved calculations, as they are in the database of the app. */
export const readCalculations = (page: Page): Promise<SavedCalculation[]> => calculationStore(page)

/** Changes what the app itself never writes, like a calculation made with older formulas. */
export const setFormulaVersion = async (page: Page, name: string, version: number) => void (await calculationStore(page, { name, version }))

const calculationStore = (page: Page, change: { name: string; version: number } | null = null): Promise<SavedCalculation[]> =>
  page.evaluate(async (change) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const open = indexedDB.open('ribbit-rows')
      open.onsuccess = () => resolve(open.result)
      open.onerror = () => reject(open.error)
    })
    const tx = db.transaction('calculations', change ? 'readwrite' : 'readonly')
    const store = tx.objectStore('calculations')
    const all = await new Promise<SavedCalculation[]>((resolve, reject) => {
      const request = store.getAll()
      request.onsuccess = () => resolve(request.result as SavedCalculation[])
      request.onerror = () => reject(request.error)
    })
    if (change) {
      const found = all.find((c) => c.name === change.name)
      if (!found) throw new Error(`No calculation ${change.name}`)
      store.put({ ...found, formulaVersion: change.version })
      await new Promise<void>((resolve, reject) => {
        tx.oncomplete = () => resolve()
        tx.onerror = () => reject(tx.error)
      })
    }
    db.close()
    return all
  }, change)
