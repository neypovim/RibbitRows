import type { ChartCells, PaletteEntry, Thread } from '../types'
import { sameThread } from './threads'

export const UNDO_STEPS = 100
/** More colors than this are hard to work with. Imported charts may have more. */
export const MAX_EDITOR_COLOURS = 32

/** Only what changed, so that a hundred steps stay small. */
interface Step {
  indexes: Uint32Array
  before: Uint8Array
  after: Uint8Array
  palette?: { before: PaletteEntry[]; after: PaletteEntry[] }
}

export interface Cell {
  column: number
  line: number
}

/** All cells on a straight line between two cells, so that a quick stroke has no gaps. */
export function cellsBetween(from: Cell, to: Cell): Cell[] {
  const steps = Math.max(Math.abs(to.column - from.column), Math.abs(to.line - from.line))
  return Array.from({ length: steps + 1 }, (_, i) => {
    const t = steps === 0 ? 0 : i / steps
    return { column: Math.round(from.column + (to.column - from.column) * t), line: Math.round(from.line + (to.line - from.line) * t) }
  })
}

/** How many cells have each color. The first number is for empty cells. */
export function countCells(data: Uint8Array, colours: number): number[] {
  const counts = new Array<number>(colours + 1).fill(0)
  for (const n of data) counts[n]!++
  return counts
}

function withoutThread({ thread: _, ...entry }: PaletteEntry): PaletteEntry {
  return entry
}

/**
 * The cells and colors of a chart while they are edited. In all methods, 0 is empty and n is the nth color.
 * Methods return the indexes of the cells that changed. Progress is not known here, so it cannot change.
 */
export class CellsEditor {
  readonly data: Uint8Array<ArrayBuffer>
  palette: PaletteEntry[]
  private past: Step[] = []
  private future: Step[] = []
  /** The stroke in progress: every changed cell with its value before. */
  private stroke: { value: number; last: Cell; before: Map<number, number> } | null = null

  constructor(
    cells: Pick<ChartCells, 'palette' | 'data'>,
    private stitches: number,
    private rows: number,
  ) {
    this.data = cells.data.slice()
    this.palette = cells.palette
  }

  get canUndo(): boolean {
    return this.past.length > 0
  }
  get canRedo(): boolean {
    return this.future.length > 0
  }

  valueAt({ column, line }: Cell): number | null {
    return this.inside({ column, line }) ? this.data[line * this.stitches + column]! : null
  }

  startStroke(cell: Cell, value: number): number[] {
    this.endStroke()
    this.stroke = { value, last: cell, before: new Map() }
    return this.continueStroke(cell)
  }

  /** Cells outside the grid are allowed, and skipped. */
  continueStroke(cell: Cell): number[] {
    const { stroke } = this
    if (!stroke) return []
    const changed: number[] = []
    for (const c of cellsBetween(stroke.last, cell)) {
      const i = c.line * this.stitches + c.column
      if (!this.inside(c) || this.data[i] === stroke.value) continue
      stroke.before.set(i, this.data[i]!)
      this.data[i] = stroke.value
      changed.push(i)
    }
    stroke.last = cell
    return changed
  }

  /** Returns whether the stroke changed anything. */
  endStroke(): boolean {
    const { stroke } = this
    this.stroke = null
    if (!stroke || stroke.before.size === 0) return false
    const indexes = Uint32Array.from(stroke.before.keys())
    this.remember({ indexes, before: Uint8Array.from(stroke.before.values()), after: new Uint8Array(indexes.length).fill(stroke.value) })
    return true
  }

  /** Puts everything back as it was before the stroke, and leaves no undo step. */
  cancelStroke(): number[] {
    const { stroke } = this
    this.stroke = null
    if (!stroke) return []
    for (const [i, value] of stroke.before) this.data[i] = value
    return [...stroke.before.keys()]
  }

