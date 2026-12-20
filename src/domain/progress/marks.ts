import { MAX_GRID, type RowMark, type RowProgress } from '../types'

// Marks use the rows of the chart or counter. They may lie beyond its last row, after the grid was made smaller.

/** How many marks a banner lists by name. */
export const MAX_LISTED = 3

export function isAt(mark: RowMark, row: number): boolean {
  if ('row' in mark) return mark.row === row
  return row >= mark.from && row <= (mark.to ?? Infinity) && (row - mark.from) % mark.every === 0
}

export const marksAt = (marks: RowMark[], row: number): RowMark[] => marks.filter((m) => isAt(m, row))

/** The rows of a mark in a chart with this many rows. */
export function rowsOf(mark: RowMark, rows: number): number[] {
  if ('row' in mark) return mark.row <= rows ? [mark.row] : []
  const found: number[] = []
  for (let r = mark.from; r <= Math.min(rows, mark.to ?? rows); r += mark.every) found.push(r)
  return found
}

/**
 * The rows of a mark as a short text: all of them if there are few, otherwise the first ones and the last.
 * Without a number of rows, a mark that repeats and has no last row of its own goes on forever. Empty if no row is left.
 */
export function rowsText(mark: RowMark, rows: number | undefined, offset = 0): string {
  const all = rowsOf(mark, rows ?? MAX_GRID).map((r) => r + offset)
  if (rows === undefined && 'every' in mark && mark.to === undefined) return [...all.slice(0, 3), '…'].join(', ')
  return (all.length > 5 ? [...all.slice(0, 3), '…', all.at(-1)] : all).join(', ')
}

/** The closest row after `row` that has marks, with these marks. */
export function nextMarks(marks: RowMark[], row: number, rows: number): { row: number; marks: RowMark[] } | null {
  for (let r = row + 1; r <= rows; r++) {
    const found = marksAt(marks, r)
    if (found.length > 0) return { row: r, marks: found }
  }
  return null
}

/**
 * The rows with marks that a step forward went past without stopping there, in ascending order.
 * Not the row it started from, as its marks were shown, and no rows that were complete before.
 */
export function passedRows(marks: RowMark[], before: RowProgress, after: RowProgress): number[] {
  const done = new Set(before.completedRows)
  const passed = new Set<number>()
  for (let r = before.currentRow + 1; r < after.currentRow; r++) passed.add(r)
  // Tapping the last stitch of a row completes it at once, also if the next row to work is an earlier one.
  for (const r of after.completedRows) if (r !== before.currentRow) passed.add(r)
  return [...passed].filter((r) => !done.has(r) && marksAt(marks, r).length > 0).sort((a, b) => a - b)
}

export interface Listed {
  items: { row: number; mark: RowMark }[]
  /** How many more there are. */
  more: number
}

/** The marks of these rows, the last rows first. Only a few, however many there are. */
export function listMarks(marks: RowMark[], rows: number[]): Listed {
  const all = [...rows].sort((a, b) => b - a).flatMap((row) => marksAt(marks, row).map((mark) => ({ row, mark })))
  return { items: all.slice(0, MAX_LISTED), more: Math.max(0, all.length - MAX_LISTED) }
}

/** The ids of the marks that the user has dismissed, by row. */
export type Dismissed = ReadonlyMap<number, ReadonlySet<string>>

export function dismiss(dismissed: Dismissed, row: number, marks: RowMark[]): Dismissed {
  return new Map([...dismissed, [row, new Set(marksAt(marks, row).map((m) => m.id))]])
}

/** Going back to before a row makes its marks appear again when the row is reached again. */
export function dismissedAfterMove(dismissed: Dismissed, row: number): Dismissed {
  return new Map([...dismissed].filter(([r]) => r <= row))
}

/** The marks to show while this row is the current one. */
export function openMarks(marks: RowMark[], dismissed: Dismissed, row: number): RowMark[] {
  return marksAt(marks, row).filter((m) => !dismissed.get(row)?.has(m.id))
}
