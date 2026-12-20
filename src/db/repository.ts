import { CROSS_STITCH_VERSION } from '../domain/calc/crossStitch'
import type { CalculatorForm } from '../domain/calc/form'
import { findPart, type Part } from '../domain/calc/parts'
import { FORMULA_VERSION } from '../domain/calc/yarn'
import { counterGrid, fitCounter, followPart, hasStarted, keepNumbers, partName, startAtRow, takeOverPart } from '../domain/progress/counter'
import { fitProgress, initialProgress } from '../domain/progress/progress'
import { TransferError, type ProjectBundle } from '../domain/transfer/format'
import { MAX_CALCULATION_NAME, MAX_COUNTER_NAME, MAX_GRID, MAX_MARKS, MAX_THREAD_LINES, type CellsChart, type Chart, type ChartCells, type ChartImage, type Counter, type CounterSource, type Craft, type CrossStitchCalculation, type GridLayout, type ImageChart, type Progress, type Project, type RowMark, type SavedCalculation, type ThreadLine } from '../domain/types'
import { removeDrafts } from '../platform/calculatorForms'
import { db } from './db'

const DAY = 24 * 60 * 60 * 1000

/** Strictly increasing, so a change always counts as newer than the last one. */
async function touch(projectId: string): Promise<void> {
  await db.projects
    .where('id')
    .equals(projectId)
    .modify((p) => {
      p.updatedAt = Math.max(Date.now(), p.updatedAt + 1)
    })
}

export async function createProject(name: string, craft: Craft): Promise<Project> {
  const now = Date.now()
  const project: Project = { id: crypto.randomUUID(), name, craft, createdAt: now, updatedAt: now }
  await db.transaction('rw', db.projects, db.localState, async () => {
    await db.projects.add(project)
    await db.localState.add({ projectId: project.id, lastExportedAt: null, reminderSnoozedUntil: 0 })
  })
  return project
}

export async function renameProject(id: string, name: string): Promise<void> {
  await db.transaction('rw', db.projects, async () => {
    await db.projects.update(id, { name })
    await touch(id)
  })
}

export async function deleteProject(id: string): Promise<void> {
  const { calculationIds } = await db.transaction('rw', db.tables, () => removeAll(id))
  removeDrafts(calculationIds)
}

interface Removed {
  /** Of the charts and the counters: everything that had progress. */
  countedIds: string[]
  calculationIds: string[]
}

/** Must run inside a transaction. The drafts of the calculations have to be removed after it has succeeded. */
async function removeAll(projectId: string): Promise<Removed> {
  const chartIds = await db.charts.where('projectId').equals(projectId).primaryKeys()
  const countedIds = [...chartIds, ...(await db.counters.where('projectId').equals(projectId).primaryKeys())]
  await db.progress.bulkDelete(countedIds)
  await db.counters.where('projectId').equals(projectId).delete()
  await db.thumbnails.bulkDelete(chartIds)
  await db.charts.where('projectId').equals(projectId).delete()
  await db.images.where('projectId').equals(projectId).delete()
  await db.cells.where('projectId').equals(projectId).delete()
  const calculationIds = await db.calculations.where('projectId').equals(projectId).primaryKeys()
  await db.calculations.bulkDelete(calculationIds)
  await db.localState.delete(projectId)
  await db.projects.delete(projectId)
  return { countedIds, calculationIds }
}

export type NewChart = Omit<ImageChart, 'id' | 'projectId' | 'order' | 'source' | 'imageId' | 'marks' | 'threads'>
export type NewImage = Omit<ChartImage, 'id' | 'projectId'>
export type NewCellsChart = Omit<CellsChart, 'id' | 'projectId' | 'order' | 'source' | 'cellsRevision' | 'marks'>
export type NewCells = Pick<ChartCells, 'palette' | 'data'>

async function nextOrder(projectId: string): Promise<number> {
  const existing = await db.charts.where('projectId').equals(projectId).toArray()
  return Math.max(-1, ...existing.map((c) => c.order)) + 1
}

