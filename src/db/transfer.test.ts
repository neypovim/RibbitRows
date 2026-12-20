import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import backupV2 from '../../test-support/backup-v2.json'
import { SWEATER_INPUTS } from '../../test-support/calculations'
import { CHART, GRID, generateChart } from '../../test-support/chart'
import { stubStorage } from '../../test-support/storage'
import { EMPTY_FORM } from '../domain/calc/form'
import { countLines, CROSS_STITCH_VERSION, DEFAULT_CROSS_STITCH, evaluateCrossStitch } from '../domain/calc/crossStitch'
import { FORMULA_VERSION, formulaAge } from '../domain/calc/yarn'
import { rectToQuad } from '../domain/grid/mapping'
import { needsBackup } from '../domain/transfer/reminder'
import { addStitch, finishRow, jumpTo } from '../domain/progress/progress'
import type { Chart, RowMark, YarnCalculation, ThreadLine } from '../domain/types'
import { frogData } from '../../test-support/cells'
import { loadDraft, saveDraft } from '../platform/calculatorForms'
import { db } from './db'
import { addCalculation, duplicateCalculation, updateCalculation, addCellsChart, addChart, addCrossStitch, changeMarks, changeProgress, changeThreadLines, createProject, deleteCalculation, deleteChart, deleteProject, readBundle, updateCells, updateCellsLayout, updateChart, updateCrossStitch, type NewChart } from './repository'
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

/** Large enough for compression to pay off. */
const { crop: _crop, ...layout } = chart
const cellsChart = { ...layout, name: 'Cells', rows: 30, stitches: 20, cellRatio: 1.4 }
const cells = {
  palette: [{ id: 'a', name: '', color: '#9bd36a' }, { id: 'b', name: 'Knot', symbol: '●' }, { id: 'c', name: 'Both', color: '#1d2a1f', symbol: 'x' }],
  data: Uint8Array.from({ length: 600 }, (_, i) => (i * 7) % 4),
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
  const third = await addCellsChart(project.id, cellsChart, cells)
  await addCalculation(project.id, 'Основна', SWEATER_INPUTS)
  await addCalculation(project.id, 'Contrast', { ...EMPTY_FORM, margin: 'abc' })
  await changeProgress(third, finishRow)
  await changeProgress(first, finishRow)
  await changeProgress(first, (p, g) => jumpTo(p, g, { row: 40, stitch: 12 }))
  return { project, first }
}

/** The exported file, with image charts first: the order of records depends on their random ids. */
async function exportedJson(projectId: string) {
  const file = JSON.parse(await (await exportProject(projectId)).file.text())
  file.charts.sort((a: Chart, b: Chart) => a.order - b.order)
  return file
}

