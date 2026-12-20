import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SWEATER_INPUTS } from '../../test-support/calculations'
import { stubStorage } from '../../test-support/storage'
import { EMPTY_FORM } from '../domain/calc/form'
import { findPart, type Part } from '../domain/calc/parts'
import { partHasChanged, takeOverPart, withNumbers } from '../domain/progress/counter'
import { addStitch, finishRow, removeStitch } from '../domain/progress/progress'
import { DEFAULT_LAYOUT, type CounterSource } from '../domain/types'
import { db } from './db'
import { addCalculation, addCellsChart, addCounter, changeCounter, changeMarks, changeProgress, createProject, deleteCalculation, deleteChart, deleteCounter, deleteProject, settlePart, startPart, updateCalculation } from './repository'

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

describe('counting', () => {
  it('does not lose quick taps, and can start in any row', async () => {
    const { id: projectId } = await createProject('Sweater', 'knitting')
    const id = await addCounter(projectId, { name: 'Scarf' }, 41)
    await Promise.all(Array.from({ length: 10 }, () => changeProgress(id, finishRow)))
    expect(await db.progress.get(id)).toMatchObject({ currentRow: 51, stitchesDone: 0 })
    await changeProgress(id, removeStitch)
    expect(await db.progress.get(id)).toMatchObject({ currentRow: 50 })
    await expect(addCounter(projectId, { name: 'Short', rows: 10 }, 11)).rejects.toThrow()
    for (const rows of [0, 1.5, 2001, NaN]) await expect(addCounter(projectId, { name: 'Bad', rows })).rejects.toThrow()
    expect(await db.counters.count()).toBe(1)
  })

  it('keeps all rows when the counter gets shorter and longer, and undoes steps from before', async () => {
    const { id: projectId } = await createProject('Sweater', 'knitting')
    const id = await addCounter(projectId, { name: 'Back', rows: 102, stitches: 110 }, 90)
    const step = (await changeProgress(id, (p, g) => addStitch(addStitch(p, g), g)))!
    const undone = { ...step.after, stitchesDone: 100 }
    await changeCounter(id, (c) => withNumbers(c, { rows: 84, stitches: 50 }))
    expect(await db.progress.get(id)).toEqual(step.after)
    expect(await changeProgress(id, finishRow)).toBeNull()
    await changeProgress(id, () => undone)
    expect(await db.progress.get(id)).toEqual({ ...undone, stitchesDone: 49 })
    await changeCounter(id, (c) => withNumbers(c, { rows: 102 }))
    expect(await db.counters.get(id)).toEqual({ id, projectId, name: 'Back', order: 0, rows: 102 })
    expect(await db.progress.get(id)).toMatchObject({ currentRow: 90, stitchesDone: 0 })
    await expect(changeCounter(id, (c) => ({ ...c, name: ' ' }))).rejects.toThrow()
    await expect(changeCounter('missing', (c) => c)).rejects.toThrow()
  })
})

describe('a counter from a part', () => {
  async function sweater() {
    const { id: projectId } = await createProject('Sweater', 'knitting')
    return { projectId, calculation: await addCalculation(projectId, 'Yarn', SWEATER_INPUTS) }
  }

  it('has numbers of its own, and stitches only if every row has the same', async () => {
    const { projectId, calculation } = await sweater()
    const body = await startPart(calculation, 'body', 1, 'Part')
    const sleeve = await startPart(calculation, 'sleeve', 2, 'Part')
    expect(await db.counters.get(body)).toEqual({
      id: body, projectId, name: 'Body', order: 0, rows: 147, stitches: 203, source: { calculationId: calculation, pieceId: 'body', copy: 1, rows: 147, stitches: 203 },
    })
    expect(await db.counters.get(sleeve)).toEqual({
      id: sleeve, projectId, name: 'Sleeve 2', order: 1, rows: 116, source: { calculationId: calculation, pieceId: 'sleeve', copy: 2, rows: 116 },
    })
    expect(await db.progress.get(sleeve)).toMatchObject({ completedRows: [], currentRow: 1 })
  })

  it('is started once, however often it is tapped, and again after it was deleted', async () => {
    const { projectId, calculation } = await sweater()
    const ids = await Promise.all([1, 2, 3].map(() => startPart(calculation, 'sleeve', 1, 'Part')))
    expect(new Set(ids).size).toBe(1)
    await changeProgress(ids[0]!, finishRow)
    expect(await startPart(calculation, 'sleeve', 1, 'Part')).toBe(ids[0])
    expect(await db.progress.get(ids[0]!)).toMatchObject({ currentRow: 2 })
    await deleteCounter(ids[0]!)
    expect(await startPart(calculation, 'sleeve', 1, 'Part')).not.toBe(ids[0])
    expect(await db.counters.where('projectId').equals(projectId).count()).toBe(1)
  })

  it('needs a part that is there and complete, and a name', async () => {
    const { projectId, calculation } = await sweater()
    for (const [piece, copy] of [['sleeve', 3], ['collar', 1]] as const) await expect(startPart(calculation, piece, copy, 'Part')).rejects.toThrow()
    await expect(startPart('missing', 'body', 1, 'Part')).rejects.toThrow()
    const unnamed = await addCalculation(projectId, 'Other', { ...SWEATER_INPUTS, pieces: [{ ...SWEATER_INPUTS.pieces[1]!, name: ' ' }, { ...SWEATER_INPUTS.pieces[2]!, height: '' }] })
    expect((await db.counters.get(await startPart(unnamed, 'body', 1, 'Part')))!.name).toBe('Part')
    await expect(startPart(unnamed, 'sleeve', 1, 'Part')).rejects.toThrow()
  })
})