  /** Fills the area of one color around a cell. Areas that only touch at a corner are separate. */
  fill(cell: Cell, value: number): number[] {
    this.endStroke()
    const old = this.valueAt(cell)
    if (old === null || old === value) return []
    const start = cell.line * this.stitches + cell.column
    const changed = [start]
    this.data[start] = value
    for (let n = 0; n < changed.length; n++) {
      const i = changed[n]!
      const column = i % this.stitches
      for (const next of [i - this.stitches, i + this.stitches, column > 0 ? i - 1 : -1, column < this.stitches - 1 ? i + 1 : -1]) {
        if (next < 0 || next >= this.data.length || this.data[next] !== old) continue
        this.data[next] = value
        changed.push(next)
      }
    }
    const indexes = Uint32Array.from(changed)
    this.remember({ indexes, before: new Uint8Array(indexes.length).fill(old), after: new Uint8Array(indexes.length).fill(value) })
    return changed
  }

  /** The thread belongs to the old color, so it goes away with it. */
  recolour(n: number, color: string): boolean {
    const entry = this.palette[n - 1]
    if (!entry || entry.color === color) return false
    this.changePalette(this.palette.map((e) => (e === entry ? { ...withoutThread(e), color } : e)))
    return true
  }

  /** Chooses the thread of a color, or none. Returns whether that changed anything. */
  setThread(n: number, thread: Thread | null): boolean {
    const entry = this.palette[n - 1]
    if (!entry || sameThread(entry.thread, thread ?? undefined)) return false
    this.changePalette(this.palette.map((e) => (e === entry ? { ...withoutThread(e), ...(thread && { thread }) } : e)))
    return true
  }

  /** The number of a color, if the palette has it. */
  find(color: string): number | null {
    return this.palette.findIndex((e) => e.color === color) + 1 || null
  }

  /** Gives all cells of one color another one, which may be in the palette already. Returns its number, or null if nothing changed. */
  replace(from: number, color: string): number | null {
    const existing = this.find(color)
    if (existing !== null) return this.merge(from, existing)
    return this.recolour(from, color) ? from : null
  }

  /** Adds a color that no cell has yet. Returns its number, or null if the palette is full. */
  addColour(entry: PaletteEntry): number | null {
    if (this.palette.length >= MAX_EDITOR_COLOURS) return null
    this.changePalette([...this.palette, entry])
    return this.palette.length
  }

  /** Gives all cells of one color another one, and removes the first from the palette. Returns the new number of the other. */
  merge(from: number, into: number): number | null {
    if (from === into || !this.palette[from - 1] || into < 0 || into > this.palette.length) return null
    const renumber = (n: number) => (n > from ? n - 1 : n)
    this.changePalette(this.palette.filter((_, i) => i !== from - 1), (n) => renumber(n === from ? into : n))
    return renumber(into)
  }

  undo(): number[] {
    this.endStroke()
    const step = this.past.pop()
    if (!step) return []
    this.future.push(step)
    return this.apply(step.indexes, step.before, step.palette?.before)
  }

  redo(): number[] {
    const step = this.future.pop()
    if (!step) return []
    this.past.push(step)
    return this.apply(step.indexes, step.after, step.palette?.after)
  }

  private inside({ column, line }: Cell): boolean {
    return column >= 0 && column < this.stitches && line >= 0 && line < this.rows
  }

  private apply(indexes: Uint32Array, values: Uint8Array, palette?: PaletteEntry[]): number[] {
    indexes.forEach((i, n) => (this.data[i] = values[n]!))
    if (palette) this.palette = palette
    return [...indexes]
  }

  private changePalette(after: PaletteEntry[], renumber = (n: number) => n): void {
    this.endStroke()
    const changed: number[] = []
    this.data.forEach((n, i) => {
      if (renumber(n) !== n) changed.push(i)
    })
    const indexes = Uint32Array.from(changed)
    const before = Uint8Array.from(changed, (i) => this.data[i]!)
    const step: Step = { indexes, before, after: before.map(renumber), palette: { before: this.palette, after } }
    this.apply(indexes, step.after, after)
    this.remember(step)
  }

  private remember(step: Step): void {
    this.past.push(step)
    if (this.past.length > UNDO_STEPS) this.past.shift()
    this.future = []
  }
}