afterEach(() => vi.unstubAllGlobals())
beforeEach(async () => {
  stubStorage()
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
    const good = await exportedJson(project.id)
    await deleteProject(project.id)
    const bad: [unknown, string][] = [
      ['nonsense', 'invalid'],
      [{ ...good, schemaVersion: 6 }, 'newer'],
      [{ ...good, images: [] }, 'invalid'],
      [{ ...good, progress: [] }, 'invalid'],
      [{ ...good, charts: [{ ...good.charts[0], crop: [...good.charts[0].crop].reverse() }, ...good.charts.slice(1)] }, 'invalid'],
      [{ ...good, charts: [{ ...good.charts[0], rows: 0 }, ...good.charts.slice(1)] }, 'invalid'],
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
    expect([conflict.localRows, conflict.importedRows]).toEqual([2, 2])
    await deleteCalculation(local.calculations[0]!.id)
    const { file } = await exportProject(project.id)
    await addCalculation(project.id, 'One', EMPTY_FORM)
    await addCalculation(project.id, 'Two', EMPTY_FORM)
    const again = await importProject(file)
    if (again.status !== 'conflict') throw new Error('Expected a conflict')
    expect([again.conflict.localCalculations, again.conflict.bundle.calculations.length]).toEqual([3, 1])
  })

  it('counts the marks of all charts in both versions', async () => {
    const { project, first } = await sampleProject()
    const other = (await db.charts.where('projectId').equals(project.id).toArray()).find((c) => c.id !== first)!
    const add = (chartId: string, id: string) => changeMarks(chartId, (marks) => [...marks, { id, text: 'Decrease', row: 1 }])
    await changeMarks(first, () => [])
    await changeMarks(other.id, () => [])
    await add(first, 'a')
    const { file } = await exportProject(project.id)
    await add(first, 'b')
    await add(other.id, 'c')
    const result = await importProject(file)
    if (result.status !== 'conflict') throw new Error('Expected a conflict')
    expect([result.conflict.localMarks, result.conflict.importedMarks]).toEqual([3, 1])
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

    // The same for a calculation, and its unsaved changes are still there, too.
    const id = local.calculations[0]!.id
    saveDraft(id, EMPTY_FORM)
    const twice = { ...conflict.bundle, calculations: [...conflict.bundle.calculations, conflict.bundle.calculations[0]!] }
    await expect(takeImported({ ...conflict, bundle: twice })).rejects.toThrow()
    expect(await snapshot(project.id)).toEqual(local)
    expect(loadDraft(id)).toEqual(EMPTY_FORM)
  })

  it('removes the unsaved changes of replaced calculations, and no others', async () => {
    const { project, exported, conflict } = await conflicting()
    const onlyHere = await addCalculation(project.id, 'Only here', EMPTY_FORM)
    const elsewhere = await addCalculation((await createProject('Other', 'knitting')).id, 'Yarn', EMPTY_FORM)
    const replaced = [...exported.calculations.map((c) => c.id), onlyHere]
    for (const id of [...replaced, elsewhere]) saveDraft(id, EMPTY_FORM)
    const local = (await db.projects.get(project.id))!
    await takeImported({ ...conflict, local })
    expect((await snapshot(project.id)).calculations).toEqual(exported.calculations)
    expect(replaced.map(loadDraft)).toEqual([null, null, null])
    expect(loadDraft(elsewhere)).toEqual(EMPTY_FORM)
  })

  it('keeps both, with an independent copy', async () => {
    const { project, exported, local, conflict } = await conflicting()
    const copy = await keepBoth(conflict, 'Copy')
    expect(await snapshot(project.id)).toEqual(local)

    const stored = await snapshot(copy.id)
    expect(stored.project).toEqual({ ...exported.project, id: copy.id, name: 'Copy' })
    const shared = new Set([...local.charts, ...local.images, ...local.calculations].map((x) => x.id))
    for (const x of [...stored.charts, ...stored.images, ...stored.calculations]) expect(shared.has(x.id)).toBe(false)

    // Compared chart by chart, because new ids change the order of the records.
    const contents = (s: typeof stored) =>
      s.charts
        .map((c) => ({
          ...c, id: '', projectId: '', imageId: '',
          image: s.images.find((i) => i.id === imageOf(c))?.bytes,
          progress: { ...s.progress.find((p) => p.chartId === c.id), chartId: '' },
          cells: { ...s.cells.find((x) => x.chartId === c.id), chartId: '', projectId: '' },
        }))
        .sort((x, y) => x.order - y.order)
    expect(contents(stored)).toEqual(contents(exported))
    const calculations = (s: typeof stored) => s.calculations.map((c) => ({ ...c, id: '', projectId: '' })).sort((x, y) => x.order - y.order)
    expect(calculations(stored)).toEqual(calculations(exported))
    expect(stored.calculations.every((c) => c.projectId === copy.id)).toBe(true)
    // Unsaved changes of the original stay where they are.
    const id = local.calculations[0]!.id
    saveDraft(id, EMPTY_FORM)

    await deleteProject(copy.id)
    expect(await snapshot(project.id)).toEqual(local)
    expect(loadDraft(id)).toEqual(EMPTY_FORM)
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
  it('are stored with their cells and progress, and deleted with them', async () => {
    const { project } = await sampleProject()
    const id = await addCellsChart(project.id, cellsChart, cells)
    expect(await db.charts.get(id)).toMatchObject({ ...cellsChart, source: 'cells', order: 3 })
    expect(await db.cells.get(id)).toEqual({ ...cells, chartId: id, projectId: project.id })
    expect(await db.progress.get(id)).toMatchObject({ completedRows: [], currentRow: 1 })
    await deleteChart(id)
    expect(await db.cells.count()).toBe(1)
    expect(await db.images.count()).toBe(2)

    await addCellsChart(project.id, cellsChart, cells)
    await deleteProject(project.id)
    for (const table of db.tables) expect(await table.count(), table.name).toBe(0)
  })

  it('keep their cells and progress when the numbering changes', async () => {
    const { project } = await sampleProject()
    const id = await addCellsChart(project.id, cellsChart, cells)
    await changeProgress(id, finishRow)
    const before = { chart: await db.charts.get(id), cells: await db.cells.get(id), progress: await db.progress.get(id) }
    const { name, firstRowEdge, stitchNumberingSide, firstRowDirection, alternating, rowOffset } = cellsChart
    const layout = { name, firstRowEdge, stitchNumberingSide, firstRowDirection, alternating, rowOffset, stitchOffset: 5 }
    await updateCellsLayout(id, layout)
    expect(await db.charts.get(id)).toEqual({ ...before.chart, stitchOffset: 5 })
    expect(await db.cells.get(id)).toEqual(before.cells)
    expect(await db.progress.get(id)).toEqual(before.progress)
  })

  it('must have exactly one value per cell', async () => {
    const { project } = await sampleProject()
    await expect(addCellsChart(project.id, { ...cellsChart, rows: 4 }, cells)).rejects.toThrow()
    expect(await db.charts.count()).toBe(3)
  })

  const load = (content: unknown) => importProject(new Blob([JSON.stringify(content)]))

  it('are stored compressed in the backup, or as they are if the browser cannot compress', async () => {
    const { project } = await sampleProject()
    const before = await snapshot(project.id)
    const compressed = await exportedJson(project.id)
    expect(compressed.schemaVersion).toBe(3)
    expect(compressed.cells[0].encoding).toBe('deflate')
    expect(compressed.cells[0].data.length).toBeLessThan(200)

    vi.stubGlobal('CompressionStream', undefined)
    const raw = await exportedJson(project.id).finally(() => vi.unstubAllGlobals())
    expect(raw.cells[0]).toMatchObject({ encoding: 'raw', data: Buffer.from(cells.data).toString('base64') })

    for (const file of [compressed, raw]) {
      await deleteProject(project.id)
      expect((await load(file)).status).toBe('added')
      expect(await snapshot(project.id)).toEqual(before)
    }
  })

  it('reads backups of version 1, which only had images', async () => {
    const { project } = await sampleProject()
    const { cells: _cells, calculations: _calculations, ...file } = await exportedJson(project.id)
    const before = await snapshot(project.id)
    const isImage = (id: string) => before.charts.find((c) => c.id === id)?.source === 'image'
    await deleteProject(project.id)
    const old = {
      ...file,
      schemaVersion: 1,
      charts: file.charts.filter((c: Chart) => isImage(c.id)).map(({ source: _, ...c }: Chart) => c),
      progress: file.progress.filter((p: { chartId: string }) => isImage(p.chartId)),
    }
    expect((await load(old)).status).toBe('added')
    const after = await snapshot(project.id)
    expect(after.charts).toEqual(before.charts.filter((c) => isImage(c.id)))
    expect(after.progress).toEqual(before.progress.filter((p) => isImage(p.chartId)))
    expect(after.images).toEqual(before.images)
    expect(after.calculations).toEqual([])
  })

  it('are rejected if anything about them is wrong', async () => {
    const { project } = await sampleProject()
    const good = await exportedJson(project.id)
    await deleteProject(project.id)
    const base64 = (bytes: Uint8Array) => Buffer.from(bytes).toString('base64')
    const withCells = (changes: object) => ({ ...good, cells: [{ ...good.cells[0], ...changes }] })
    const withChart = (changes: object) => ({ ...good, charts: good.charts.map((c: Chart) => (c.source === 'cells' ? { ...c, ...changes } : c)) })
    const entry = (changes: object) => withCells({ palette: [{ ...cells.palette[0], ...changes }, ...cells.palette.slice(1)] })
    const deflate = async (bytes: Uint8Array<ArrayBuffer>) =>
      base64(new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer()))

    const bad: Record<string, unknown> = {
      'no cells': { ...good, cells: [] },
      'no list of cells': { ...good, cells: undefined },
      'cells twice': { ...good, cells: [good.cells[0], good.cells[0]] },
      'cells of an unknown chart': withCells({ chartId: 'nobody' }),
      'cells of an image chart': withCells({ chartId: good.charts[0].id }),
      'cells of another project': withCells({ projectId: 'other' }),
      'too few cells': withCells({ encoding: 'raw', data: base64(cells.data.slice(1)) }),
      'too many cells': withCells({ encoding: 'raw', data: base64(new Uint8Array(601)) }),
      'too few cells, compressed': withCells({ data: await deflate(cells.data.slice(1)) }),
      'far too many cells, compressed': withCells({ data: await deflate(new Uint8Array(5_000_000)) }),
      'damaged compression': withCells({ data: base64(new Uint8Array(40)) }),
      'text instead of base64': withCells({ encoding: 'raw', data: '%%%' }),
      'unknown encoding': withCells({ encoding: 'zip' }),
      'a color outside the palette': withCells({ palette: cells.palette.slice(1) }),
      'a palette that is too large': withCells({ palette: Array.from({ length: 256 }, (_, i) => ({ id: String(i), name: '', color: '#000000' })) }),
      'a repeated palette id': entry({ id: 'b' }),
      'a bad color': entry({ color: 'red' }),
      'an entry without color and symbol': entry({ color: undefined }),
      'a long symbol': entry({ symbol: '123456789' }),
      'no palette name': entry({ name: undefined }),
      'another grid size': withChart({ rows: 31 }),
      'a side that is too long': withChart({ rows: 301 }),
      'too many cells in the grid': withChart({ rows: 300, stitches: 300 }),
      'a bad cell shape': withChart({ cellRatio: 0 }),
      'an unknown kind of chart': withChart({ source: 'drawing' }),
      'no kind of chart': withChart({ source: undefined }),
    }
    for (const [what, content] of Object.entries(bad)) await expect(load(content), what).rejects.toMatchObject({ code: 'invalid' })
    for (const table of db.tables) expect(await table.count()).toBe(0)
    expect((await load(good)).status).toBe('added')
  })
})

