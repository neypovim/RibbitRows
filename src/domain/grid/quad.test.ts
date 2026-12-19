import { describe, expect, it } from 'vitest'
import type { GridLayout, Point, Quad } from '../types'
import { cellAt, cropRect, gridTransform, rectToQuad } from './mapping'
import { EDGES, isRectangle, isValidQuad, moveHandle, toRectangle, visibleSpan, type Handle } from './quad'

const layout: GridLayout = {
  rows: 106,
  stitches: 72,
  firstRowEdge: 'bottom',
  stitchNumberingSide: 'right',
  firstRowDirection: 'rtl',
  alternating: true,
}
const image = { width: 2176, height: 2284 }
/** The grid printed in the image: 28 x 20 px cells from (80, 120). */
const printed = { x: 80, y: 120, width: 72 * 28, height: 106 * 20 }
const px = (r: typeof printed) =>
  rectToQuad({ x: r.x / image.width, y: r.y / image.height, width: r.width / image.width, height: r.height / image.height })
const move = (q: Quad, handle: Handle, dx: number, dy: number, free = false) =>
  moveHandle(q, handle, { x: dx / image.width, y: dy / image.height }, free)!

/** Centre of a printed cell, counted from the top left. */
const printedCell = (column: number, line: number): Point => ({ x: 80 + (column + 0.5) * 28, y: 120 + (line + 0.5) * 20 })
function wrongCells(crop: Quad): number {
  const grid = gridTransform(crop, image)
  let wrong = 0
  for (let line = 0; line < 106; line++)
    for (let column = 0; column < 72; column++) {
      const cell = cellAt(printedCell(column, line), layout, grid)
      if (cell?.row !== 106 - line || cell.stitch !== 72 - column) wrong++
    }
  return wrong
}

describe('moving edges and corners', () => {
  const crop = px(printed)
  const sides = (q: Quad) => ({ left: q[0].x, top: q[0].y, right: q[2].x, bottom: q[2].y })

  it('moves only the chosen side and leaves the others exactly in place', () => {
    for (const edge of EDGES) {
      const moved = move(crop, edge, 14, 14)
      const { [edge]: after, ...others } = sides(moved)
      const { [edge]: before, ...same } = sides(crop)
      expect(after).not.toBe(before)
      expect(others).toEqual(same)
      expect(isRectangle(moved)).toBe(true)
    }
  })

  it('moves two sides with a corner', () => {
    const moved = sides(move(crop, 'topRight', -10, 10))
    expect(moved.left).toBe(sides(crop).left)
    expect(moved.bottom).toBe(sides(crop).bottom)
    expect(moved.right).toBeLessThan(sides(crop).right)
    expect(moved.top).toBeGreaterThan(sides(crop).top)
  })

  it('stays inside the image and never turns inside out', () => {
    expect(sides(move(crop, 'left', -9999, 0)).left).toBe(0)
    expect(sides(move(crop, 'bottom', 0, 9999)).bottom).toBe(1)
    const squeezed = move(crop, 'left', 9999, 0)
    expect(sides(squeezed).left).toBeLessThan(sides(squeezed).right)
    expect(isValidQuad(squeezed)).toBe(true)
  })

  it('adds up many small steps without disturbing the other sides', () => {
    let q = crop
    // 80 px of room, so the last steps stop at the edge of the image.
    for (let i = 0; i < 100; i++) q = move(q, 'right', 1, 0)
    expect(sides(q).right * image.width).toBe(2176)
    for (let i = 0; i < 30; i++) q = move(q, 'right', -1, 0)
    expect(sides(q).right * image.width).toBeCloseTo(2146, 6)
    expect(sides(q).left).toBe(sides(crop).left)
  })
})

