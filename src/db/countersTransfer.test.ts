import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import backupV2 from '../../test-support/backup-v2.json'
import backupV3 from '../../test-support/backup-v3.json'
import backupV4 from '../../test-support/backup-v4.json'
import backupV5 from '../../test-support/backup-v5.json'
import { SWEATER_INPUTS } from '../../test-support/calculations'
import { stubStorage } from '../../test-support/storage'
import { finishRow } from '../domain/progress/progress'
import { withNumbers } from '../domain/progress/counter'
import { DEFAULT_LAYOUT, type Counter, type RowProgress } from '../domain/types'
import { db } from './db'
import { addCalculation, addCellsChart, addCounter, changeCounter, changeMarks, changeProgress, createProject, deleteCounter, deleteProject, readBundle } from './repository'
import { exportProject, importProject, keepBoth, takeImported, type ImportConflict } from './transfer'

beforeEach(async () => {
  stubStorage()
  await Promise.all(db.tables.map((t) => t.clear()))
})
afterEach(() => vi.unstubAllGlobals())

const blob = (content: unknown) => new Blob([JSON.stringify(content)])
const exported = async (projectId: string) => JSON.parse(await (await exportProject(projectId)).file.text())

/** A chart, a linked counter, one by hand without an end, and one that was made shorter than what is done. */
async function sample() {
  const { id: projectId } = await createProject('Светр', 'knitting')
  const chart = await addCellsChart(projectId, { ...DEFAULT_LAYOUT, name: 'Chart', rows: 4, stitches: 3, cellRatio: 1 }, { palette: [], data: new Uint8Array(12) })
  await changeProgress(chart, finishRow)
  const calculation = await addCalculation(projectId, 'Yarn', SWEATER_INPUTS)
  const sleeve = await addCounter(projectId, { name: 'Рукав 1', rows: 116, firstRowSide: 'wrong', source: { calculationId: calculation, pieceId: 'sleeve', copy: 1, rows: 116 } }, 34)
  await changeMarks(sleeve, () => [{ id: 'm', text: 'Прибавка', every: 6, from: 6 }])
  const scarf = await addCounter(projectId, { name: 'Шарф' }, 3)
  const back = await addCounter(projectId, { name: 'Спинка', rows: 102, stitches: 110 }, 90)
  await changeProgress(back, (p) => ({ ...(p as RowProgress), stitchesDone: 7 }))
  await changeCounter(back, (c) => withNumbers(c, { rows: 84, stitches: 110 }))
  return { projectId, chart, calculation, sleeve, scarf, back }
}

describe('a backup with counters', () => {
  it('has version 6 and restores them exactly, also beyond a shorter end', async () => {
    const { projectId, back } = await sample()
    const before = await readBundle(projectId)
    const file = await exported(projectId)
    expect(file.schemaVersion).toBe(6)
    expect([file.counters.length, file.progress.length]).toEqual([3, 4])
    await deleteProject(projectId)
    expect((await importProject(blob(file))).status).toBe('added')
    expect(await readBundle(projectId)).toEqual(before)
    expect(await db.progress.get(back)).toMatchObject({ currentRow: 90, stitchesDone: 7 })
    expect({ ...(await exported(projectId)), exportedAt: 0 }).toEqual({ ...file, exportedAt: 0 })
  })

  it('is only written while there are counters, so that older apps can read the others', async () => {
    const { projectId, sleeve, scarf, back } = await sample()
    for (const id of [sleeve, scarf, back]) await deleteCounter(id)
    const file = await exported(projectId)
    expect(file.schemaVersion).toBe(3)
    expect(file).not.toHaveProperty('counters')
  })

  it('is rejected if anything about them is wrong', async () => {
    const { projectId, sleeve, back, chart } = await sample()
    const good = await exported(projectId)
    await deleteProject(projectId)
    const counter = (id: string, change: object) => ({ ...good, counters: good.counters.map((c: Counter) => (c.id === id ? { ...c, ...change } : c)) })
    const progress = (id: string, change: object) => ({ ...good, progress: good.progress.map((p: RowProgress) => (p.chartId === id ? { ...p, ...change } : p)) })
    const bad = [
      { ...good, counters: undefined },
      { ...good, counters: good.counters.slice(1) },
      { ...good, progress: good.progress.filter((p: RowProgress) => p.chartId !== sleeve) },
      counter(sleeve, { id: chart }),
      counter(sleeve, { projectId: 'other' }),
      counter(sleeve, { name: '' }),
      counter(sleeve, { name: 'x'.repeat(101) }),
      counter(sleeve, { rows: 0 }),
      counter(sleeve, { rows: 2001 }),
      counter(sleeve, { stitches: 1.5 }),
      counter(sleeve, { firstRowSide: 'left' }),
      counter(sleeve, { marks: [{ id: 'm', text: '', row: 1 }] }),
      counter(sleeve, { source: { calculationId: 'a' } }),
      progress(sleeve, { currentRow: 40 }),
      progress(sleeve, { completedRows: [2, 3] }),
      progress(sleeve, { stitchesDone: 2 }),
      progress(back, { stitchesDone: 111 }),
    ]
    for (const [i, content] of bad.entries()) await expect(importProject(blob(content)), String(i)).rejects.toMatchObject({ code: 'invalid' })
    for (const table of db.tables) expect(await table.count(), table.name).toBe(0)
  })

  it('keeps a counter whose calculation is missing, as version 0.4.0 can leave it', async () => {
    const { projectId, calculation, sleeve } = await sample()
    await db.calculations.delete(calculation)
    const file = await exported(projectId)
    await deleteProject(projectId)
    await importProject(blob(file))
    expect(await db.counters.get(sleeve)).toMatchObject({ rows: 116, name: 'Рукав 1' })
    expect(await db.counters.get(sleeve)).not.toHaveProperty('source')
    expect(await db.progress.get(sleeve)).toMatchObject({ currentRow: 34 })
  })
})