describe('yarn calculations in a backup', () => {
  const load = (content: unknown) => importProject(new Blob([JSON.stringify(content)]))

  it('are missing in a real file of version 2, which is still read completely', async () => {
    expect(backupV2.schemaVersion).toBe(2)
    expect((await load(backupV2)).status).toBe('added')
    const { project, charts, images, progress, cells, calculations } = await snapshot(backupV2.project.id)
    expect(project).toEqual(backupV2.project)
    expect(charts).toHaveLength(2)
    expect(charts).toEqual(expect.arrayContaining(backupV2.charts))
    expect(progress).toEqual(expect.arrayContaining(backupV2.progress))
    expect(images.map((i) => i.bytes)).toEqual(backupV2.images.map((i) => i.data))
    expect(cells[0]!.palette).toEqual(backupV2.cells[0]!.palette)
    expect(cells[0]!.data).toEqual(Uint8Array.from(frogData()))
    expect(calculations).toEqual([])
  })

  it('may have been made with newer formulas', async () => {
    const { project } = await sampleProject()
    const file = await exportedJson(project.id)
    await deleteProject(project.id)
    const newer = file.calculations.map((c: YarnCalculation) => ({ ...c, formulaVersion: FORMULA_VERSION + 7 }))
    expect((await load({ ...file, calculations: newer })).status).toBe('added')
    const stored = (await snapshot(project.id)).calculations
    expect(stored).toEqual(newer)
    expect(stored.map((c) => formulaAge(c.formulaVersion))).toEqual(['newer', 'newer'])
    // And the number survives the next backup.
    expect((await exportedJson(project.id)).calculations).toEqual(newer)
  })

  it('are rejected if anything about them is wrong', async () => {
    const { project } = await sampleProject()
    const good = await exportedJson(project.id)
    await deleteProject(project.id)
    const first: YarnCalculation = good.calculations.find((c: YarnCalculation) => c.inputs.pieces.length > 0)
    const using = (c: unknown) => ({ ...good, calculations: [c] })
    const calculation = (changes: object) => using({ ...first, ...changes })
    const inputs = (changes: object) => calculation({ inputs: { ...first.inputs, ...changes } })
    const piece = (changes: object) => inputs({ pieces: [{ ...first.inputs.pieces[0], ...changes }] })
    const bad: Record<string, unknown> = {
      'no list': { ...good, calculations: undefined },
      'not an object': using('Yarn'),
      'the same id twice': { ...good, calculations: [first, first] },
      'another project': calculation({ projectId: 'other' }),
      'no id': calculation({ id: '' }),
      'no name': calculation({ name: '' }),
      'a long name': calculation({ name: 'x'.repeat(101) }),
      'a bad order': calculation({ order: -1 }),
      'no formula version': calculation({ formulaVersion: undefined }),
      'formula version 0': calculation({ formulaVersion: 0 }),
      'a formula version that is text': calculation({ formulaVersion: '1' }),
      'a bad date': calculation({ updatedAt: 1.5 }),
      'no inputs': calculation({ inputs: null }),
      'no yarn': inputs({ yarn: undefined }),
      'a number instead of text': inputs({ yarn: { grams: 50, meters: '100' } }),
      'no rows': inputs({ gauge: { stitches: '20' } }),
      'no rib gauge': inputs({ ribGauge: [] }),
      'an unknown swatch pattern': inputs({ swatch: { ...first.inputs.swatch, pattern: 'lace' } }),
      'a long margin': inputs({ margin: '1'.repeat(61) }),
      'no pieces': inputs({ pieces: undefined }),
      'too many pieces': inputs({ pieces: Array.from({ length: 51 }, (_, i) => ({ ...first.inputs.pieces[0], id: String(i) })) }),
      'the same piece twice': inputs({ pieces: [first.inputs.pieces[0], first.inputs.pieces[0]] }),
      'an unknown shape': piece({ kind: 'circle' }),
      'an unknown pattern': piece({ pattern: 'lace' }),
      'no width': piece({ width: null }),
      'a long piece name': piece({ name: 'x'.repeat(61) }),
    }
    for (const [what, content] of Object.entries(bad)) await expect(load(content), what).rejects.toMatchObject({ code: 'invalid' })
    for (const table of db.tables) expect(await table.count()).toBe(0)
    expect((await load(good)).status).toBe('added')
  })

  it('lose fields that this app does not know', async () => {
    const { project } = await sampleProject()
    const before = await snapshot(project.id)
    const file = await exportedJson(project.id)
    await deleteProject(project.id)
    const extra = file.calculations.map((c: YarnCalculation) => ({ ...c, html: '<b>', inputs: { ...c.inputs, price: 5 } }))
    await load({ ...file, calculations: extra })
    expect(await snapshot(project.id)).toEqual(before)
  })
})

