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
