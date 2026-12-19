import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { CHART, GRID, generateChart } from '../../test-support/chart'
import { rectToQuad } from '../domain/grid/mapping'
import { needsBackup } from '../domain/transfer/reminder'
import { addStitch, finishRow, jumpTo } from '../domain/progress/progress'
import { db } from './db'
import { addChart, changeProgress, createProject, deleteProject, readBundle, updateChart, type NewChart } from './repository'
import { exportProject, importProject } from './transfer'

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
    const { file, exportedAt } = await exportProject(project.id)
    expect(await snapshot(project.id)).toEqual(before)

    await deleteProject(project.id)
    for (const table of db.tables) expect(await table.count(), table.name).toBe(0)

    await importProject(file)
    const after = await snapshot(project.id)
    expect(after).toEqual(before)
    expect(after.images.some((i) => i.bytes === chartPng.toString('base64'))).toBe(true)
    expect((await db.localState.get(project.id))?.lastExportedAt).toBe(exportedAt)

    const again = await exportProject(project.id)
    const content = async (b: Blob) => ({ ...JSON.parse(await b.text()), exportedAt: 0 })
    expect(await content(again.file)).toEqual(await content(file))
  })

  it('refuses a project that is already here and changes nothing', async () => {
    const { project, first } = await sampleProject()
    const { file } = await exportProject(project.id)
    await changeProgress(first, addStitch)
    const before = await snapshot(project.id)
    await expect(importProject(file)).rejects.toMatchObject({ code: 'exists' })
    expect(await snapshot(project.id)).toEqual(before)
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
      [{ ...good, charts: [{ ...good.charts[0], rows: 0 }, good.charts[1]] }, 'invalid'],
      [{ ...good, images: good.images.map((i: object) => ({ ...i, mimeType: 'image/svg+xml' })) }, 'invalid'],
    ]
    for (const [content, code] of bad)
      await expect(importProject(new Blob([JSON.stringify(content)]))).rejects.toMatchObject({ code })
    for (const table of db.tables) expect(await table.count()).toBe(0)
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
    const { imageId } = (await db.charts.get(first))!
    expect(await (await db.images.get(imageId))!.blob.text()).toBe('new')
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