describe('marks', () => {
  const load = (content: unknown) => importProject(new Blob([JSON.stringify(content)]))
  const marks: RowMark[] = [
    { id: 'a', text: 'Почати зменшення', row: 40 },
    { id: 'b', text: 'Increase', every: 6, from: 6 },
    { id: 'c', text: 'Cable', every: 8, from: 20, to: 60 },
    // Beyond the last row.
    { id: 'd', text: 'Later', row: 1500 },
  ]
  async function marked() {
    const { project, first } = await sampleProject()
    await changeMarks(first, () => marks)
    return { project, first }
  }

  it('make a backup version 4, which restores them exactly', async () => {
    const { project } = await marked()
    const before = await snapshot(project.id)
    const file = await exportedJson(project.id)
    expect(file.schemaVersion).toBe(4)
    await deleteProject(project.id)
    expect((await load(file)).status).toBe('added')
    expect(await snapshot(project.id)).toEqual(before)
    await deleteProject(project.id)
    await expect(load({ ...file, schemaVersion: 6 })).rejects.toMatchObject({ code: 'newer' })
  })

  it('leave a backup at version 3 if there are none, or none any more', async () => {
    const { project, first } = await sampleProject()
    const plain = await exportedJson(project.id)
    await changeMarks(first, () => marks)
    await changeMarks(first, () => [])
    const emptied = await exportedJson(project.id)
    for (const file of [plain, emptied]) {
      expect(file.schemaVersion).toBe(3)
      expect(file.charts.some((c: Chart) => 'marks' in c)).toBe(false)
    }
    // The same content counts as version 4, too.
    await deleteProject(project.id)
    expect((await load({ ...plain, schemaVersion: 4 })).status).toBe('added')
  })

  it('are read from version 3, as an older app writes them that does not know them', async () => {
    const { project, first } = await marked()
    const file = await exportedJson(project.id)
    await deleteProject(project.id)
    expect((await load({ ...file, schemaVersion: 3 })).status).toBe('added')
    expect((await db.charts.get(first))?.marks).toEqual(marks)
    expect((await exportedJson(project.id)).schemaVersion).toBe(4)
  })

  it('are rejected if anything about them is wrong', async () => {
    const { project } = await marked()
    const good = await exportedJson(project.id)
    await deleteProject(project.id)
    const using = (value: unknown) => ({ ...good, charts: [{ ...good.charts[0], marks: value }, ...good.charts.slice(1)] })
    const once = (changes: object) => using([{ ...marks[0], ...changes }])
    const repeating = (changes: object) => using([{ ...marks[2], ...changes }])
    const bad: Record<string, unknown> = {
      'no list': using({}),
      'null': using(null),
      'not an object': using(['40']),
      'too many': using(Array.from({ length: 51 }, (_, i) => ({ ...marks[0], id: String(i) }))),
      'the same id twice': using([marks[0], marks[0]]),
      'no id': once({ id: undefined }),
      'no text': once({ text: '' }),
      'a long text': once({ text: 'x'.repeat(101) }),
      'row 0': once({ row: 0 }),
      'half a row': once({ row: 1.5 }),
      'a row too far': once({ row: 2001 }),
      'neither kind': once({ row: undefined }),
      'both kinds': once({ every: 2, from: 2 }),
      'every row': repeating({ every: 1 }),
      'no first row': repeating({ from: undefined }),
      'an end before the start': repeating({ to: 19 }),
      'an end that is text': repeating({ to: '60' }),
    }
    for (const [what, content] of Object.entries(bad))
      for (const schemaVersion of [3, 4]) await expect(load({ ...(content as object), schemaVersion }), what).rejects.toMatchObject({ code: 'invalid' })
    for (const table of db.tables) expect(await table.count()).toBe(0)
    // Unknown fields are dropped.
    await load(using([{ ...marks[0], html: '<b>' }]))
    expect((await snapshot(project.id)).charts.find((c) => c.id === good.charts[0].id)?.marks).toEqual([marks[0]])
  })

  it('count as a change of the project, so an import asks which version to keep', async () => {
    const { project, first } = await sampleProject()
    const { file } = await exportProject(project.id)
    const before = await snapshot(project.id)
    await changeMarks(first, () => marks)
    const result = await importProject(file)
    expect(result.status).toBe('conflict')
    const { conflict } = result as { conflict: ImportConflict }
    const progress = await db.progress.get(first)
    expect(progress).toEqual(before.progress.find((p) => p.chartId === first))
    // The imported version replaces them.
    await takeImported(conflict)
    expect(await snapshot(project.id)).toEqual(before)
  })

  it('come with a copy, which is then independent', async () => {
    const { project, first } = await marked()
    const { file } = await exportProject(project.id)
    await changeMarks(first, (all) => all.slice(1))
    const result = await importProject(file)
    const copy = await keepBoth((result as { conflict: ImportConflict }).conflict, 'Copy')
    const [copied] = (await snapshot(copy.id)).charts.filter((c) => c.marks)
    expect(copied!.marks).toEqual(marks)
    expect((await db.charts.get(first))?.marks).toEqual(marks.slice(1))
  })

  it('survive changes of the grid, the layout and the cells', async () => {
    const { project, first } = await marked()
    await updateChart(first, { ...chart, rows: 30 })
    expect(await db.charts.get(first)).toMatchObject({ rows: 30, marks })
    const { id } = (await db.charts.where('projectId').equals(project.id).toArray()).find((c) => c.source === 'cells')!
    await changeMarks(id, () => marks)
    const { name, firstRowEdge, stitchNumberingSide, firstRowDirection, alternating, rowOffset, stitchOffset } = chart
    await updateCellsLayout(id, { name, firstRowEdge, stitchNumberingSide, firstRowDirection, alternating, rowOffset, stitchOffset })
    await updateCells(id, cells)
    expect((await db.charts.get(id))?.marks).toEqual(marks)
  })

  it('are limited in number, and need a chart', async () => {
    const { first } = await marked()
    await expect(changeMarks(first, () => Array.from({ length: 51 }, (_, i) => ({ ...marks[0]!, id: String(i) })))).rejects.toThrow()
    expect((await db.charts.get(first))?.marks).toEqual(marks)
    await expect(changeMarks('missing', () => marks)).rejects.toThrow()
  })
})

