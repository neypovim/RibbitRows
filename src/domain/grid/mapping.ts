import type { Chart, GridLayout, Point, Quad } from '../types'
import { columnToStitch, lineToRow } from './layout'

export interface Rect {
  x: number
  y: number
  width: number
  height: number
}

export interface Size {
  width: number
  height: number
}

/** screen = image * scale + offset */
export interface View {
  scale: number
  x: number
  y: number
}

export interface CellRef {
  row: number
  stitch: number
}

export function rectToQuad(r: Rect): Quad {
  const right = r.x + r.width
  const bottom = r.y + r.height
  return [
    { x: r.x, y: r.y },
    { x: right, y: r.y },
    { x: right, y: bottom },
    { x: r.x, y: bottom },
  ]
}

const WHOLE = rectToQuad({ x: 0, y: 0, width: 1, height: 1 })

/** The part of the chart's picture that the grid covers. */
export const gridArea = (chart: Chart): Quad => (chart.source === 'image' ? chart.crop : WHOLE)

/** Bounding rectangle in image pixels. */
export function cropRect(crop: Quad, image: Size): Rect {
  const xs = crop.map((p) => p.x * image.width)
  const ys = crop.map((p) => p.y * image.height)
  const x = Math.min(...xs)
  const y = Math.min(...ys)
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y }
}

export function screenToImage(p: Point, view: View): Point {
  return { x: (p.x - view.x) / view.scale, y: (p.y - view.y) / view.scale }
}

/** Converts between the grid (0-1 across and down) and image pixels. */
export interface GridTransform {
  toImage(u: number, v: number): Point
  toGrid(p: Point): { u: number; v: number }
}

/** A perspective mapping through the four corners. For a rectangle it is a plain stretch. */
export function gridTransform(crop: Quad, image: Size): GridTransform {
  const [p0, p1, p2, p3] = crop.map((p) => ({ x: p.x * image.width, y: p.y * image.height })) as Quad
  const ax = p1.x - p2.x
  const ay = p1.y - p2.y
  const bx = p3.x - p2.x
  const by = p3.y - p2.y
  const sx = p0.x - p1.x + p2.x - p3.x
  const sy = p0.y - p1.y + p2.y - p3.y
  const det = ax * by - bx * ay
  const g = (sx * by - bx * sy) / det
  const h = (ax * sy - sx * ay) / det
  const a = p1.x - p0.x + g * p1.x
  const b = p3.x - p0.x + h * p3.x
  const c = p0.x
  const d = p1.y - p0.y + g * p1.y
  const e = p3.y - p0.y + h * p3.y
  const f = p0.y
  return {
    toImage: (u, v) => {
      const w = g * u + h * v + 1
      return { x: (a * u + b * v + c) / w, y: (d * u + e * v + f) / w }
    },
    toGrid: ({ x, y }) => {
      const w = (d * h - e * g) * x + (b * g - a * h) * y + (a * e - b * d)
      return {
        u: ((e - f * h) * x + (c * h - b) * y + (b * f - c * e)) / w,
        v: ((f * g - d) * x + (a - c * g) * y + (c * d - a * f)) / w,
      }
    },
  }
}

/** The cell under a point in image pixels, or null outside the grid. */
export function cellAt(p: Point, g: GridLayout, grid: GridTransform): CellRef | null {
  const { u, v } = grid.toGrid(p)
  // The tiny offset keeps rounding errors from moving a point off its border line.
  const column = Math.floor(u * g.stitches + 1e-9)
  const line = Math.floor(v * g.rows + 1e-9)
  if (!(column >= 0 && column < g.stitches && line >= 0 && line < g.rows)) return null
  return { row: lineToRow(g, line), stitch: columnToStitch(g, column) }
}

export function zoomAt(view: View, anchor: Point, scale: number): View {
  const ratio = scale / view.scale
  return {
    scale,
    x: anchor.x - (anchor.x - view.x) * ratio,
    y: anchor.y - (anchor.y - view.y) * ratio,
  }
}
