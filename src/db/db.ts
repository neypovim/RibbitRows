import Dexie, { type EntityTable } from 'dexie'
import type { Chart, ChartImage, LocalState, Progress, Project, Thumbnail } from '../domain/types'

export const db = new Dexie('ribbit-rows') as Dexie & {
  projects: EntityTable<Project, 'id'>
  charts: EntityTable<Chart, 'id'>
  images: EntityTable<ChartImage, 'id'>
  progress: EntityTable<Progress, 'chartId'>
  localState: EntityTable<LocalState, 'projectId'>
  thumbnails: EntityTable<Thumbnail, 'chartId'>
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