it('never changes progress when the cells of a chart are edited', async () => {
  const project = await createProject('Cells', 'knitting')
  const id = await addCellsChart(project.id, cellsChart, cells)
  for (const action of [finishRow, finishRow, addStitch, addStitch]) await changeProgress(id, action)
  const before = await readBundle(project.id)
  // Fewer colors, and no cell like before.
  await updateCells(id, { palette: [cells.palette[0]!], data: new Uint8Array(600).fill(1) })
  const after = await readBundle(project.id)
  expect(after.progress).toEqual(before.progress)
  expect(after.progress[0]).toMatchObject({ completedRows: [1, 2], currentRow: 3, stitchesDone: 2 })
  expect(after.cells[0]!.data.every((n) => n === 1)).toBe(true)
  // The thumbnail is out of date, and a backup is due again.
  expect(sourceKey(after.charts[0]!)).not.toBe(sourceKey(before.charts[0]!))
  expect(after.project.updatedAt).toBeGreaterThan(before.project.updatedAt)
  await expect(updateCells(id, { palette: [], data: new Uint8Array(599) })).rejects.toThrow()
  await expect(updateCells('missing', cells)).rejects.toThrow()
})

describe('threads', () => {
  const load = (content: unknown) => importProject(new Blob([JSON.stringify(content)]))
  const threaded = {
    ...cells,
    palette: cells.palette.map((e, i) => (i === 1 ? e : { ...e, thread: { brand: 'dmc' as const, code: ['Blanc', '', '01'][i]! } })),
  }
  async function embroidered() {
    const project = await createProject('Серветка', 'embroidery')
    const id = await addCellsChart(project.id, cellsChart, threaded)
    return { project, id }
  }

  it('make a backup version 5, which restores them exactly', async () => {
    const { project, id } = await embroidered()
    const before = await snapshot(project.id)
    const file = await exportedJson(project.id)
    expect(file.schemaVersion).toBe(5)
    await deleteProject(project.id)
    expect((await load(file)).status).toBe('added')
    expect(await snapshot(project.id)).toEqual(before)
    expect((await db.cells.get(id))?.palette).toEqual(threaded.palette)
  })

  it('are the only reason for version 5', async () => {
    const { project, id } = await embroidered()
    await updateCells(id, cells)
    expect((await exportedJson(project.id)).schemaVersion).toBe(3)
    await changeMarks(id, () => [{ id: 'a', text: 'x', row: 1 }])
    expect((await exportedJson(project.id)).schemaVersion).toBe(4)
    await updateCells(id, threaded)
    expect((await exportedJson(project.id)).schemaVersion).toBe(5)
  })

  it('are read from older versions, as an older app writes them that does not know them', async () => {
    const { project, id } = await embroidered()
    const file = await exportedJson(project.id)
    for (const schemaVersion of [2, 3, 4]) {
      await deleteProject(project.id)
      expect((await load({ ...file, schemaVersion })).status).toBe('added')
      expect((await db.cells.get(id))?.palette).toEqual(threaded.palette)
    }
  })

  it('are rejected if anything about them is wrong', async () => {
    const { project, id } = await embroidered()
    const good = await exportedJson(project.id)
    await deleteProject(project.id)
    const using = (thread: unknown) => ({ ...good, cells: [{ ...good.cells[0], palette: [{ ...threaded.palette[0], thread }, ...threaded.palette.slice(1)] }] })
    for (const thread of [null, '310', [], {}, { brand: 'dmc' }, { code: '310' }, { brand: 'other', code: '310' }, { brand: 'dmc', code: 310 }, ...['', ' ', ' 310', '1'.repeat(13)].map((code) => ({ brand: 'dmc', code }))])
      await expect(load(using(thread)), JSON.stringify(thread)).rejects.toMatchObject({ code: 'invalid' })
    for (const table of db.tables) expect(await table.count()).toBe(0)
    await load(using({ brand: 'dmc', code: '310', html: '<b>' }))
    expect((await db.cells.get(id))?.palette[0]?.thread).toEqual({ brand: 'dmc', code: '310' })
  })

  it('are counted when an import conflicts, replaced with it, and come with a copy', async () => {
    const { project, id } = await embroidered()
    const { file } = await exportProject(project.id)
    await updateCells(id, cells)
    const result = await importProject(file)
    if (result.status !== 'conflict') throw new Error('Expected a conflict')
    expect([result.conflict.localThreads, result.conflict.importedThreads]).toEqual([0, 2])
    const copy = await keepBoth(result.conflict, 'Copy')
    expect((await snapshot(copy.id)).cells[0]!.palette).toEqual(threaded.palette)
    expect((await db.cells.get(id))?.palette).toEqual(cells.palette)
    await takeImported(result.conflict)
    expect((await db.cells.get(id))?.palette).toEqual(threaded.palette)
  })
})