export async function addChart(projectId: string, chart: NewChart, image: NewImage): Promise<string> {
  const id = crypto.randomUUID()
  const imageId = crypto.randomUUID()
  await db.transaction('rw', db.projects, db.charts, db.images, db.progress, async () => {
    const order = await nextOrder(projectId)
    await db.images.add({ ...image, id: imageId, projectId })
    await db.charts.add({ ...chart, source: 'image', id, projectId, imageId, order })
    await db.progress.add(initialProgress(id))
    await touch(projectId)
  })
  return id
}

export async function addCellsChart(projectId: string, chart: NewCellsChart, cells: NewCells): Promise<string> {
  if (cells.data.length !== chart.rows * chart.stitches) throw new Error('The cells do not fit the grid')
  const id = crypto.randomUUID()
  await db.transaction('rw', db.projects, db.charts, db.cells, db.progress, async () => {
    const order = await nextOrder(projectId)
    await db.charts.add({ ...chart, source: 'cells', cellsRevision: crypto.randomUUID(), id, projectId, order })
    await db.cells.add({ ...cells, chartId: id, projectId })
    await db.progress.add(initialProgress(id))
    await touch(projectId)
  })
  return id
}

/** A new project with its first chart: both are created, or neither. Returns the id of the chart. */
export async function createProjectWithCells(name: string, craft: Craft, chart: NewCellsChart, cells: NewCells): Promise<string> {
  return db.transaction('rw', db.tables, async () => {
    const project = await createProject(name, craft)
    return addCellsChart(project.id, chart, cells)
  })
}

/** Progress is kept as far as it fits the grid. A new image replaces the old one. */
export async function updateChart(id: string, changes: NewChart, newImage?: NewImage): Promise<void> {
  await db.transaction('rw', db.projects, db.charts, db.images, db.progress, async () => {
    const chart = await db.charts.get(id)
    const progress = await db.progress.get(id)
    if (chart?.source !== 'image' || !progress) throw new Error('Chart not found')
    const updated = { ...chart, ...changes }
    if (newImage) {
      updated.imageId = crypto.randomUUID()
      await db.images.delete(chart.imageId)
      await db.images.add({ ...newImage, id: updated.imageId, projectId: chart.projectId })
    }
    await db.charts.put(updated)
    await db.progress.put(fitProgress(progress, updated))
    await touch(chart.projectId)
  })
}

export type CellsLayout = Pick<
  CellsChart,
  'name' | 'firstRowEdge' | 'stitchNumberingSide' | 'firstRowDirection' | 'alternating' | 'rowOffset' | 'stitchOffset'
>

/** Changes how a chart made of cells is named, numbered and worked. Its grid and progress stay as they are. */
export async function updateCellsLayout(id: string, layout: CellsLayout): Promise<void> {
  await db.transaction('rw', db.projects, db.charts, async () => {
    const chart = await db.charts.get(id)
    if (chart?.source !== 'cells') throw new Error('Chart not found')
    await db.charts.put({ ...chart, ...layout })
    await touch(chart.projectId)
  })
}

/** Saves edited cells. Progress is not part of the transaction, so it cannot change. */
export async function updateCells(id: string, cells: NewCells): Promise<void> {
  await db.transaction('rw', db.projects, db.charts, db.cells, async () => {
    const chart = await db.charts.get(id)
    if (chart?.source !== 'cells') throw new Error('Chart not found')
    if (cells.data.length !== chart.rows * chart.stitches) throw new Error('The cells do not fit the grid')
    await db.cells.put({ ...cells, chartId: id, projectId: chart.projectId })
    // Marks the thumbnail as out of date.
    await db.charts.put({ ...chart, cellsRevision: crypto.randomUUID() })
    await touch(chart.projectId)
  })
}