describe('stretched grid', () => {
  it('keeps the number of cells and spreads a stretch evenly', () => {
    const crop = px(printed)
    const wide = move(crop, 'right', 72, 0)
    const width = (q: Quad) => cropRect(q, image).width / layout.stitches
    expect(width(wide) - width(crop)).toBeCloseTo(1)
    expect(cropRect(wide, image).height).toBeCloseTo(cropRect(crop, image).height)

    const grid = gridTransform(wide, image)
    for (const i of [0, 1, 36, 71, 72]) expect(grid.toImage(i / 72, 0).x).toBeCloseTo(80 + i * 29)
    // One cell per stitch and row: corners are still row 106 / stitch 72 and row 1 / stitch 1.
    expect(cellAt(grid.toImage(0.5 / 72, 0.5 / 106), layout, grid)).toEqual({ row: 106, stitch: 72 })
    expect(cellAt(grid.toImage(71.5 / 72, 105.5 / 106), layout, grid)).toEqual({ row: 1, stitch: 1 })
  })

  it('fixes an overlay that drifts towards the far side', () => {
    // Right at the top left, but three stitches too narrow and four rows too short.
    const drifting = px({ ...printed, width: printed.width - 3 * 28, height: printed.height - 4 * 20 })
    const grid = gridTransform(drifting, image)
    expect(cellAt(printedCell(0, 0), layout, grid)).toEqual({ row: 106, stitch: 72 })
    expect(cellAt(printedCell(60, 0), layout, grid)?.stitch).not.toBe(12)
    expect(wrongCells(drifting)).toBeGreaterThan(5000)

    const fixed = move(move(drifting, 'right', 3 * 28, 0), 'bottom', 0, 4 * 20)
    expect(wrongCells(fixed)).toBe(0)
  })

  it('maps taps in a grid stretched differently in each direction', () => {
    const crop = move(move(px(printed), 'left', 200, 0), 'top', 0, -60)
    const grid = gridTransform(crop, image)
    const cellWidth = (2016 - 200) / 72
    const cellHeight = (2120 + 60) / 106
    for (let line = 0; line < 106; line += 5)
      for (let column = 0; column < 72; column += 7) {
        const tap = { x: 280 + (column + 0.5) * cellWidth, y: 60 + (line + 0.5) * cellHeight }
        expect(cellAt(tap, layout, grid)).toEqual({ row: 106 - line, stitch: 72 - column })
      }
    expect(cellAt({ x: 279, y: 500 }, layout, grid)).toBeNull()
  })

  it('keeps the crop when only the counts change', () => {
    const grid = gridTransform(px(printed), image)
    const half = { ...layout, rows: 53, stitches: 36 }
    expect(cellAt({ x: 81, y: 121 }, half, grid)).toEqual({ row: 53, stitch: 36 })
    expect(cellAt({ x: 80 + 2015, y: 120 + 2119 }, half, grid)).toEqual({ row: 1, stitch: 1 })
  })
})

describe('independent corners', () => {
  const tilted: Quad = [{ x: 0.1, y: 0.15 }, { x: 0.85, y: 0.08 }, { x: 0.95, y: 0.9 }, { x: 0.05, y: 0.8 }]

  it('moves one corner alone', () => {
    const moved = move(px(printed), 'topLeft', 50, 30, true)
    expect(moved.slice(1)).toEqual(px(printed).slice(1))
    expect(isRectangle(moved)).toBe(false)
  })

  it('moves an edge without changing its tilt', () => {
    const moved = move(tilted, 'left', 20, 999, true)
    expect(moved[0].x - moved[3].x).toBeCloseTo(tilted[0].x - tilted[3].x)
    expect([moved[0].y, moved[3].y, moved[1], moved[2]]).toEqual([tilted[0].y, tilted[3].y, tilted[1], tilted[2]])
  })

  it('puts the corners of the grid on the corners of the shape', () => {
    const grid = gridTransform(tilted, image)
    const corners = [[0, 0], [1, 0], [1, 1], [0, 1]] as const
    corners.forEach(([u, v], i) => {
      const p = grid.toImage(u, v)
      expect(p.x).toBeCloseTo(tilted[i]!.x * image.width)
      expect(p.y).toBeCloseTo(tilted[i]!.y * image.height)
    })
  })

  it('maps every cell of a tilted photo back to itself', () => {
    const grid = gridTransform(tilted, image)
    for (let line = 0; line < 106; line++)
      for (let column = 0; column < 72; column++) {
        const p = grid.toImage((column + 0.5) / 72, (line + 0.5) / 106)
        expect(cellAt(p, layout, grid)).toEqual({ row: 106 - line, stitch: 72 - column })
      }
    for (const p of [{ x: 10, y: 10 }, { x: 2170, y: 2280 }, { x: 10, y: 2280 }]) expect(cellAt(p, layout, grid)).toBeNull()
  })

  it('refuses a shape that folds over itself', () => {
    expect(moveHandle(tilted, 'topLeft', { x: 0.8, y: 0.8 }, true)).toBeNull()
  })

  it('can return to a rectangle', () => {
    const flat = toRectangle(tilted)
    expect(isRectangle(flat)).toBe(true)
    expect(isValidQuad(flat)).toBe(true)
  })
})

it('finds the visible part of an edge when zoomed in', () => {
  const screen = { width: 100, height: 100 }
  expect(visibleSpan({ x: 50, y: -100 }, { x: 50, y: 300 }, screen)).toEqual([0.25, 0.5])
  expect(visibleSpan({ x: -5, y: -100 }, { x: -5, y: 300 }, screen)).toBeNull()
  expect(visibleSpan({ x: 10, y: 10 }, { x: 90, y: 10 }, screen)).toEqual([0, 1])
})