describe('typed threads of a chart with an image', () => {
  const load = (content: unknown) => importProject(new Blob([JSON.stringify(content)]))
  const lines: ThreadLine[] = [
    { id: 'a', name: '●', thread: { brand: 'dmc', code: '310' }, count: 1200 },
    { id: 'b', name: '', thread: { brand: 'dmc', code: 'Blanc' }, count: 0 },
    { id: 'c', name: 'Золото', count: 35 },
  ]
  async function typed() {
    const { project, first } = await sampleProject()
    await changeThreadLines(first, () => lines)
    return { project, first }
  }

  it('make a backup version 5, which restores them exactly', async () => {
    const { project, first } = await typed()
    const before = await snapshot(project.id)
    const file = await exportedJson(project.id)
    expect(file.schemaVersion).toBe(5)
    await deleteProject(project.id)
    expect((await load(file)).status).toBe('added')
    expect(await snapshot(project.id)).toEqual(before)
    expect(await db.charts.get(first)).toMatchObject({ threads: lines })
    await changeThreadLines(first, () => [])
    const emptied = await exportedJson(project.id)
    expect([emptied.schemaVersion, emptied.charts.some((c: Chart) => 'threads' in c)]).toEqual([3, false])
  })

  it('stay when the grid changes, and are counted in a conflict', async () => {
    const { project, first } = await typed()
    const { file } = await exportProject(project.id)
    await updateChart(first, { ...chart, rows: 30 })
    expect(await db.charts.get(first)).toMatchObject({ rows: 30, threads: lines })
    await changeThreadLines(first, (all) => all.slice(2))
    const result = await importProject(file)
    if (result.status !== 'conflict') throw new Error('Expected a conflict')
    expect([result.conflict.localThreads, result.conflict.importedThreads]).toEqual([1, 3])
  })

  it('belong only to charts with an image, and are limited', async () => {
    const { project, first } = await typed()
    const third = (await db.charts.where('projectId').equals(project.id).toArray()).find((c) => c.source === 'cells')!
    await expect(changeThreadLines(third.id, () => lines)).rejects.toThrow()
    await expect(changeThreadLines(first, () => Array.from({ length: 101 }, (_, i) => ({ ...lines[0]!, id: String(i) })))).rejects.toThrow()
    expect(await db.charts.get(first)).toMatchObject({ threads: lines })
  })

  it('are rejected if anything about them is wrong', async () => {
    const { project } = await typed()
    const good = await exportedJson(project.id)
    await deleteProject(project.id)
    const using = (threads: unknown) => ({ ...good, charts: [{ ...good.charts[0], threads }, ...good.charts.slice(1)] })
    const one = (changes: object) => using([{ ...lines[0], ...changes }])
    const bad = [
      using(null), using({}), using(['310']), using([lines[0], lines[0]]), using(Array.from({ length: 101 }, (_, i) => ({ ...lines[0], id: String(i) }))),
      one({ id: undefined }), one({ name: 1 }), one({ name: 'x'.repeat(41) }), one({ name: '', thread: undefined }), one({ thread: '310' }),
      one({ count: -1 }), one({ count: 1.5 }), one({ count: '5' }), one({ count: 1_000_000 }),
    ]
    for (const content of bad) await expect(load(content), JSON.stringify(content.charts[0].threads)).rejects.toMatchObject({ code: 'invalid' })
    for (const table of db.tables) expect(await table.count()).toBe(0)
  })
})