/** Changes the marks that a chart or a counter has now, whatever else has changed in it. */
export async function changeMarks(id: string, change: (marks: RowMark[]) => RowMark[]): Promise<void> {
  const changed = <T extends { marks?: RowMark[] }>({ marks: before = [], ...rest }: T) => {
    const marks = change(before)
    if (marks.length > MAX_MARKS) throw new Error('Too many marks')
    return marks.length > 0 ? { ...rest, marks } : rest
  }
  await db.transaction('rw', db.projects, db.charts, db.counters, async () => {
    const chart = await db.charts.get(id)
    const counter = chart ? undefined : await db.counters.get(id)
    if (chart) await db.charts.put(changed(chart) as Chart)
    else if (counter) await db.counters.put(changed(counter) as Counter)
    else throw new Error('Nothing with marks found')
    await touch((chart ?? counter)!.projectId)
  })
}

/** Changes the typed threads of a chart with an image. The threads of other charts belong to their colors. */
export async function changeThreadLines(chartId: string, change: (lines: ThreadLine[]) => ThreadLine[]): Promise<void> {
  await db.transaction('rw', db.projects, db.charts, async () => {
    const chart = await db.charts.get(chartId)
    if (chart?.source !== 'image') throw new Error('Chart not found')
    const { threads: before = [], ...rest } = chart
    const threads = change(before)
    if (threads.length > MAX_THREAD_LINES) throw new Error('Too many threads')
    await db.charts.put(threads.length > 0 ? { ...rest, threads } : rest)
    await touch(chart.projectId)
  })
}

export async function deleteChart(id: string): Promise<void> {
  await db.transaction('rw', [db.projects, db.charts, db.images, db.cells, db.progress, db.thumbnails], async () => {
    const chart = await db.charts.get(id)
    if (!chart) return
    await db.thumbnails.delete(id)
    if (chart.source === 'image') await db.images.delete(chart.imageId)
    await db.cells.delete(id)
    await db.progress.delete(id)
    await db.charts.delete(id)
    await touch(chart.projectId)
  })
}

export type NewCounter = Omit<Counter, 'id' | 'projectId' | 'order' | 'marks'>

/** With a tidy name, or an error if the counter cannot be used. */
function checked<T extends NewCounter>(counter: T): T {
  const name = counter.name.trim().slice(0, MAX_COUNTER_NAME)
  if (!name) throw new Error('A counter needs a name')
  for (const n of [counter.rows, counter.stitches])
    if (n !== undefined && !(Number.isInteger(n) && n >= 1 && n <= MAX_GRID)) throw new Error('Not a number of rows or stitches')
  return { ...counter, name }
}

/** Adds a counter at the end of the list of a project. Returns its id. There is at most one for every part that is knitted. */
export async function addCounter(projectId: string, counter: NewCounter, firstRow = 1): Promise<string> {
  if (!(Number.isInteger(firstRow) && firstRow >= 1 && firstRow <= counterGrid(counter).rows)) throw new Error('Not a row of the counter')
  const id = crypto.randomUUID()
  await db.transaction('rw', db.projects, db.counters, db.calculations, db.progress, async () => {
    if (!(await db.projects.get(projectId))) throw new Error('Project not found')
    const existing = await db.counters.where('projectId').equals(projectId).toArray()
    const { source } = counter
    if (source) {
      if ((await db.calculations.get(source.calculationId))?.projectId !== projectId) throw new Error('Calculation not found')
      const same = (other?: CounterSource) => other?.calculationId === source.calculationId && other.pieceId === source.pieceId && other.copy === source.copy
      if (existing.some((c) => same(c.source))) throw new Error('This part has a counter already')
    }
    const order = Math.max(-1, ...existing.map((c) => c.order)) + 1
    await db.counters.add({ ...checked(counter), id, projectId, order })
    await db.progress.add(startAtRow(id, firstRow))
    await touch(projectId)
  })
  return id
}

/**
 * Starts a counter for a part of a saved calculation, with the numbers that it has now. Returns its id, or that of
 * the counter that was started before, for example by a double tap. `unnamed` is for a part without a name.
 */
