import type { Point, Quad } from '../types'
import { rectToQuad, type Size } from './mapping'

export type Edge = 'left' | 'right' | 'top' | 'bottom'
export type Corner = 'topLeft' | 'topRight' | 'bottomRight' | 'bottomLeft'
export type Handle = Edge | Corner

/** In the order in which a Quad stores them. */
export const CORNERS: readonly Corner[] = ['topLeft', 'topRight', 'bottomRight', 'bottomLeft']
export const EDGES: readonly Edge[] = ['left', 'right', 'top', 'bottom']

/** The corners at the ends of each edge. */
const EDGE_ENDS: Record<Edge, [number, number]> = { left: [0, 3], right: [1, 2], top: [0, 1], bottom: [3, 2] }

/** The smallest side of a rectangular crop, as a fraction of the image. */
const MIN_SIDE = 0.01
const clamp = (v: number, min: number, max: number) => Math.min(Math.max(v, min), max)

export const isEdge = (handle: Handle): handle is Edge => handle in EDGE_ENDS

/** The two ends of an edge, or a corner twice. */
export function handleEnds(quad: Quad, handle: Handle): [Point, Point] {
  if (!isEdge(handle)) {
    const corner = quad[CORNERS.indexOf(handle)]!
    return [corner, corner]
  }
  const [a, b] = EDGE_ENDS[handle]
  return [quad[a]!, quad[b]!]
}

/** A point on a handle; `t` runs along an edge from 0 to 1. */
export function pointOnHandle(quad: Quad, handle: Handle, t: number): Point {
  const [a, b] = handleEnds(quad, handle)
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }
}

export function isRectangle([a, b, c, d]: Quad): boolean {
  return a.x === d.x && b.x === c.x && a.y === b.y && d.y === c.y
}

/** Convex, with the corners in the right order. Anything else has no usable grid. */
export function isValidQuad(quad: Quad): boolean {
  return quad.every((p, i) => {
    const q = quad[(i + 1) % 4]!
    const r = quad[(i + 2) % 4]!
    return (q.x - p.x) * (r.y - q.y) - (q.y - p.y) * (r.x - q.x) > 1e-6
  })
}

/** The rectangle closest to a free quad. */
export function toRectangle([a, b, c, d]: Quad): Quad {
  const x = (a.x + d.x) / 2
  const y = (a.y + b.y) / 2
  return rectToQuad({ x, y, width: (b.x + c.x) / 2 - x, height: (c.y + d.y) / 2 - y })
}

function moveRectangle(quad: Quad, handle: Handle, by: Point): Quad {
  let { x: left, y: top } = quad[0]
  let { x: right, y: bottom } = quad[2]
  const name = handle.toLowerCase()
  if (name.includes('left')) left = clamp(left + by.x, 0, right - MIN_SIDE)
  if (name.includes('right')) right = clamp(right + by.x, left + MIN_SIDE, 1)
  if (name.includes('top')) top = clamp(top + by.y, 0, bottom - MIN_SIDE)
  if (name.includes('bottom')) bottom = clamp(bottom + by.y, top + MIN_SIDE, 1)
  return [{ x: left, y: top }, { x: right, y: top }, { x: right, y: bottom }, { x: left, y: bottom }]
}

function moveFree(quad: Quad, handle: Handle, by: Point): Quad {
  const moved = quad.map((p) => ({ ...p })) as Quad
  if (!isEdge(handle)) {
    const p = moved[CORNERS.indexOf(handle)]!
    p.x = clamp(p.x + by.x, 0, 1)
    p.y = clamp(p.y + by.y, 0, 1)
    return moved
  }
  // Both ends move by the same distance, so the edge keeps its tilt.
  const axis = handle === 'left' || handle === 'right' ? 'x' : 'y'
  const [a, b] = EDGE_ENDS[handle].map((i) => moved[i]!) as [Point, Point]
  const distance = clamp(by[axis], -Math.min(a[axis], b[axis]), 1 - Math.max(a[axis], b[axis]))
  a[axis] += distance
  b[axis] += distance
  return moved
}

/**
 * Moves one edge, or one corner, by a distance in fractions of the image.
 * Rectangles stay rectangles; with `free`, a corner moves alone. Returns null for an impossible shape.
 */
export function moveHandle(quad: Quad, handle: Handle, by: Point, free: boolean): Quad | null {
  const moved = free ? moveFree(quad, handle, by) : moveRectangle(quad, handle, by)
  return isValidQuad(moved) ? moved : null
}

/** The part of a line that is inside the screen, as a range along the line. */
export function visibleSpan(a: Point, b: Point, screen: Size): [number, number] | null {
  let from = 0
  let to = 1
  for (const [start, delta, max] of [[a.x, b.x - a.x, screen.width], [a.y, b.y - a.y, screen.height]] as const) {
    if (delta === 0) {
      if (start < 0 || start > max) return null
      continue
    }
    const t1 = -start / delta
    const t2 = (max - start) / delta
    from = Math.max(from, Math.min(t1, t2))
    to = Math.min(to, Math.max(t1, t2))
  }
  return from < to ? [from, to] : null
}
