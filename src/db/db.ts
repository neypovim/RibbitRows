import Dexie, { type EntityTable } from 'dexie'
import type { Chart, ChartImage, LocalState, Progress, Project } from '../domain/types'

export const db = new Dexie('ribbit-rows') as Dexie & {
  projects: EntityTable<Project, 'id'>
  charts: EntityTable<Chart, 'id'>
  images: EntityTable<ChartImage, 'id'>
  progress: EntityTable<Progress, 'chartId'>
  localState: EntityTable<LocalState, 'projectId'>
}

// Never edit a released version: add version(2) with an upgrade instead.
db.version(1).stores({
  projects: 'id, updatedAt',
  charts: 'id, projectId',
  images: 'id, projectId',
  progress: 'chartId',
  localState: 'projectId',
})