export async function startPart(calculationId: string, pieceId: string, copy: number, unnamed: string): Promise<string> {
  return db.transaction('rw', db.projects, db.counters, db.calculations, db.progress, async () => {
    const calculation = await db.calculations.get(calculationId)
    const part = calculation && !calculation.kind && findPart(calculation.inputs, { pieceId, copy })
    if (typeof part !== 'object') throw new Error('Part not found')
    const { projectId } = calculation!
    const existing = (await db.counters.where('projectId').equals(projectId).toArray())
      .find(({ source: s }) => s?.calculationId === calculationId && s.pieceId === pieceId && s.copy === copy)
    if (existing) return existing.id
    const numbers = { rows: part.rows, ...(part.stitches !== undefined && { stitches: part.stitches }) }
    return addCounter(projectId, { name: partName(part.name || unnamed, copy, part.copies), ...numbers, source: { calculationId, pieceId, copy, ...numbers } })
  })
}

/** Changes a counter that is stored now. Its progress is kept, also the rows beyond a new end. */
export async function changeCounter(id: string, change: (counter: Counter) => Counter): Promise<void> {
  await db.transaction('rw', db.projects, db.counters, db.progress, async () => {
    const counter = await db.counters.get(id)
    const progress = await db.progress.get(id)
    if (!counter || !progress) throw new Error('Counter not found')
    const changed = checked(change(counter))
    await db.counters.put(changed)
    await db.progress.put(fitCounter(progress, changed))
    await touch(counter.projectId)
  })
}

/**
 * The user has decided whether a counter takes over the new numbers of its part, or keeps its own. Does nothing if
 * the part has changed again since they were shown: then the user has to see the newest ones first.
 */
export async function settlePart(id: string, shown: Pick<Part, 'rows' | 'stitches'>, takeOver: boolean): Promise<void> {
  await db.transaction('rw', db.projects, db.counters, db.calculations, db.progress, async () => {
    const source = (await db.counters.get(id))?.source
    const calculation = source && (await db.calculations.get(source.calculationId))
    const part = source && calculation && !calculation.kind && findPart(calculation.inputs, source)
    if (typeof part !== 'object' || part.rows !== shown.rows || part.stitches !== shown.stitches) return
    await changeCounter(id, (counter) => (takeOver ? takeOverPart(counter, part) : keepNumbers(counter, part)))
  })
}

export async function deleteCounter(id: string): Promise<void> {
  await db.transaction('rw', db.projects, db.counters, db.progress, async () => {
    const counter = await db.counters.get(id)
    if (!counter) return
    await db.progress.delete(id)
    await db.counters.delete(id)
    await touch(counter.projectId)
  })
}

/** Counters of parts that are gone stay, with their numbers and progress, like ones made by hand. Must run inside a transaction. */
async function releaseCounters(calculation: Pick<SavedCalculation, 'id' | 'projectId'>, isGone: (source: CounterSource) => boolean): Promise<void> {
  const counters = await db.counters.where('projectId').equals(calculation.projectId).toArray()
  for (const { source, ...counter } of counters) if (source?.calculationId === calculation.id && isGone(source)) await db.counters.put(counter)
}

/**
 * Applies a change to the stored progress of a chart or a counter, so quick taps never work from stale state.
 * Returns the progress before and after the change, or null if nothing changed.
 */
export async function changeProgress(
  id: string,
  change: (progress: Progress, grid: GridLayout) => Progress,
): Promise<{ before: Progress; after: Progress } | null> {
  return db.transaction('rw', db.projects, db.charts, db.counters, db.progress, async () => {
    const chart = await db.charts.get(id)
    const counter = chart ? undefined : await db.counters.get(id)
    const before = await db.progress.get(id)
    const owner = chart ?? counter
    if (!owner || !before) return null
    // A step that is undone may be from before the numbers of the counter have changed.
    const after = counter ? fitCounter(change(before, counterGrid(counter)), counter) : change(before, chart!)
    if (after === before) return null
    await db.progress.put(after)
    await touch(owner.projectId)
    return { before, after }
  })
}

