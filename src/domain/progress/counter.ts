import type { Part } from '../calc/parts'
import { DEFAULT_LAYOUT, MAX_GRID, type Counter, type GridLayout, type RowProgress } from '../types'
import { fitProgress, initialProgress, isFinished } from './progress'

type Numbers = Pick<Counter, 'rows' | 'stitches'>

/**
 * A counter as a grid, so that it counts with the same functions as a chart. Without stitches, a row is one
 * step. That must never be shown: what there is to show comes from counterState.
 */
export const counterGrid = ({ rows, stitches }: Numbers): GridLayout => ({
  ...DEFAULT_LAYOUT,
  // Stitches have no places here, so every row counts them from 1.
  alternating: false,
  rows: rows ?? MAX_GRID,
  stitches: stitches ?? 1,
})

/** For something that was already begun: all rows before this one are complete. */
export const startAtRow = (id: string, row: number): RowProgress => ({
  ...initialProgress(id),
  completedRows: Array.from({ length: row - 1 }, (_, i) => i + 1),
  currentRow: row,
})

export const hasStarted = (p: RowProgress): boolean => p.completedRows.length > 0 || p.stitchesDone > 0

export interface CounterState {
  row: number
  /** Left out if there is no end. */
  rows?: number
  /** Left out if only rows are counted. `next` is the stitch to work, or the last one if all is done. */
  stitches?: { done: number; next: number; total: number }
  /** Of the current row. Left out if no direction is shown. */
  side?: 'right' | 'wrong'
  /** Never without an end. */
  finished: boolean
  /** From 0 to 1, or null without an end. */
  fraction: number | null
}

/** All that may be shown of a counter. */
export function counterState(counter: Numbers & Pick<Counter, 'firstRowSide'>, p: RowProgress): CounterState {
  const { rows, stitches, firstRowSide } = counter
  const grid = counterGrid(counter)
  const finished = rows !== undefined && isFinished(p, grid)
  return {
    row: p.currentRow,
    ...(rows !== undefined && { rows }),
    ...(stitches !== undefined && { stitches: { done: p.stitchesDone, next: Math.min(p.stitchesDone + 1, stitches), total: stitches } }),
    ...(firstRowSide && { side: (p.currentRow % 2 === 1) === (firstRowSide === 'right') ? 'right' : 'wrong' }),
    finished,
    fraction: rows === undefined ? null : finished ? 1 : (p.completedRows.length + p.stitchesDone / grid.stitches) / rows,
  }
}

/**
 * Makes progress fit the numbers of a counter after they have changed. Unlike in a chart, rows beyond the new
 * end are kept: the counter is finished then, and goes on where it was if it gets longer again.
 */
export function fitCounter(p: RowProgress, counter: Numbers): RowProgress {
  const grid = counterGrid(counter)
  const complete = p.completedRows.includes(p.currentRow)
  if (complete && !isFinished(p, grid)) return fitProgress(p, grid)
  const stitchesDone = complete ? grid.stitches : Math.min(p.stitchesDone, grid.stitches - 1)
  return stitchesDone === p.stitchesDone ? p : { ...p, stitchesDone }
}

/** The numbers of a counter, without leaving fields behind that are not known. */
export function withNumbers({ rows: _rows, stitches: _stitches, ...counter }: Counter, { rows, stitches }: Numbers): Counter {
  return { ...counter, ...(rows !== undefined && { rows }), ...(stitches !== undefined && { stitches }) }
}

/** Every one that is knitted has a counter of its own: “Sleeve 1” and “Sleeve 2”. */
export const partName = (name: string, copy: number, copies: number): string => (copies > 1 ? `${name} ${copy}` : name)

/** How many of the same part are listed before the others are only counted. */
export const MAX_LISTED_COPIES = 4

/** The copies of a part to list: those with a counter, and at least one more to start. A part may be knitted 99 times. */
export function listedCopies(copies: number, started: ReadonlySet<number>): number[] {
  const all = Array.from({ length: copies }, (_, i) => i + 1)
  const next = all.find((copy) => !started.has(copy)) ?? 0
  return all.filter((copy) => started.has(copy) || copy <= Math.max(MAX_LISTED_COPIES, next))
}

function seen(counter: Counter, part: Part): Counter {
  if (!counter.source) return counter
  const { calculationId, pieceId, copy } = counter.source
  return { ...counter, source: { calculationId, pieceId, copy, rows: part.rows, ...(part.stitches !== undefined && { stitches: part.stitches }) } }
}

/** Whether the part has other numbers than when the counter last took them over, or the user decided to keep its own. */
export const partHasChanged = ({ source }: Counter, part: Part): boolean =>
  source !== undefined && (source.rows !== part.rows || source.stitches !== part.stitches)

export interface PartNews {
  rows?: { now: number; before: number }
  stitches?: { now: number; before: number }
  /** The new end is before the current row. */
  endsBefore: boolean
  effects: Effects
}

/**
 * What to tell the user about a part that has changed since the counter took over its numbers. Null if taking them
 * over would change nothing, for example other stitches in a counter that only counts rows.
 */
export function partNews(counter: Counter, part: Part, p: RowProgress): PartNews | null {
  const { source } = counter
  if (!source) return null
  const rows = source.rows !== part.rows && counter.rows !== part.rows
  const stitches = counter.stitches !== undefined && source.stitches !== part.stitches && counter.stitches !== part.stitches
  if (!rows && !stitches) return null
  return {
    ...(rows && { rows: { now: part.rows, before: source.rows } }),
    ...(stitches && part.stitches !== undefined && { stitches: { now: part.stitches, before: source.stitches ?? counter.stitches! } }),
    endsBefore: part.rows < p.currentRow,
    effects: effectsOf(p, counter, takeOverPart(counter, part)),
  }
}

/** Before anything is counted: follows the part, except for what the user has changed in the counter. */
export function followPart(counter: Counter, part: Part): Counter {
  const { source } = counter
  if (!source) return counter
  return seen(withNumbers(counter, {
    rows: counter.rows === source.rows ? part.rows : counter.rows,
    stitches: counter.stitches === source.stitches ? part.stitches : counter.stitches,
  }), part)
}

/** The user takes over the new numbers. A counter that only counts rows does not start to count stitches by itself. */
export const takeOverPart = (counter: Counter, part: Part): Counter =>
  seen(withNumbers(counter, { rows: part.rows, stitches: counter.stitches === undefined ? undefined : part.stitches }), part)

/** The user keeps the numbers of the counter, and is not asked again until the part changes once more. */
export const keepNumbers = (counter: Counter, part: Part): Counter => seen(counter, part)

export interface Effects {
  /** The new end is at or before the rows that are complete, so the counter would be finished. No row is lost. */
  finishes: boolean
  /** How many stitches of the current row would no longer be counted. */
  fewerStitches: number
  /** Stitches would no longer be counted at all. */
  onlyRows: boolean
}

/** What the user has to know before new numbers are taken over. */
export function effectsOf(p: RowProgress, before: Numbers, after: Numbers): Effects {
  const onlyRows = before.stitches !== undefined && after.stitches === undefined
  const inRow = !p.completedRows.includes(p.currentRow) && before.stitches !== undefined
  return {
    finishes: !counterState(before, p).finished && counterState(after, p).finished,
    fewerStitches: inRow ? p.stitchesDone - (onlyRows ? 0 : fitCounter(p, after).stitchesDone) : 0,
    onlyRows,
  }
}
