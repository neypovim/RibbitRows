import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { beforeEach, expect, it } from 'vitest'
import { db } from './db'
import { changeProgress, readBundle } from './repository'
import { addStitch } from '../domain/progress/progress'

/** The schemas as released. They must stay as they are. */
const V1 = {
  projects: 'id, updatedAt',
  charts: 'id, projectId',
  images: 'id, projectId',
  progress: 'chartId',
  localState: 'projectId',
}
const V2 = { thumbnails: 'chartId' }

beforeEach(() => db.delete())

it.each([1, 2])('opens a version %i database without losing anything', async (version) => {
  const old = new Dexie('ribbit-rows')
  old.version(1).stores(V1)
  if (version === 2) old.version(2).stores(V2)
  const crop = [{ x: 0.1, y: 0.1 }, { x: 0.9, y: 0.1 }, { x: 0.9, y: 0.9 }, { x: 0.1, y: 0.9 }]
  const chart = (id: string, projectId: string, order: number) => ({
    id, projectId, imageId: `image-${id}`, name: `Chart ${id}`, order, rows: 20, stitches: 10, crop,
    firstRowEdge: 'bottom', stitchNumberingSide: 'right', firstRowDirection: 'rtl', alternating: true, rowOffset: 62, stitchOffset: 11,
  })
  const before: Record<string, object[]> = {
    projects: [
      { id: 'p1', name: 'Светр', craft: 'knitting', createdAt: 1, updatedAt: 5 },
      { id: 'p2', name: 'Empty', craft: 'embroidery', createdAt: 2, updatedAt: 3 },
    ],
    charts: [chart('c1', 'p1', 0), chart('c2', 'p1', 1)],
    progress: [
      { chartId: 'c1', kind: 'rows', completedRows: [1, 2, 5], currentRow: 3, stitchesDone: 4 },
      { chartId: 'c2', kind: 'rows', completedRows: [], currentRow: 1, stitchesDone: 0 },
    ],
    localState: [{ projectId: 'p1', lastExportedAt: 4, reminderSnoozedUntil: 9 }, { projectId: 'p2', lastExportedAt: null, reminderSnoozedUntil: 0 }],
  }
  for (const [table, rows] of Object.entries(before)) await old.table(table).bulkAdd(rows)
  const bytes = Uint8Array.from({ length: 300 }, (_, i) => i % 256)
  for (const id of ['c1', 'c2'])
    await old.table('images').add({ id: `image-${id}`, projectId: 'p1', blob: new Blob([bytes], { type: 'image/png' }), mimeType: 'image/png', width: 10, height: 20 })
  if (version === 2) await old.table('thumbnails').add({ chartId: 'c1', imageId: 'image-c1', crop, blob: new Blob(['old']), width: 1, height: 1 })
  old.close()

  await db.open()
  expect(db.verno).toBe(3)
  before.charts = before.charts!.map((c) => ({ ...c, source: 'image' }))
  for (const [table, rows] of Object.entries(before)) expect(await db.table(table).toArray(), table).toEqual(rows)
  const images = await db.images.toArray()
  expect(images).toHaveLength(2)
  for (const image of images) expect(new Uint8Array(await image.blob.arrayBuffer())).toEqual(bytes)
  expect(await db.thumbnails.count()).toBe(0)
  expect(await db.cells.count()).toBe(0)

  // And it can still be used.
  await changeProgress('c1', addStitch)
  expect((await readBundle('p1')).progress.find((p) => p.chartId === 'c1')).toMatchObject({ completedRows: [1, 2, 5], stitchesDone: 5 })
})