describe('a calculation that is saved again', () => {
  const [hem, body, sleeve] = SWEATER_INPUTS.pieces
  const shorter = { ...SWEATER_INPUTS, pieces: [hem!, body!, { ...sleeve!, height: '30' }] }
  async function sleeves() {
    const { id: projectId } = await createProject('Sweater', 'knitting')
    const calculation = await addCalculation(projectId, 'Yarn', SWEATER_INPUTS)
    const add = (copy: number) => addCounter(projectId, { name: `Sleeve ${copy}`, rows: 116, source: source(calculation, { copy }) })
    return { projectId, calculation, first: await add(1), second: await add(2) }
  }

  it('changes only counters that have not started', async () => {
    const { calculation, first, second } = await sleeves()
    await changeProgress(first, (p, g) => Array.from({ length: 89 }).reduce<typeof p>((q) => finishRow(q, g), p))
    const [counter, progress] = [await db.counters.get(first), await db.progress.get(first)]
    await updateCalculation(calculation, shorter)
    expect([await db.counters.get(first), await db.progress.get(first)]).toEqual([counter, progress])
    expect(await db.counters.get(second)).toMatchObject({ rows: 84, source: { rows: 84 } })

    // The user is asked, and takes the new numbers over. No row is lost.
    const part = findPart(shorter, counter!.source!) as Part
    expect(partHasChanged(counter!, part)).toBe(true)
    await changeCounter(first, (c) => takeOverPart(c, part))
    expect(await db.counters.get(first)).toMatchObject({ rows: 84, source: { rows: 84 } })
    expect(await db.progress.get(first)).toEqual(progress)
  })

  it('takes the new numbers over or keeps its own, as the user decides, and loses no row', async () => {
    const { calculation, first, second } = await sleeves()
    for (const id of [first, second]) await changeProgress(id, (p, g) => Array.from({ length: 89 }).reduce<typeof p>((q) => finishRow(q, g), p))
    await updateCalculation(calculation, shorter)
    const progress = await db.progress.get(first)
    // Not what is there now, so nothing happens.
    await settlePart(first, { rows: 90 }, true)
    expect(await db.counters.get(first)).toMatchObject({ rows: 116, source: { rows: 116 } })
    await settlePart(first, { rows: 84 }, true)
    await settlePart(second, { rows: 84 }, false)
    expect(await db.counters.get(first)).toMatchObject({ rows: 84, source: { rows: 84 } })
    expect(await db.counters.get(second)).toMatchObject({ rows: 116, source: { rows: 84 } })
    expect(await db.progress.get(first)).toEqual(progress)
    // Longer again: the first one goes on in the same row once that is taken over.
    await updateCalculation(calculation, SWEATER_INPUTS)
    await settlePart(first, { rows: 116 }, true)
    await changeProgress(first, finishRow)
    expect(await db.progress.get(first)).toMatchObject({ currentRow: 91 })
    await settlePart('missing', { rows: 116 }, true)
  })

  it('leaves counters alone while the part is not complete', async () => {
    const { calculation, first, second } = await sleeves()
    const before = await db.counters.toArray()
    await updateCalculation(calculation, { ...SWEATER_INPUTS, pieces: [{ ...sleeve!, height: '' }] })
    expect(await db.counters.toArray()).toEqual(before)
    expect(await progressIds()).toEqual([first, second].sort())
  })

  it('lets go of counters whose part is gone, with their progress', async () => {
    const { calculation, first, second } = await sleeves()
    await changeProgress(second, finishRow)
    await updateCalculation(calculation, { ...SWEATER_INPUTS, pieces: [{ ...sleeve!, quantity: '1' }] })
    expect((await db.counters.get(first))!.source).toBeDefined()
    const { source: _, ...rest } = (await db.counters.get(second))!
    expect(await db.counters.get(second)).toEqual(rest)
    expect(await db.progress.get(second)).toMatchObject({ completedRows: [1], currentRow: 2 })
    await updateCalculation(calculation, { ...SWEATER_INPUTS, pieces: [] })
    expect((await db.counters.get(first))!.source).toBeUndefined()
    expect(await progressIds()).toEqual([first, second].sort())
  })
})
