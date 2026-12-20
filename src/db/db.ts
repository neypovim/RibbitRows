import Dexie, { type EntityTable, type Table } from 'dexie'
import type { Chart, ChartCells, ChartImage, Counter, LocalState, Progress, Project, SavedCalculation, Thread, Thumbnail } from '../domain/types'

export const db = new Dexie('ribbit-rows') as Dexie & {
  projects: EntityTable<Project, 'id'>
  /** Spelled out, because EntityTable only keeps the fields that all kinds of charts share. */
  charts: Table<Chart, string, Chart>
  images: EntityTable<ChartImage, 'id'>
  progress: EntityTable<Progress, 'chartId'>
  localState: EntityTable<LocalState, 'projectId'>
  thumbnails: EntityTable<Thumbnail, 'chartId'>
  cells: EntityTable<ChartCells, 'chartId'>
  /** Spelled out for the same reason. */
  calculations: Table<SavedCalculation, string, SavedCalculation>
  counters: EntityTable<Counter, 'id'>
}

// Never edit a released version: add a new one instead.
db.version(1).stores({
  projects: 'id, updatedAt',
  charts: 'id, projectId',
  images: 'id, projectId',
  progress: 'chartId',
  localState: 'projectId',
})

// Thumbnails of older charts are made when they are first needed, so there is nothing to upgrade.
db.version(2).stores({ thumbnails: 'chartId' })

// Charts can be made of cells. Until now every chart had an image.
db.version(3)
  .stores({ cells: 'chartId, projectId' })
  .upgrade(async (tx) => {
    await tx.table('charts').toCollection().modify({ source: 'image' })
    // They remember what they were made from in a new way. New ones are made when they are needed.
    await tx.table('thumbnails').clear()
  })

// Yarn calculations of a project. There were none before, so there is nothing to upgrade.
db.version(4).stores({ calculations: 'id, projectId' })

// Counters without a chart. Their progress is in the same table as that of the charts, and nothing that was there changes.
db.version(5).stores({ counters: 'id, projectId' })

// Threads used to have a brand, too. It is left out whenever they are read, so it is not written again either.
const onlyCode = <T extends { thread?: Thread }>(item: T): T => (item.thread ? { ...item, thread: { code: item.thread.code } } : item)
db.cells.hook('reading', (cells) => cells && { ...cells, palette: cells.palette.map(onlyCode) })
db.charts.hook('reading', (chart) => (chart?.source === 'image' && chart.threads ? { ...chart, threads: chart.threads.map(onlyCode) } : chart))
db.calculations.hook('reading', (calculation) => (calculation?.kind ? { ...calculation, lines: calculation.lines.map(onlyCode) } : calculation))

/** Thrown instead of changing or exporting anything, see below. */
export class OutdatedError extends Error {
  override name = 'OutdatedError'
}

// A newer version of the app may have upgraded the database, and an older one can still be opened: from a tab that
// was left open, or from the offline cache. It does not know all of what is stored, so its backups would be
// incomplete without a word, and deleting would leave things behind. So it only asks to be updated.
const newest = db.verno
let outdated = false
const listeners = new Set<() => void>()

/** Dexie multiplies the versions by 10. */
function checkVersion(version: number | null) {
  if (outdated || version === null || Math.floor(version / 10) <= newest) return
  outdated = true
  for (const listener of listeners) listener()
}
db.on('versionchange', (event) => checkVersion(event.newVersion))
// Every time it is opened, before anything else can use it.
db.on('ready', () => checkVersion(db.backendDB().version), true)
db.use({
  stack: 'dbcore',
  name: 'outdated',
  create: (core) => ({
    ...core,
    table: (name) => {
      const table = core.table(name)
      return { ...table, mutate: (request) => (outdated ? Promise.reject(new OutdatedError()) : table.mutate(request)) }
    },
  }),
})

export const isOutdated = () => outdated
export function onOutdated(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
