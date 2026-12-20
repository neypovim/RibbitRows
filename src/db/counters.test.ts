import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SWEATER_INPUTS } from '../../test-support/calculations'
import { stubStorage } from '../../test-support/storage'
import { EMPTY_FORM } from '../domain/calc/form'
import { addStitch, finishRow } from '../domain/progress/progress'
import { DEFAULT_LAYOUT, type CounterSource } from '../domain/types'
import { db } from './db'
import { addCalculation, addCellsChart, addCounter, changeMarks, changeProgress, createProject, deleteCalculation, deleteChart, deleteCounter, deleteProject } from './repository'

const addChart = (projectId: string) =>
  addCellsChart(projectId, { ...DEFAULT_LAYOUT, name: 'Chart', rows: 4, stitches: 3, cellRatio: 1 }, { palette: [], data: new Uint8Array(12) })
const source = (calculationId: string, changes: Partial<CounterSource> = {}): CounterSource => ({ calculationId, pieceId: 'sleeve', copy: 1, rows: 116, ...changes })
const changedAt = async (projectId: string) => (await db.projects.get(projectId))!.updatedAt
const progressIds = async () => (await db.progress.toCollection().primaryKeys()).sort()

beforeEach(async () => {
  stubStorage()
  await Promise.all(db.tables.map((t) => t.clear()))
})
afterEach(() => vi.unstubAllGlobals())

describe('counters', () => {
  it('are stored with progress of their own, in the order of adding', async () => {
    const { id: projectId, updatedAt } = await createProject('Sweater', 'knitting')
    const scarf = await addCounter(projectId, { name: '  Scarf ' })
    const back = await addCounter(projectId, { name: 'Back', rows: 180, stitches: 110, firstRowSide: 'right' })
    // Only what is known is stored.
    expect(await db.counters.get(scarf)).toEqual({ id: scarf, projectId, name: 'Scarf', order: 0 })
    expect(await db.counters.get(back)).toEqual({ id: back, projectId, name: 'Back', order: 1, rows: 180, stitches: 110, firstRowSide: 'right' })
    expect(await progressIds()).toEqual([scarf, back].sort())
    expect(await changedAt(projectId)).toBeGreaterThan(updatedAt)
  })

  it('need a name and a project, or nothing is stored', async () => {
    const { id } = await createProject('Sweater', 'knitting')
    await expect(addCounter(id, { name: ' ' })).rejects.toThrow()
    await expect(addCounter('missing', { name: 'A' })).rejects.toThrow()
    expect([await db.counters.count(), await db.progress.count()]).toEqual([0, 0])
    expect((await db.counters.get(await addCounter(id, { name: 'x'.repeat(300) })))!.name).toHaveLength(100)
  })

  it('exist once for every part that is knitted, of a calculation in the same project', async () => {
    const { id } = await createProject('Sweater', 'knitting')
    const other = await createProject('Other', 'knitting')
    const calculation = await addCalculation(id, 'Yarn', SWEATER_INPUTS)
    await addCounter(id, { name: 'Sleeve 1', rows: 116, source: source(calculation) })
    await addCounter(id, { name: 'Sleeve 2', rows: 116, source: source(calculation, { copy: 2 }) })
    await expect(addCounter(id, { name: 'Again', rows: 116, source: source(calculation) })).rejects.toThrow()
    await expect(addCounter(other.id, { name: 'Elsewhere', rows: 116, source: source(calculation) })).rejects.toThrow()
    await expect(addCounter(id, { name: 'Nowhere', rows: 116, source: source('missing') })).rejects.toThrow()
    expect(await db.counters.count()).toBe(2)
  })

  it('have marks like charts', async () => {
    const { id: projectId } = await createProject('Sweater', 'knitting')
    const id = await addCounter(projectId, { name: 'Sleeve' })
    const before = await changedAt(projectId)
    await changeMarks(id, () => [{ id: 'a', text: 'Increase', every: 6, from: 6 }])
    expect((await db.counters.get(id))!.marks).toEqual([{ id: 'a', text: 'Increase', every: 6, from: 6 }])
    expect(await changedAt(projectId)).toBeGreaterThan(before)
    await expect(changeMarks(id, () => Array.from({ length: 51 }, (_, i) => ({ id: String(i), text: 'x', row: 1 })))).rejects.toThrow()
    await changeMarks(id, () => [])
    expect(await db.counters.get(id)).toEqual({ id, projectId, name: 'Sleeve', order: 0 })
  })
})

describe('progress of counters', () => {
  it('stays when charts are changed and deleted, and the other way around', async () => {
    const { id: projectId } = await createProject('Sweater', 'knitting')
    const [first, second] = [await addChart(projectId), await addChart(projectId)]
    const counter = await addCounter(projectId, { name: 'Sleeve', rows: 116 })
    await changeProgress(first, finishRow)
    await changeProgress(second, addStitch)
    const ofCounter = await db.progress.get(counter)
    await deleteChart(first)
    expect(await db.progress.get(counter)).toEqual(ofCounter)
    expect(await progressIds()).toEqual([second, counter].sort())
    const ofChart = await db.progress.get(second)
    const before = await changedAt(projectId)
    await deleteCounter(counter)
    expect(await progressIds()).toEqual([second])
    expect(await db.progress.get(second)).toEqual(ofChart)
    expect(await db.counters.count()).toBe(0)
    expect(await changedAt(projectId)).toBeGreaterThan(before)
    await deleteCounter('missing')
  })

  it('is deleted with its project, and only with that one', async () => {
    const gone = await createProject('Gone', 'knitting')
    const kept = await createProject('Kept', 'knitting')
    await addCounter(gone.id, { name: 'A' })
    await addChart(gone.id)
    const counter = await addCounter(kept.id, { name: 'B' })
    await deleteProject(gone.id)
    expect(await db.counters.toCollection().primaryKeys()).toEqual([counter])
    expect(await progressIds()).toEqual([counter])
    await deleteProject(kept.id)
    for (const table of db.tables) expect(await table.count(), table.name).toBe(0)
  })

  it('stays when the calculation is deleted, and the counter goes on without it', async () => {
    const { id: projectId } = await createProject('Sweater', 'knitting')
    const [calculation, other] = [await addCalculation(projectId, 'Yarn', SWEATER_INPUTS), await addCalculation(projectId, 'Other', EMPTY_FORM)]
    const id = await addCounter(projectId, { name: 'Sleeve', rows: 116, source: source(calculation) })
    const linked = await addCounter(projectId, { name: 'Linked', rows: 9, source: source(other) })
    await changeMarks(id, () => [{ id: 'a', text: 'Increase', row: 6 }])
    const [progress, before] = [await db.progress.get(id), await db.counters.get(linked)]
    await deleteCalculation(calculation)
    expect(await db.counters.get(id)).toEqual({ id, projectId, name: 'Sleeve', order: 0, rows: 116, marks: [{ id: 'a', text: 'Increase', row: 6 }] })
    expect(await db.progress.get(id)).toEqual(progress)
    expect(await db.counters.get(linked)).toEqual(before)
  })
})
