import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { CHART, GRID, generateChart } from '../../test-support/chart'
import { rectToQuad } from '../domain/grid/mapping'
import { needsBackup } from '../domain/transfer/reminder'
import { addStitch, finishRow, jumpTo } from '../domain/progress/progress'
import type { Chart } from '../domain/types'
import { db } from './db'
import { addCellsChart, addChart, changeProgress, createProject, deleteChart, deleteProject, readBundle, updateChart, type NewChart } from './repository'
import { sourceKey } from './thumbnails'
import { exportProject, importProject, keepBoth, takeImported, type ImportConflict } from './transfer'

const chartPng = generateChart()
const chart: NewChart = {
  name: 'Спинка',
  rows: 106,
  stitches: 72,
  crop: rectToQuad({ x: GRID.left, y: GRID.top, width: GRID.right - GRID.left, height: GRID.bottom - GRID.top }),
  firstRowEdge: 'bottom',
  stitchNumberingSide: 'right',
  firstRowDirection: 'rtl',
  alternating: true,
  rowOffset: 62,
  stitchOffset: 11,
}

const imageOf = (c: Chart) => (c.source === 'image' ? c.imageId : undefined)

async function snapshot(projectId: string) {
  const { images, ...rest } = await readBundle(projectId)
  const withBytes = images.map(async ({ blob, ...image }) => ({
    ...image,
    type: blob.type,
    bytes: Buffer.from(await blob.arrayBuffer()).toString('base64'),
  }))
  return { ...rest, images: await Promise.all(withBytes) }
}

async function sampleProject() {
  const project = await createProject('Светр «Жаба» 🐸', 'knitting')
  const png = { blob: new Blob([chartPng], { type: 'image/png' }), mimeType: 'image/png', width: CHART.width, height: CHART.height }
  const allBytes = new Blob([Uint8Array.from({ length: 70_000 }, (_, i) => i % 256)], { type: 'image/webp' })
  const first = await addChart(project.id, chart, png)
  await addChart(project.id, { ...chart, name: 'B', alternating: false, rowOffset: -3 }, { blob: allBytes, mimeType: 'image/webp', width: 10, height: 20 })
  await changeProgress(first, finishRow)
  await changeProgress(first, (p, g) => jumpTo(p, g, { row: 40, stitch: 12 }))
  return { project, first }
}

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()))
})

describe('export and import', () => {
  it('reproduces the project exactly', async () => {
    const { project } = await sampleProject()
    const before = await snapshot(project.id)
    const chartId = before.charts[0]!.id
    const withoutThumbnail = (await exportProject(project.id)).file
    await db.thumbnails.add({ chartId, sourceKey: sourceKey(before.charts[0]!), blob: new Blob(['small']), width: 1, height: 1 })
    const { file, exportedAt } = await exportProject(project.id)
    expect(await snapshot(project.id)).toEqual(before)
    const parse = async (b: Blob) => ({ ...JSON.parse(await b.text()), exportedAt: 0 })
    expect(await parse(file)).toEqual(await parse(withoutThumbnail))

    await deleteProject(project.id)
    for (const table of db.tables) expect(await table.count(), table.name).toBe(0)

    expect((await importProject(file)).status).toBe('added')
    const after = await snapshot(project.id)
    expect(after).toEqual(before)
    expect(after.images.some((i) => i.bytes === chartPng.toString('base64'))).toBe(true)
    expect((await db.localState.get(project.id))?.lastExportedAt).toBe(exportedAt)

    const again = await exportProject(project.id)
    const content = async (b: Blob) => ({ ...JSON.parse(await b.text()), exportedAt: 0 })
    expect(await content(again.file)).toEqual(await content(file))
  })

  it('rejects damaged and newer files without storing anything', async () => {
    const { project } = await sampleProject()
    const good = JSON.parse(await (await exportProject(project.id)).file.text())
    await deleteProject(project.id)
    const bad: [unknown, string][] = [
      ['nonsense', 'invalid'],
      [{ ...good, schemaVersion: 2 }, 'newer'],
      [{ ...good, images: [] }, 'invalid'],
      [{ ...good, progress: [] }, 'invalid'],
      [{ ...good, charts: [{ ...good.charts[0], crop: [...good.charts[0].crop].reverse() }, good.charts[1]] }, 'invalid'],
      [{ ...good, charts: [{ ...good.charts[0], rows: 0 }, good.charts[1]] }, 'invalid'],
      [{ ...good, images: good.images.map((i: object) => ({ ...i, mimeType: 'image/svg+xml' })) }, 'invalid'],
    ]
    for (const [content, code] of bad)
      await expect(importProject(new Blob([JSON.stringify(content)]))).rejects.toMatchObject({ code })
    for (const table of db.tables) expect(await table.count()).toBe(0)
  })
})

