import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { beforeEach, expect, it } from 'vitest'
import { createDatabaseV4, DATABASE_V4, plain } from '../../test-support/database'
import { db } from './db'
import { addCalculation, addCounter, changeProgress, readBundle } from './repository'
import { EMPTY_FORM } from '../domain/calc/form'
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
const V3 = { cells: 'chartId, projectId' }

beforeEach(() => db.delete())

it.each([1, 2, 3])('opens a version %i database without losing anything', async (version) => {
  const old = new Dexie('ribbit-rows')
  old.version(1).stores(V1)
  if (version >= 2) old.version(2).stores(V2)
  if (version >= 3) old.version(3).stores(V3)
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
  const cells = { chartId: 'c3', projectId: 'p2', palette: [{ id: 'a', name: 'Зелений', color: '#9bd36a' }], data: Uint8Array.from({ length: 200 }, (_, i) => i % 2) }
  if (version === 3) {
    const { imageId: _, crop: _crop, ...cellsChart } = chart('c3', 'p2', 0)
    before.charts = [...before.charts!.map((c) => ({ ...c, source: 'image' })), { ...cellsChart, source: 'cells', cellRatio: 1.4, cellsRevision: 'r1' }]
    before.progress!.push({ chartId: 'c3', kind: 'rows', completedRows: [1], currentRow: 2, stitchesDone: 7 })
    before.cells = [cells]
    before.thumbnails = [{ chartId: 'c3', sourceKey: 'r1 1.4', width: 1, height: 1 }]
  }
  for (const [table, rows] of Object.entries(before)) await old.table(table).bulkAdd(rows)
  const bytes = Uint8Array.from({ length: 300 }, (_, i) => i % 256)
  for (const id of ['c1', 'c2'])
    await old.table('images').add({ id: `image-${id}`, projectId: 'p1', blob: new Blob([bytes], { type: 'image/png' }), mimeType: 'image/png', width: 10, height: 20 })
  if (version === 2) await old.table('thumbnails').add({ chartId: 'c1', imageId: 'image-c1', crop, blob: new Blob(['old']), width: 1, height: 1 })
  old.close()

  await db.open()
  expect(db.verno).toBe(5)
  if (version < 3) before.charts = before.charts!.map((c) => ({ ...c, source: 'image' }))
  for (const [table, rows] of Object.entries(before)) expect(await db.table(table).toArray(), table).toEqual(rows)
  const images = await db.images.toArray()
  expect(images).toHaveLength(2)
  for (const image of images) expect(new Uint8Array(await image.blob.arrayBuffer())).toEqual(bytes)
  expect(await db.thumbnails.count()).toBe(version === 3 ? 1 : 0)
  expect(await db.cells.count()).toBe(version === 3 ? 1 : 0)
  expect(await db.calculations.count()).toBe(0)

  // And it can still be used.
  await changeProgress('c1', addStitch)
  expect((await readBundle('p1')).progress.find((p) => p.chartId === 'c1')).toMatchObject({ completedRows: [1, 2, 5], stitchesDone: 5 })
  const id = await addCalculation('p1', 'Yarn', EMPTY_FORM)
  expect(await db.calculations.where('projectId').equals('p1').primaryKeys()).toEqual([id])
})

it('opens what version 0.4.0 stored, and adds counters without changing any of it', async () => {
  await createDatabaseV4()
  await db.open()
  expect(db.verno).toBe(5)
  // Projects of both crafts, with marks, threads of both kinds, saved calculations of both kinds, and progress.
  const text = JSON.stringify(DATABASE_V4)
  for (const part of ['"marks"', '"threads"', '"thread"', '"cross-stitch"', '"gauge"', '"knitting"', '"embroidery"', '"every"']) expect(text).toContain(part)
  expect(Object.keys(DATABASE_V4).sort()).toEqual(db.tables.map((t) => t.name).filter((name) => name !== 'counters').sort())
  for (const [table, rows] of Object.entries(DATABASE_V4)) {
    expect(rows.length, table).toBeGreaterThan(0)
    expect(await plain(await db.table(table).toArray()), table).toEqual(rows)
  }
  expect(await db.counters.count()).toBe(0)

  // A counter beside them changes nothing but the date of the project.
  const projectId = DATABASE_V4.projects![0]!.id as string
  const id = await addCounter(projectId, { name: 'Рукав', rows: 120 })
  for (const table of ['charts', 'images', 'cells', 'calculations', 'thumbnails']) expect(await plain(await db.table(table).toArray()), table).toEqual(DATABASE_V4[table])
  expect((await plain(await db.progress.toArray())) as unknown[]).toEqual(expect.arrayContaining(DATABASE_V4.progress!))
  expect(await db.progress.get(id)).toMatchObject({ completedRows: [], currentRow: 1 })
})