type NewCalculation<T = SavedCalculation> = T extends SavedCalculation ? Omit<T, 'id' | 'projectId' | 'name' | 'order' | 'updatedAt'> : never

/** Saves a new calculation at the end of the list of a project. Returns its id. */
async function insertCalculation(projectId: string, name: string, content: NewCalculation): Promise<string> {
  const id = crypto.randomUUID()
  await db.transaction('rw', db.projects, db.calculations, async () => {
    if (!(await db.projects.get(projectId))) throw new Error('Project not found')
    const existing = await db.calculations.where('projectId').equals(projectId).toArray()
    const order = Math.max(-1, ...existing.map((c) => c.order)) + 1
    await db.calculations.add({ ...content, id, projectId, name: calculationName(name), order, updatedAt: Date.now() })
    await touch(projectId)
  })
  return id
}

export const addCalculation = (projectId: string, name: string, inputs: CalculatorForm): Promise<string> =>
  insertCalculation(projectId, name, { inputs, formulaVersion: FORMULA_VERSION })

type CrossStitchContent = Pick<CrossStitchCalculation, 'inputs' | 'lines'>

/** The thread for a chart of the project. */
export const addCrossStitch = (projectId: string, name: string, chartId: string, { inputs, lines }: CrossStitchContent): Promise<string> =>
  insertCalculation(projectId, name, { kind: 'cross-stitch', chartId, inputs, lines, formulaVersion: CROSS_STITCH_VERSION })

function calculationName(name: string): string {
  const trimmed = name.trim().slice(0, MAX_CALCULATION_NAME)
  if (!trimmed) throw new Error('A calculation needs a name')
  return trimmed
}

/** A new project with its first calculation: both are created, or neither. Returns the id of the calculation. */
export async function createProjectWithCalculation(projectName: string, craft: Craft, name: string, inputs: CalculatorForm): Promise<string> {
  return db.transaction('rw', db.tables, async () => {
    const project = await createProject(projectName, craft)
    return addCalculation(project.id, name, inputs)
  })
}

async function changeCalculation(id: string, change: (calculation: SavedCalculation) => SavedCalculation): Promise<void> {
  await db.transaction('rw', db.projects, db.calculations, async () => {
    const calculation = await db.calculations.get(id)
    if (!calculation) throw new Error('Calculation not found')
    await db.calculations.put({ ...change(calculation), updatedAt: Date.now() })
    await touch(calculation.projectId)
  })
}

/**
 * Saves changed inputs. They were calculated with the formulas of this app, whatever they were saved with before.
 * Counters of its parts follow only if nothing has been counted yet. Others keep their numbers until the user decides.
 */
export async function updateCalculation(id: string, inputs: CalculatorForm): Promise<void> {
  await db.transaction('rw', db.projects, db.calculations, db.counters, db.progress, async () => {
    await changeCalculation(id, (c) => {
      if (c.kind) throw new Error('Another kind of calculation')
      return { ...c, inputs, formulaVersion: FORMULA_VERSION }
    })
    const calculation = (await db.calculations.get(id))!
    await releaseCounters(calculation, (source) => findPart(inputs, source) === 'gone')
    for (const counter of await db.counters.where('projectId').equals(calculation.projectId).toArray()) {
      if (counter.source?.calculationId !== id) continue
      const part = findPart(inputs, counter.source)
      const progress = await db.progress.get(counter.id)
      if (typeof part === 'object' && progress && !hasStarted(progress)) await db.counters.put(followPart(counter, part))
    }
  })
  removeDrafts([id])
}

export const updateCrossStitch = (id: string, { inputs, lines }: CrossStitchContent): Promise<void> =>
  changeCalculation(id, (c) => {
    if (c.kind !== 'cross-stitch') throw new Error('Another kind of calculation')
    return { ...c, inputs, lines, formulaVersion: CROSS_STITCH_VERSION }
  })

