import { copyBundle } from '../domain/transfer/copy'
import { parseProject, serializeProject, type ProjectBundle } from '../domain/transfer/format'
import type { Chart, ChartCells, Progress, Project, RowMark } from '../domain/types'
import { db, isOutdated, OutdatedError } from './db'
import { addBundle, readBundle, replaceBundle } from './repository'

export async function exportProject(projectId: string): Promise<{ file: Blob; exportedAt: number }> {
  const bundle = await readBundle(projectId)
  // Known for sure now that the database was read.
  if (isOutdated()) throw new OutdatedError()
  // Tied to the exported content, so a change made while the file is built still counts as unexported.
  const exportedAt = Math.max(Date.now(), bundle.project.updatedAt)
  return { file: await serializeProject(bundle, exportedAt), exportedAt }
}

export interface ImportConflict {
  local: Project
  /** Of charts and counters, like the marks. */
  localRows: number
  importedRows: number
  localCalculations: number
  localMarks: number
  importedMarks: number
  /** Colors that have a thread, and typed threads of charts with an image. */
  localThreads: number
  importedThreads: number
  localCounters: number
  bundle: ProjectBundle
  exportedAt: number
}

export type ImportResult =
  | { status: 'added' | 'same'; project: Project }
  | { status: 'conflict'; conflict: ImportConflict }

const countRows = (progress: Progress[]) => progress.reduce((sum, p) => sum + p.completedRows.length, 0)

const countMarks = (all: { marks?: RowMark[] }[]) => all.reduce((sum, c) => sum + (c.marks?.length ?? 0), 0)

const countThreads = (charts: Chart[], cells: ChartCells[]) =>
  charts.reduce((sum, c) => sum + (c.source === 'image' ? (c.threads?.length ?? 0) : 0), 0) +
  cells.reduce((sum, c) => sum + c.palette.filter((e) => e.thread).length, 0)

/** Adds a new project. If it is already here in another version, changes nothing and reports the conflict. */
export async function importProject(file: Blob): Promise<ImportResult> {
  const { bundle, exportedAt } = await parseProject(await file.text())
  const local = await db.projects.get(bundle.project.id)
  if (!local) {
    await addBundle(bundle, exportedAt)
    return { status: 'added', project: bundle.project }
  }
  if (local.updatedAt === bundle.project.updatedAt) return { status: 'same', project: local }

  const localCharts = await db.charts.where('projectId').equals(local.id).toArray()
  const localCounters = await db.counters.where('projectId').equals(local.id).toArray()
  const localProgress = await db.progress.where('chartId').anyOf([...localCharts, ...localCounters].map((c) => c.id)).toArray()
  const localCalculations = await db.calculations.where('projectId').equals(local.id).count()
  const localCells = await db.cells.where('projectId').equals(local.id).toArray()
  return {
    status: 'conflict',
    conflict: {
      local,
      localRows: countRows(localProgress),
      importedRows: countRows(bundle.progress),
      localCalculations,
      localMarks: countMarks([...localCharts, ...localCounters]),
      importedMarks: countMarks([...bundle.charts, ...bundle.counters]),
      localThreads: countThreads(localCharts, localCells),
      importedThreads: countThreads(bundle.charts, bundle.cells),
      localCounters: localCounters.length,
      bundle,
      exportedAt,
    },
  }
}

/** Returns the ids of the charts and counters that were replaced. */
export function takeImported({ bundle, exportedAt, local }: ImportConflict): Promise<string[]> {
  return replaceBundle(bundle, exportedAt, local.updatedAt)
}

export async function keepBoth({ bundle, exportedAt }: ImportConflict, name: string): Promise<Project> {
  const copy = copyBundle(bundle, name)
  await addBundle(copy, exportedAt)
  return copy.project
}