describe('import conflicts', () => {
  /** An export, followed by one more stitch on this device. */
  async function conflicting() {
    const { project, first } = await sampleProject()
    const { file, exportedAt } = await exportProject(project.id)
    const exported = await snapshot(project.id)
    await changeProgress(first, addStitch)
    const local = await snapshot(project.id)
    const result = await importProject(file)
    if (result.status !== 'conflict') throw new Error('Expected a conflict')
    return { project, first, exportedAt, exported, local, conflict: result.conflict as ImportConflict }
  }

  it('recognises an identical project', async () => {
    const { project } = await sampleProject()
    const { file } = await exportProject(project.id)
    expect((await importProject(file)).status).toBe('same')
  })

  it('reports both versions and changes nothing', async () => {
    const { project, exported, local, conflict } = await conflicting()
    expect(await snapshot(project.id)).toEqual(local)
    expect(conflict.local.updatedAt).toBeGreaterThan(exported.project.updatedAt)
    expect(conflict.bundle.project.updatedAt).toBe(exported.project.updatedAt)
    expect([conflict.localRows, conflict.importedRows]).toEqual([1, 1])
  })

  it('takes the imported version exactly', async () => {
    const { project, exported, exportedAt, conflict } = await conflicting()
    expect((await takeImported(conflict)).sort()).toEqual(exported.charts.map((c) => c.id).sort())
    expect(await snapshot(project.id)).toEqual(exported)
    expect((await db.localState.get(project.id))?.lastExportedAt).toBe(exportedAt)
    expect(await db.images.count()).toBe(2)
  })

  it('does not replace a project that changed after the comparison', async () => {
    const { project, first, conflict } = await conflicting()
    await changeProgress(first, addStitch)
    const before = await snapshot(project.id)
    await expect(takeImported(conflict)).rejects.toMatchObject({ code: 'changed' })
    expect(await snapshot(project.id)).toEqual(before)
  })

  it('restores the local version if replacing fails halfway', async () => {
    const { project, local, conflict } = await conflicting()
    const duplicate = { ...conflict.bundle, images: [...conflict.bundle.images, conflict.bundle.images[0]!] }
    await expect(takeImported({ ...conflict, bundle: duplicate })).rejects.toThrow()
    expect(await snapshot(project.id)).toEqual(local)
  })

  it('keeps both, with an independent copy', async () => {
    const { project, exported, local, conflict } = await conflicting()
    const copy = await keepBoth(conflict, 'Copy')
    expect(await snapshot(project.id)).toEqual(local)

    const stored = await snapshot(copy.id)
    expect(stored.project).toEqual({ ...exported.project, id: copy.id, name: 'Copy' })
    const shared = new Set([...local.charts, ...local.images].map((x) => x.id))
    for (const x of [...stored.charts, ...stored.images]) expect(shared.has(x.id)).toBe(false)

    // Compared chart by chart, because new ids change the order of the records.
    const contents = (s: typeof stored) =>
      s.charts
        .map((c) => ({
          ...c, id: '', projectId: '', imageId: '',
          image: s.images.find((i) => i.id === imageOf(c))?.bytes,
          progress: { ...s.progress.find((p) => p.chartId === c.id), chartId: '' },
        }))
        .sort((x, y) => x.order - y.order)
    expect(contents(stored)).toEqual(contents(exported))

    await deleteProject(copy.id)
    expect(await snapshot(project.id)).toEqual(local)
  })
})