export const renameCalculation = (id: string, name: string): Promise<void> => changeCalculation(id, (c) => ({ ...c, name: calculationName(name) }))

/** Copies what is saved, without unsaved changes. Returns the id of the copy. */
export async function duplicateCalculation(id: string, name: string): Promise<string> {
  return db.transaction('rw', db.projects, db.calculations, async () => {
    const original = await db.calculations.get(id)
    if (!original) throw new Error('Calculation not found')
    return insertCalculation(original.projectId, name, original)
  })
}

export async function deleteCalculation(id: string): Promise<void> {
  await db.transaction('rw', db.projects, db.calculations, db.counters, async () => {
    const calculation = await db.calculations.get(id)
    if (!calculation) return
    await db.calculations.delete(id)
    await releaseCounters(calculation, () => true)
    await touch(calculation.projectId)
  })
  removeDrafts([id])
}

/** A consistent snapshot of everything that belongs to a project. */
export async function readBundle(projectId: string): Promise<ProjectBundle> {
  return db.transaction('r', [db.projects, db.charts, db.images, db.progress, db.cells, db.calculations, db.counters], async () => {
    const project = await db.projects.get(projectId)
    if (!project) throw new Error('Project not found')
    const charts = await db.charts.where('projectId').equals(projectId).toArray()
    const images = await db.images.where('projectId').equals(projectId).toArray()
    const counters = await db.counters.where('projectId').equals(projectId).toArray()
    const progress = await db.progress.where('chartId').anyOf([...charts, ...counters].map((c) => c.id)).toArray()
    const cells = await db.cells.where('projectId').equals(projectId).toArray()
    const calculations = await db.calculations.where('projectId').equals(projectId).toArray()
    return { project, charts, images, progress, cells, calculations, counters }
  })
}

/** Adds an imported project. Never touches a project that is already here. */
export async function addBundle(bundle: ProjectBundle, exportedAt: number): Promise<void> {
  await db.transaction('rw', db.tables, async () => {
    if (await db.projects.get(bundle.project.id)) throw new TransferError('exists')
    // Version 0.4.0 can open this database, too. It leaves the counters of a project behind that it deletes.
    await removeAll(bundle.project.id)
    await db.projects.add(bundle.project)
    await db.charts.bulkAdd(bundle.charts)
    await db.images.bulkAdd(bundle.images)
    await db.progress.bulkAdd(bundle.progress)
    await db.cells.bulkAdd(bundle.cells)
    await db.calculations.bulkAdd(bundle.calculations)
    await db.counters.bulkAdd(bundle.counters)
    await db.localState.add({ projectId: bundle.project.id, lastExportedAt: exportedAt, reminderSnoozedUntil: 0 })
  })
}

/**
 * Replaces a project with its imported version, or changes nothing if any step fails.
 * Refuses if the project has changed since the user compared the two versions.
 * Returns the ids of the replaced charts and counters.
 */
export async function replaceBundle(bundle: ProjectBundle, exportedAt: number, expectedUpdatedAt: number): Promise<string[]> {
  const { countedIds, calculationIds } = await db.transaction('rw', db.tables, async () => {
    const local = await db.projects.get(bundle.project.id)
    if (local?.updatedAt !== expectedUpdatedAt) throw new TransferError('changed')
    const removed = await removeAll(bundle.project.id)
    await addBundle(bundle, exportedAt)
    return removed
  })
  // Unsaved changes belong to the replaced version, even if the imported one has the same id.
  removeDrafts(calculationIds)
  return countedIds
}

export async function markExported(projectId: string, exportedAt: number): Promise<void> {
  await db.localState.update(projectId, { lastExportedAt: exportedAt })
}

export async function snoozeReminder(projectId: string): Promise<void> {
  await db.localState.update(projectId, { reminderSnoozedUntil: Date.now() + 3 * DAY })
}