describe('an import that conflicts', () => {
  async function conflict(change: (file: Record<string, unknown>) => object = (f) => f) {
    const ids = await sample()
    const file = await exported(ids.projectId)
    await changeProgress(ids.scarf, finishRow)
    const result = await importProject(blob(change(file)))
    expect(result.status).toBe('conflict')
    return { ...ids, file, conflict: (result as { conflict: ImportConflict }).conflict }
  }

  it('is noticed if only a counter has changed, and counts rows and marks of counters', async () => {
    const { conflict: c } = await conflict()
    // 1 of the chart, 33, 89, and 2 or 3 of the scarf.
    expect([c.localRows, c.importedRows]).toEqual([126, 125])
    expect([c.localMarks, c.importedMarks, c.localCounters, c.bundle.counters.length]).toEqual([1, 1, 3, 3])
  })

  it('replaces the counters with their progress, and returns their ids', async () => {
    const { conflict: c, projectId, chart, sleeve, scarf, back } = await conflict()
    const extra = await addCounter((await createProject('Other', 'knitting')).id, { name: 'Other' }, 5)
    expect((await takeImported(c)).sort()).toEqual([chart, sleeve, scarf, back].sort())
    const { project: _, ...stored } = await readBundle(projectId)
    const { project: __, ...imported } = c.bundle
    const sorted = (b: typeof stored) => ({ counters: b.counters.map((x) => x.id).sort(), progress: [...b.progress].sort((x, y) => (x.chartId < y.chartId ? -1 : 1)) })
    expect(sorted(stored)).toEqual(sorted(imported))
    expect(await db.progress.get(extra)).toMatchObject({ currentRow: 5 })
  })

  it('tells that a backup of an older app has no counters, and leaves nothing behind if it is taken', async () => {
    const { conflict: c, projectId, chart } = await conflict(({ counters: _, ...f }) => ({ ...f, schemaVersion: 4, progress: (f.progress as RowProgress[]).filter((p) => p.completedRows.length === 1) }))
    expect([c.localCounters, c.bundle.counters.length]).toEqual([3, 0])
    await takeImported(c)
    expect((await readBundle(projectId)).counters).toEqual([])
    expect(await db.progress.toCollection().primaryKeys()).toEqual([chart])
  })

  it('keeps both, with counters that are independent and linked to the copied calculation', async () => {
    const { conflict: c, projectId } = await conflict()
    const before = await readBundle(projectId)
    await keepBoth(c, 'Copy')
    expect(await readBundle(projectId)).toEqual(before)
    const copy = await readBundle((await db.projects.toArray()).find((p) => p.id !== projectId)!.id)
    expect(copy.counters.map((x) => x.name).sort()).toEqual(before.counters.map((x) => x.name).sort())
    const all = [...before.counters, ...copy.counters].map((x) => x.id)
    expect(new Set(all).size).toBe(6)
    const linked = copy.counters.find((x) => x.source)!
    expect(linked.source).toEqual({ ...before.counters.find((x) => x.source)!.source, calculationId: copy.calculations[0]!.id })
    expect(await db.progress.get(linked.id)).toMatchObject({ currentRow: 34 })
    await deleteProject(copy.project.id)
    expect(await readBundle(projectId)).toEqual(before)
  })
})

it('reads backups of versions 1 to 5, without counters', async () => {
  const images = backupV4.charts.filter((c) => c.source === 'image').map((c) => c.id)
  const { cells: _cells, calculations: _calculations, ...rest } = backupV4
  const only = <T extends { chartId: string }>(items: T[]) => items.filter((p) => images.includes(p.chartId))
  const v1 = { ...rest, schemaVersion: 1, charts: backupV4.charts.filter((c) => images.includes(c.id)).map(({ source: _, marks: __, ...c }: Record<string, unknown>) => c), progress: only(backupV4.progress) }
  for (const [version, file] of [v1, backupV2, backupV3, backupV4, backupV5].entries()) {
    expect(file.schemaVersion).toBe(version + 1)
    await Promise.all(db.tables.map((t) => t.clear()))
    expect((await importProject(blob(file))).status, String(version + 1)).toBe('added')
    const bundle = await readBundle(file.project.id)
    expect(bundle.counters).toEqual([])
    expect([bundle.charts.length, bundle.progress.length]).toEqual([file.charts.length, file.progress.length])
    // Files that version 0.4.0 made come out the same.
    if (version >= 3) expect({ ...(await exported(file.project.id)), exportedAt: 0 }).toEqual({ ...file, exportedAt: 0 })
  }
})

it('imports a project again that version 0.4.0 deleted, which leaves its counters behind', async () => {
  const { projectId, sleeve } = await sample()
  const file = await exported(projectId)
  await changeProgress(sleeve, finishRow)
  // What 0.4.0 does: it knows neither the counters nor their progress.
  for (const c of await db.charts.toArray()) await db.progress.delete(c.id)
  for (const table of [db.projects, db.charts, db.images, db.cells, db.calculations, db.localState]) await table.clear()
  expect([await db.counters.count(), await db.progress.count()]).toEqual([3, 3])
  expect((await importProject(blob(file))).status).toBe('added')
  expect(await db.progress.get(sleeve)).toMatchObject({ currentRow: 34 })
  expect([await db.counters.count(), await db.progress.count()]).toEqual([3, 4])
})