describe('repository', () => {
  it('does not lose quick taps', async () => {
    const { first } = await sampleProject()
    const start = (await db.progress.get(first))!.stitchesDone
    await Promise.all(Array.from({ length: 10 }, () => changeProgress(first, addStitch)))
    expect((await db.progress.get(first))!.stitchesDone).toBe(start + 10)
  })

  it('replaces an image without touching progress or leaving the old image behind', async () => {
    const { project, first } = await sampleProject()
    const progress = await db.progress.get(first)
    const image = { blob: new Blob(['new'], { type: 'image/png' }), mimeType: 'image/png', width: 5, height: 6 }
    await updateChart(first, chart, image)
    const imageId = imageOf((await db.charts.get(first))!)
    expect(await (await db.images.get(imageId!))!.blob.text()).toBe('new')
    expect(await db.images.where('projectId').equals(project.id).count()).toBe(2)
    expect(await db.progress.get(first)).toEqual(progress)
  })

  it('updates the project timestamp on progress, and trims progress with the grid', async () => {
    const { project, first } = await sampleProject()
    const before = (await db.projects.get(project.id))!.updatedAt
    await updateChart(first, { ...chart, rows: 20 })
    expect((await db.projects.get(project.id))!.updatedAt).toBeGreaterThan(before)
    expect((await db.progress.get(first))!.currentRow).toBe(20)
  })
})

it('reminds about a backup only when it is due', () => {
  const day = 24 * 60 * 60 * 1000
  const project = { id: 'p', name: 'P', craft: 'knitting' as const, createdAt: 0, updatedAt: 5 * day }
  const local = { projectId: 'p', lastExportedAt: null, reminderSnoozedUntil: 0 }
  expect(needsBackup(project, local, 14 * day)).toBe(false)
  expect(needsBackup(project, local, 15 * day)).toBe(true)
  expect(needsBackup(project, { ...local, reminderSnoozedUntil: 16 * day }, 15 * day)).toBe(false)
  expect(needsBackup(project, { ...local, lastExportedAt: 6 * day }, 30 * day)).toBe(false)
  expect(needsBackup(project, { ...local, lastExportedAt: 4 * day }, 30 * day)).toBe(true)
})

describe('charts made of cells', () => {
  const { crop: _crop, ...layout } = chart
  const cellsChart = { ...layout, rows: 3, stitches: 2, cellRatio: 1.4 }
  const cells = { palette: [{ id: 'a', name: '', color: '#9bd36a' }], data: Uint8Array.from([0, 1, 1, 0, 1, 1]) }

  it('are stored with their cells and progress, and deleted with them', async () => {
    const { project } = await sampleProject()
    const id = await addCellsChart(project.id, cellsChart, cells)
    expect(await db.charts.get(id)).toMatchObject({ ...cellsChart, source: 'cells', order: 2 })
    expect(await db.cells.get(id)).toEqual({ ...cells, chartId: id, projectId: project.id })
    expect(await db.progress.get(id)).toMatchObject({ completedRows: [], currentRow: 1 })
    await deleteChart(id)
    expect(await db.cells.count()).toBe(0)
    expect(await db.images.count()).toBe(2)

    await addCellsChart(project.id, cellsChart, cells)
    await deleteProject(project.id)
    for (const table of db.tables) expect(await table.count(), table.name).toBe(0)
  })

  it('must have exactly one value per cell', async () => {
    const { project } = await sampleProject()
    await expect(addCellsChart(project.id, { ...cellsChart, rows: 4 }, cells)).rejects.toThrow()
    expect(await db.charts.count()).toBe(2)
  })
})
