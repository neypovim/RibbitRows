import type { Chart, Counter, Progress } from '../types'
import { counterState, hasStarted } from './counter'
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

export interface CountedState {
  counter: Counter
  progress: Progress
}

export interface ProjectSummary {
  /** Of everything that has an end. Null if nothing has one, so that there is nothing to compare with. */
  fraction: number | null
  /** Rounded down, so 100 means that every known row is complete. */
  percent: number | null
  /** Never with a counter without an end: only the user knows when that is done. */
  finished: boolean
  /** What to continue with: the first one in progress, otherwise the first one not started. Charts come first. */
  current: ChartState | CountedState | null
}

/**
 * Larger charts weigh more: every stitch counts the same. Counters often don't know their stitches, so in a project
 * with counters every row counts the same, also those of charts.
 */
export function summarize(charts: ChartState[], counters: CountedState[] = []): ProjectSummary {
  const items = [
    ...charts.map((state) => {
      const { chart, progress } = state
      return { state, fraction: chartFraction(progress, chart), finished: isFinished(progress, chart), weight: chart.rows * (counters.length > 0 ? 1 : chart.stitches) }
    }),
    ...counters.map((state) => {
      const { rows = 0, fraction, finished } = counterState(state.counter, state.progress)
      return { state, fraction, finished, weight: rows }
    }),
  ]
  const known = items.flatMap((item) => (item.fraction === null ? [] : [{ ...item, fraction: item.fraction }]))
  const open = items.filter((item) => !item.finished)
  const total = known.reduce((sum, { weight }) => sum + weight, 0)
  const done = known.reduce((sum, { fraction, weight }) => sum + fraction * weight, 0)
  const complete = known.length > 0 && known.every((item) => item.finished)
  const fraction = complete ? 1 : total > 0 ? done / total : null
  return {
    fraction,
    percent: fraction === null ? null : complete ? 100 : Math.min(99, Math.floor(fraction * 100 + 1e-9)),
    finished: items.length > 0 && open.length === 0,
    current: (open.find(({ state }) => hasStarted(state.progress)) ?? open[0])?.state ?? null,
  }
}
