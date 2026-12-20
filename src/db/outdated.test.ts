import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

// Being outdated lasts until the page is loaded again, so every test loads the modules again.
async function load() {
  vi.resetModules()
  const [{ db, isOutdated, onOutdated }, repository, transfer] = [await import('./db'), await import('./repository'), await import('./transfer')]
  return { db, isOutdated, onOutdated, ...repository, ...transfer }
}

/** What a newer version of the app does: it adds a table, and keeps the others. */
const upgrade = () =>
  new Promise<void>((resolve, reject) => {
    const open = indexedDB.open('ribbit-rows', 990)
    open.onupgradeneeded = () => void open.result.createObjectStore('later', { keyPath: 'id' }).add({ id: 'kept' })
    open.onsuccess = () => {
      open.result.close()
      resolve()
    }
    open.onerror = () => reject(open.error)
  })
async function contents() {
  const any = await new Dexie('ribbit-rows').open()
  const all = Object.fromEntries(await Promise.all(any.tables.map(async (t) => [t.name, await t.toArray()])))
  any.close()
  return all
}

let app: Awaited<ReturnType<typeof load>>
beforeEach(async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  await Dexie.delete('ribbit-rows')
  app = await load()
})
afterEach(() => {
  app.db.close()
  vi.restoreAllMocks()
})

it('works as usual with its own database, also when it is opened again', async () => {
  const { id } = await app.createProject('Hat', 'knitting')
  app.db.close()
  app = await load()
  await app.renameProject(id, 'Scarf')
  expect((await app.exportProject(id)).file.size).toBeGreaterThan(0)
  expect(app.isOutdated()).toBe(false)
})

it('changes and exports nothing after a newer version has upgraded the database', async () => {
  const { id } = await app.createProject('Hat', 'knitting')
  const { file } = await app.exportProject(id)
  app.db.close()
  await upgrade()
  const before = await contents()

  app = await load()
  // Even the first thing it does is refused, when nobody has asked for the version yet.
  await expect(app.exportProject(id)).rejects.toMatchObject({ name: 'OutdatedError' })
  expect(app.isOutdated()).toBe(true)
  for (const change of [
    () => app.renameProject(id, 'Scarf'),
    () => app.createProject('Other', 'knitting'),
    () => app.deleteProject(id),
    () => app.markExported(id, 1),
    () => app.db.projects.clear(),
  ])
    await expect(change()).rejects.toThrow()
  // The same project: there is nothing to add, and another one cannot be added.
  expect((await app.importProject(file)).status).toBe('same')
  const other = JSON.parse((await file.text()).replaceAll(id, 'another-id'))
  await expect(app.importProject(new Blob([JSON.stringify(other)]))).rejects.toThrow()
  app.db.close()
  expect(await contents()).toEqual(before)
  expect(before.later).toEqual([{ id: 'kept' }])
})

it('refuses the very first change, too', async () => {
  app.db.close()
  await upgrade()
  app = await load()
  await expect(app.createProject('Other', 'knitting')).rejects.toThrow()
  expect(await app.db.projects.count()).toBe(0)
})

it('notices an upgrade by another tab while it is open', async () => {
  const { id } = await app.createProject('Hat', 'knitting')
  const listener = vi.fn()
  app.onOutdated(listener)
  await upgrade()
  expect(listener).toHaveBeenCalledTimes(1)
  await expect(app.renameProject(id, 'Scarf')).rejects.toThrow()
  await expect(app.exportProject(id)).rejects.toMatchObject({ name: 'OutdatedError' })
  expect((await app.db.projects.get(id))!.name).toBe('Hat')
})
