import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { beforeEach, describe, expect, it } from 'vitest'
import old from '../../test-support/backup-v5-brand.json'
import { sameLines } from '../domain/calc/crossStitch'
import { CellsEditor } from '../domain/cells/editor'
import type { CellsChart, CrossStitchCalculation } from '../domain/types'
import { db } from './db'
import { changeThreadLines, readBundle, renameCalculation, updateCells } from './repository'
import { exportProject, importProject } from './transfer'

// Threads had a brand before version 5 was released. The file was exported by the app as it was then.

const projectId = old.project.id
const [picture, chart] = old.charts as [(typeof old.charts)[0], (typeof old.charts)[1]]
const calculationId = old.calculations[0]!.id
const load = (content: unknown) => importProject(new Blob([JSON.stringify(content)]))
const withoutBrand = <T>(value: T): T => JSON.parse(JSON.stringify(value, (key, v) => (key === 'brand' ? undefined : v)))

/** What is really stored, without going through the app. */
async function stored(table: string): Promise<string> {
  const plain = await new Dexie('ribbit-rows').open()
  const rows = await plain.table(table).toArray()
  plain.close()
  return JSON.stringify(rows)
}

beforeEach(async () => {
  await db.delete()
  await db.open()
})

it('imports an old backup with brands, and leaves them out', async () => {
  expect(JSON.stringify(old).match(/"brand":"dmc"/g)).toHaveLength(5)
  expect((await load(old)).status).toBe('added')
  for (const table of ['cells', 'charts', 'calculations']) expect(await stored(table)).not.toContain('brand')
  const { cells, charts, calculations } = await readBundle(projectId)
  expect(cells[0]!.palette).toEqual(withoutBrand(old.cells[0]!.palette))
  expect(charts.find((c) => c.id === picture.id)).toMatchObject({ threads: withoutBrand(picture.threads) })
  expect(calculations).toEqual(withoutBrand(old.calculations))
  const file = JSON.parse(await (await exportProject(projectId)).file.text())
  expect(file.schemaVersion).toBe(5)
  expect(JSON.stringify(file)).not.toContain('brand')
})

describe('records on the device that still have brands', () => {
  beforeEach(async () => {
    await load(old)
    const { data } = (await db.cells.get(chart.id))!
    await db.table('cells').put({ chartId: chart.id, projectId, palette: old.cells[0]!.palette, data })
    await db.table('charts').put(picture)
    await db.table('calculations').bulkPut(old.calculations)
    for (const table of ['cells', 'charts', 'calculations']) expect(await stored(table)).toContain('"brand":"dmc"')
  })

  it('are read without them, and exported without them', async () => {
    expect(db.verno).toBe(4)
    const bundle = await readBundle(projectId)
    expect(JSON.stringify([bundle.cells[0]!.palette, bundle.charts, bundle.calculations])).not.toContain('brand')
    const calculation = bundle.calculations[0] as CrossStitchCalculation
    // So the chart does not look changed.
    const counts = [5, 5, 5]
    expect(sameLines(calculation.lines, bundle.cells[0]!.palette.map(({ name, color, thread }, i) => ({ name, ...(color && { color }), ...(thread && { thread }), count: counts[i]! })))).toBe(true)
    expect(await (await exportProject(projectId)).file.text()).not.toContain('brand')
  })

  it('lose them when they are changed', async () => {
    const { rows, stitches } = (await db.charts.get(chart.id)) as CellsChart
    const editor = new CellsEditor((await db.cells.get(chart.id))!, stitches, rows)
    expect(editor.setThread(1, { code: '310' })).toBe(false)
    expect(editor.setThread(3, { code: '907' })).toBe(true)
    await updateCells(chart.id, { palette: editor.palette, data: editor.data })
    await changeThreadLines(picture.id, (lines) => lines.map((l) => ({ ...l, count: l.count + 1 })))
    await renameCalculation(calculationId, 'Нова')
    for (const table of ['cells', 'charts', 'calculations']) {
      expect(await stored(table)).not.toContain('brand')
      expect(await stored(table)).toContain('"code":"310"')
    }
  })
})
