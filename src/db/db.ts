import Dexie, { type EntityTable, type Table } from 'dexie'
import type { Chart, ChartCells, ChartImage, LocalState, Progress, Project, SavedCalculation, Thumbnail } from '../domain/types'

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
