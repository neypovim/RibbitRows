import type { CountLine, CrossStitchForm } from './calc/crossStitch'
import type { CalculatorForm } from './calc/form'

export type Craft = 'knitting' | 'embroidery'

export interface Project {
  id: string
  name: string
  craft: Craft
  createdAt: number
  updatedAt: number
}

/** Fractions (0-1) of the image size, so a crop survives downscaling. */
export interface Point {
  x: number
  y: number
}

/** Top-left, top-right, bottom-right, bottom-left. A rectangle, or any convex shape for photos. */
export type Quad = [Point, Point, Point, Point]

/** How rows and stitches are numbered and worked. Rows and stitches are 1-based. */
export interface GridLayout {
  rows: number
  stitches: number
  firstRowEdge: 'bottom' | 'top'
  /** The side where stitch number 1 is, in every row. */
  stitchNumberingSide: 'right' | 'left'
  /** The direction in which row 1 is worked. */
  firstRowDirection: 'rtl' | 'ltr'
  alternating: boolean
}

/** How a new chart is numbered and worked until the user changes it. */
export const DEFAULT_LAYOUT = {
  firstRowEdge: 'bottom',
  stitchNumberingSide: 'right',
  firstRowDirection: 'rtl',
  alternating: true,
  rowOffset: 0,
  stitchOffset: 0,
} as const

/** Reminds the user of something in a row of the chart, or in every nth row from the first one on. */
export type RowMark = { id: string; text: string } & ({ row: number } | { every: number; from: number; to?: number })

/** A thread of a chart whose cells are not known, with its number of crosses as typed. Has a name, a thread, or both. */
export interface ThreadLine {
  id: string
  /** Or the symbol that the chart has for it. May be empty. */
  name: string
  thread?: Thread
  count: number
}

interface ChartBase extends GridLayout {
  id: string
  projectId: string
  name: string
  order: number
  /** Garment row = chart row + rowOffset; garment stitch = chart stitch + stitchOffset. */
  rowOffset: number
  stitchOffset: number
  /** Left out if there are none. They may lie beyond the last row, after the grid was made smaller. */
  marks?: RowMark[]
}

/** A grid laid over an uploaded image. */
export interface ImageChart extends ChartBase {
  source: 'image'
  imageId: string
  crop: Quad
  /** Left out if there are none. */
  threads?: ThreadLine[]
}

/** A chart whose cells are known, so the app draws it itself. */
export interface CellsChart extends ChartBase {
  source: 'cells'
  /** Width of a cell divided by its height. Knitted stitches are wider than they are tall. */
  cellRatio: number
  /** A new id every time the cells change. */
  cellsRevision: string
}

export type Chart = ImageChart | CellsChart

/** An embroidery thread, of any manufacturer. */
export interface Thread {
  /** Text, because of codes like 01, B5200 and Blanc. Not checked against a list. */
  code: string
}

/** Has a color, a symbol, or both. */
export interface PaletteEntry {
  id: string
  /** May be empty. */
  name: string
  /** Lowercase, like #9bd36a. */
  color?: string
  symbol?: string
  /** Left out if none was chosen. */
  thread?: Thread
}

/** Stored apart from the chart, so that a tap does not rewrite them. */
export interface ChartCells {
  chartId: string
  projectId: string
  palette: PaletteEntry[]
  /** One byte per cell, line by line from the top left: 0 is empty, n is the nth palette entry. */
  data: Uint8Array<ArrayBuffer>
}

export interface ChartImage {
  id: string
  projectId: string
  blob: Blob
  mimeType: string
  width: number
  height: number
}

/** The part of a yarn calculation that a counter was started for, and the numbers that were last taken over from it. */
export interface CounterSource {
  calculationId: string
  pieceId: string
  /** Which one, if several are knitted: 1 is the first. */
  copy: number
  rows: number
  /** Left out for a part that is shaped, because every row has another number of stitches. */
  stitches?: number
}

/** Counts rows without a chart. It has its own numbers, so it does not need the calculation that it may come from. */
export interface Counter {
  id: string
  projectId: string
  name: string
  order: number
  /** Left out if there is no end. */
  rows?: number
  /** In every row. Left out if only rows are counted. */
  stitches?: number
  /** The side of row 1, for flat knitting. Left out if no direction is shown. */
  firstRowSide?: 'right' | 'wrong'
  /** Left out if there are none. */
  marks?: RowMark[]
  /** Left out for a counter made by hand, and once the part is gone. */
  source?: CounterSource
}

/** `kind` leaves room for a per-cell variant, added later through a migration. */
export interface RowProgress {
  /** The id of a chart, or of a counter. A key cannot be renamed without making the table anew. */
  chartId: string
  kind: 'rows'
  /** Sorted ascending. */
  completedRows: number[]
  currentRow: number
  /** Stitches worked in the current row, counted in working order. */
  stitchesDone: number
}

export type Progress = RowProgress

/** A calculation of a project. Only what was typed is stored, and the result is calculated when it is shown. */
interface CalculationBase {
  id: string
  projectId: string
  name: string
  order: number
  /** The formulas it was last saved with. May be newer than this app, if it came from a backup. */
  formulaVersion: number
  updatedAt: number
}

/** The first kind there was, so it has no name. */
export interface YarnCalculation extends CalculationBase {
  kind?: undefined
  inputs: CalculatorForm
}

/** The thread for one chart in cross stitch. */
export interface CrossStitchCalculation extends CalculationBase {
  kind: 'cross-stitch'
  /** The chart may have been deleted since. */
  chartId: string
  inputs: CrossStitchForm
  /** A copy of the crosses of the chart. It stays when the chart changes, until the user takes over the new ones. */
  lines: CountLine[]
}

export type SavedCalculation = YarnCalculation | CrossStitchCalculation

/** A small picture of the grid area, for lists. Made from the chart, so it is never exported. */
export interface Thumbnail {
  chartId: string
  /** What it was made from. If the chart has changed since, the thumbnail is out of date. */
  sourceKey: string
  blob: Blob
  width: number
  height: number
}

/** Per-device state. Never exported. */
export interface LocalState {
  projectId: string
  lastExportedAt: number | null
  reminderSnoozedUntil: number
}

/** Longest name of a saved calculation. */
export const MAX_CALCULATION_NAME = 100
/** Longest name of a counter. */
export const MAX_COUNTER_NAME = 100
/** Most marks of a chart, and the longest text of one. */
export const MAX_MARKS = 50
export const MAX_MARK_TEXT = 100
/** Longest code of a thread. */
export const MAX_THREAD_CODE = 12
/** Most threads typed in for a chart, the longest name of one, and its most crosses: six digits. */
export const MAX_THREAD_LINES = 100
export const MAX_THREAD_NAME = 40
export const MAX_CROSSES = 999_999

/** Largest accepted number of rows or stitches. */
export const MAX_GRID = 2000
/** Charts made of cells are redrawn and edited, so they are smaller. */
export const MAX_CELLS_SIDE = 300
export const MAX_CELLS = 60_000
/** Width of a cell divided by its height. */
export const MIN_RATIO = 0.2
export const MAX_RATIO = 5
/** Cells are stored in one byte, and 0 is taken. */
export const MAX_PALETTE = 255