describe('cross-stitch calculations', () => {
  const load = (content: unknown) => importProject(new Blob([JSON.stringify(content)]))
  const inputs = { ...DEFAULT_CROSS_STITCH, fabricCount: '28', over: '2', waste: '' }
  const thread = { brand: 'dmc' as const, code: 'Blanc' }
  async function calculated() {
    const project = await createProject('Серветка', 'embroidery')
    const chartId = await addCellsChart(project.id, cellsChart, { ...cells, palette: cells.palette.map((e, i) => (i === 0 ? { ...e, thread } : e)) })
    const lines = countLines((await db.charts.get(chartId))!, await db.cells.get(chartId))
    const id = await addCrossStitch(project.id, 'Аїда', chartId, { inputs, lines })
    return { project, chartId, lines, id }
  }

  it('make a backup version 5, which restores them exactly', async () => {
    const { project, chartId, lines, id } = await calculated()
    // So that the calculation is the only reason.
    await updateCells(chartId, cells)
    const before = await snapshot(project.id)
    const file = await exportedJson(project.id)
    expect(file.schemaVersion).toBe(5)
    await deleteProject(project.id)
    expect((await load(file)).status).toBe('added')
    expect(await snapshot(project.id)).toEqual(before)
    expect(await db.calculations.get(id)).toMatchObject({ kind: 'cross-stitch', chartId, inputs, lines, formulaVersion: CROSS_STITCH_VERSION })
    await deleteCalculation(id)
    expect((await exportedJson(project.id)).schemaVersion).toBe(3)
  })

  it('keep their crosses when the chart changes, until they are updated', async () => {
    const { chartId, lines, id } = await calculated()
    await updateCells(chartId, { ...cells, data: new Uint8Array(600).fill(1) })
    expect(await db.calculations.get(id)).toMatchObject({ lines })
    const now = countLines((await db.charts.get(chartId))!, await db.cells.get(chartId))
    expect(now.map((l) => l.count)).toEqual([600, 0, 0])
    await updateCrossStitch(id, { inputs: DEFAULT_CROSS_STITCH, lines: now })
    expect(await db.calculations.get(id)).toMatchObject({ inputs: DEFAULT_CROSS_STITCH, lines: now, name: 'Аїда' })
    await deleteChart(chartId)
    expect(await db.calculations.get(id)).toMatchObject({ lines: now })
  })

  it('stay apart from yarn calculations', async () => {
    const { project, id, lines } = await calculated()
    await expect(updateCalculation(id, SWEATER_INPUTS)).rejects.toThrow()
    const yarn = await addCalculation(project.id, 'Yarn', SWEATER_INPUTS)
    await expect(updateCrossStitch(yarn, { inputs, lines })).rejects.toThrow()
    const copy = await duplicateCalculation(id, 'Copy')
    const { id: _id, name: _name, order: _order, updatedAt: _at, ...content } = (await db.calculations.get(id))!
    expect(await db.calculations.get(copy)).toMatchObject({ ...content, name: 'Copy', order: 2 })
    const file = await exportedJson(project.id)
    const before = await snapshot(project.id)
    await deleteProject(project.id)
    await load(file)
    expect(await snapshot(project.id)).toEqual(before)
  })

  it('belong to the copied chart in a copy, and survive without their chart', async () => {
    const { project, chartId, id } = await calculated()
    const { file } = await exportProject(project.id)
    await deleteChart(chartId)
    const orphan = (await exportProject(project.id)).file
    const result = await importProject(file)
    const copy = await snapshot((await keepBoth((result as { conflict: ImportConflict }).conflict, 'Copy')).id)
    expect(copy.calculations[0]).toMatchObject({ kind: 'cross-stitch', chartId: copy.charts[0]!.id })
    expect(copy.charts[0]!.id).not.toBe(chartId)
    await deleteProject(project.id)
    expect((await importProject(orphan)).status).toBe('added')
    expect(await db.calculations.get(id)).toMatchObject({ chartId })
  })

  it('are rejected if anything about them is wrong', async () => {
    const { project, lines } = await calculated()
    const good = await exportedJson(project.id)
    await deleteProject(project.id)
    const using = (changes: object) => ({ ...good, calculations: [{ ...good.calculations[0], ...changes }] })
    const line = (changes: object) => using({ lines: [{ ...lines[0], ...changes }] })
    const bad = [
      using({ kind: 'lace' }), using({ kind: undefined }), using({ kind: null }), using({ chartId: undefined }), using({ inputs: {} }), using({ inputs: { ...inputs, over: 2 } }),
      using({ inputs: { ...inputs, over: 'x'.repeat(61) } }), using({ lines: undefined }), using({ lines: Array.from({ length: 256 }, () => lines[0]) }),
      line({ name: undefined }), line({ color: 'red' }), line({ thread: '310' }), line({ count: -1 }), line({ count: 1_000_000 }),
    ]
    for (const content of bad) await expect(load(content), JSON.stringify(content.calculations[0]).slice(0, 300)).rejects.toMatchObject({ code: 'invalid' })
    for (const table of db.tables) expect(await table.count()).toBe(0)
    expect((await load(good)).status).toBe('added')
  })

  it('give the same result after a backup', async () => {
    const { project, id } = await calculated()
    const result = async () => {
      const c = (await db.calculations.get(id))!
      return c.kind === 'cross-stitch' ? evaluateCrossStitch({ ...c.inputs, waste: '30' }, c.lines) : null
    }
    const before = await result()
    expect(before!.total.upper).toBeGreaterThan(0)
    const { file } = await exportProject(project.id)
    await deleteProject(project.id)
    await importProject(file)
    expect(await result()).toEqual(before)
  })
})
