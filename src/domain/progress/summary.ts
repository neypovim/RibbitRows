import type { Chart, Progress } from '../types'
import { isFinished } from './progress'

/** Completed part of a chart, from 0 to 1, counting the stitches of the current row. */
export function chartFraction(p: Progress, chart: Chart): number {
  if (isFinished(p, chart)) return 1
  return (p.completedRows.length + p.stitchesDone / chart.stitches) / chart.rows
}

export interface ChartState {
  chart: Chart
  progress: Progress
}

export interface ProjectSummary {
  fraction: number
  /** Rounded down, so 100 always means finished. */
  percent: number
  finished: boolean
  /** The chart to continue with: the first one in progress, otherwise the first one not started. */
  current: ChartState | null
}

/** Larger charts weigh more: every stitch counts the same. */
export function summarize(states: ChartState[]): ProjectSummary {
  const open = states.filter(({ chart, progress }) => !isFinished(progress, chart))
  const total = states.reduce((sum, { chart }) => sum + chart.rows * chart.stitches, 0)
  const done = states.reduce((sum, { chart, progress }) => sum + chartFraction(progress, chart) * chart.rows * chart.stitches, 0)
  const finished = states.length > 0 && open.length === 0
  const fraction = finished ? 1 : total > 0 ? done / total : 0
  return {
    fraction,
    percent: finished ? 100 : Math.min(99, Math.floor(fraction * 100 + 1e-9)),
    finished,
    current: open.find(({ chart, progress }) => chartFraction(progress, chart) > 0) ?? open[0] ?? null,
  }
}
