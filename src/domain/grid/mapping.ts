import type { GridLayout, Point, Quad } from '../types'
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

/** Bounding rectangle in image pixels. Exact for the rectangular crops of Stage 1. */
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

/** The cell under a point in image pixels, or null outside the crop. */
export function cellAt(p: Point, g: GridLayout, crop: Rect): CellRef | null {
  const column = Math.floor(((p.x - crop.x) / crop.width) * g.stitches)
  const line = Math.floor(((p.y - crop.y) / crop.height) * g.rows)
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
