import type { GridLayout, RowProgress } from '../types'
import { stitchAt, workIndex } from '../grid/layout'
import type { CellRef } from '../grid/mapping'

export function initialProgress(chartId: string): RowProgress {
  return { chartId, kind: 'rows', completedRows: [], currentRow: 1, stitchesDone: 0 }
}

function withRow(rows: number[], row: number): number[] {
  return rows.includes(row) ? rows : [...rows, row].sort((a, b) => a - b)
}

/** The next incomplete row above `row`, otherwise the lowest one that was skipped. */
function nextIncomplete(rows: number, completed: number[], row: number): number | null {
  const done = new Set(completed)
  for (let r = row + 1; r <= rows; r++) if (!done.has(r)) return r
  for (let r = 1; r < row; r++) if (!done.has(r)) return r
  return null
}

export function isFinished(p: RowProgress, g: GridLayout): boolean {
  return p.completedRows.length >= g.rows
}

/** Number of the next stitch to work. On a finished chart, the last one worked. */
export function nextStitch(p: RowProgress, g: GridLayout): number {
  return stitchAt(g, p.currentRow, Math.min(p.stitchesDone + 1, g.stitches))
}

/** Completes the current row and moves on. On a finished chart this does nothing. */
export function finishRow(p: RowProgress, g: GridLayout): RowProgress {
  if (isFinished(p, g)) return p
  const completedRows = withRow(p.completedRows, p.currentRow)
  const next = nextIncomplete(g.rows, completedRows, p.currentRow)
  return next === null
    ? { ...p, completedRows, stitchesDone: g.stitches }
    : { ...p, completedRows, currentRow: next, stitchesDone: 0 }
}

/** Sets the position; a row that was complete is reopened, unless all of it is worked. */
function moveTo(p: RowProgress, g: GridLayout, row: number, done: number): RowProgress {
  const moved = {
    ...p,
    completedRows: p.completedRows.filter((r) => r !== row),
    currentRow: row,
    stitchesDone: done,
  }
  return done >= g.stitches ? finishRow(moved, g) : moved
}

export function addStitch(p: RowProgress, g: GridLayout): RowProgress {
  return isFinished(p, g) ? p : moveTo(p, g, p.currentRow, p.stitchesDone + 1)
}

/** At the start of a row, steps back into the previous row if that row is complete. */
export function removeStitch(p: RowProgress, g: GridLayout): RowProgress {
  if (p.stitchesDone > 0) return moveTo(p, g, p.currentRow, p.stitchesDone - 1)
  const previous = p.currentRow - 1
  return p.completedRows.includes(previous) ? moveTo(p, g, previous, g.stitches - 1) : p
}

/** Marks the tapped row as worked up to and including the tapped stitch. */
export function jumpTo(p: RowProgress, g: GridLayout, cell: CellRef): RowProgress {
  return moveTo(p, g, cell.row, workIndex(g, cell.row, cell.stitch))
}

/** Keeps progress valid after the number of rows or stitches was changed. */
export function fitProgress(p: RowProgress, g: GridLayout): RowProgress {
  const completedRows = p.completedRows.filter((r) => r <= g.rows)
  if (completedRows.length === g.rows) {
    return { ...p, completedRows, currentRow: Math.min(p.currentRow, g.rows), stitchesDone: g.stitches }
  }
  let currentRow = Math.min(p.currentRow, g.rows)
  let stitchesDone = currentRow === p.currentRow ? Math.min(p.stitchesDone, g.stitches - 1) : 0
  if (completedRows.includes(currentRow)) {
    currentRow = nextIncomplete(g.rows, completedRows, currentRow) ?? currentRow
    stitchesDone = 0
  }
  return { ...p, completedRows, currentRow, stitchesDone }
}
