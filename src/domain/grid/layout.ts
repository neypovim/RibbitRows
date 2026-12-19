import type { GridLayout } from '../types'

export type Direction = 'rtl' | 'ltr'

export function rowDirection(g: GridLayout, row: number): Direction {
  if (!g.alternating || row % 2 === 1) return g.firstRowDirection
  return g.firstRowDirection === 'rtl' ? 'ltr' : 'rtl'
}

/** Is stitch number 1 the first stitch worked in this row? */
function startsAtStitchOne(g: GridLayout, row: number): boolean {
  return (rowDirection(g, row) === 'rtl') === (g.stitchNumberingSide === 'right')
}

/** Stitch number of the nth stitch worked in a row (n starts at 1). */
export function stitchAt(g: GridLayout, row: number, n: number): number {
  return startsAtStitchOne(g, row) ? n : g.stitches + 1 - n
}

/** Inverse of stitchAt: when in the row this stitch number is worked. */
export function workIndex(g: GridLayout, row: number, stitch: number): number {
  return startsAtStitchOne(g, row) ? stitch : g.stitches + 1 - stitch
}

/** Row number to 0-based line from the top of the chart. */
export function rowToLine(g: GridLayout, row: number): number {
  return g.firstRowEdge === 'bottom' ? g.rows - row : row - 1
}

export function lineToRow(g: GridLayout, line: number): number {
  return g.firstRowEdge === 'bottom' ? g.rows - line : line + 1
}

/** Stitch number to 0-based column from the left of the chart. */
export function stitchToColumn(g: GridLayout, stitch: number): number {
  return g.stitchNumberingSide === 'right' ? g.stitches - stitch : stitch - 1
}

export function columnToStitch(g: GridLayout, column: number): number {
  return g.stitchNumberingSide === 'right' ? g.stitches - column : column + 1
}
