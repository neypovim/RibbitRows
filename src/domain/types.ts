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

export interface Chart extends GridLayout {
  id: string
  projectId: string
  name: string
  order: number
  imageId: string
  crop: Quad
  /** Garment row = chart row + rowOffset; garment stitch = chart stitch + stitchOffset. */
  rowOffset: number
  stitchOffset: number
}

export interface ChartImage {
  id: string
  projectId: string
  blob: Blob
  mimeType: string
  width: number
  height: number
}

/** `kind` leaves room for a per-cell variant, added later through a migration. */
export interface RowProgress {
  chartId: string
  kind: 'rows'
  /** Sorted ascending. */
  completedRows: number[]
  currentRow: number
  /** Stitches worked in the current row, counted in working order. */
  stitchesDone: number
}

export type Progress = RowProgress

/** A small picture of the grid area, for lists. Made from the image, so it is never exported. */
export interface Thumbnail {
  chartId: string
  /** What it was made from. If the chart has changed since, the thumbnail is out of date. */
  imageId: string
  crop: Quad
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

/** Largest accepted number of rows or stitches. */
export const MAX_GRID = 2000
