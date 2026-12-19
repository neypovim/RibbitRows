import { describe, expect, it } from 'vitest'
import type { GridLayout } from '../types'
import { columnToStitch, lineToRow, rowDirection, rowToLine, stitchAt, stitchToColumn, workIndex } from './layout'
import { cellAt, cropRect, gridTransform, rectToQuad, screenToImage, zoomAt } from './mapping'

/** Numbered like a flat-knitted chart: from the bottom right, changing direction every row. */
const flat: GridLayout = {
  rows: 106,
  stitches: 72,
  firstRowEdge: 'bottom',
  stitchNumberingSide: 'right',
  firstRowDirection: 'rtl',
  alternating: true,
}

describe('row direction', () => {
  it('follows flat knitting: odd rows from stitch 1, even rows from stitch 72', () => {
    expect(rowDirection(flat, 1)).toBe('rtl')
    expect(rowDirection(flat, 2)).toBe('ltr')
    expect(rowDirection(flat, 105)).toBe('rtl')
    expect(stitchAt(flat, 1, 1)).toBe(1)
    expect(stitchAt(flat, 2, 1)).toBe(72)
    expect(stitchAt(flat, 2, 72)).toBe(1)
  })

  it('keeps one direction when worked in the round', () => {
    const round = { ...flat, alternating: false }
    expect([1, 2, 3].map((r) => rowDirection(round, r))).toEqual(['rtl', 'rtl', 'rtl'])
    expect(stitchAt(round, 2, 1)).toBe(1)
  })

  it('supports a chart whose first row is a wrong-side row', () => {
    const ws = { ...flat, firstRowDirection: 'ltr' as const }
    expect(stitchAt(ws, 1, 1)).toBe(72)
    expect(stitchAt(ws, 2, 1)).toBe(1)
  })

  it('supports stitches numbered from the left', () => {
    const left = { ...flat, stitchNumberingSide: 'left' as const, firstRowDirection: 'ltr' as const }
    expect(stitchAt(left, 1, 1)).toBe(1)
    expect(stitchToColumn(left, 1)).toBe(0)
  })

  it('has consistent inverses in every configuration', () => {
    for (const firstRowEdge of ['bottom', 'top'] as const)
      for (const stitchNumberingSide of ['right', 'left'] as const)
        for (const firstRowDirection of ['rtl', 'ltr'] as const)
          for (const alternating of [true, false]) {
            const g = { rows: 4, stitches: 5, firstRowEdge, stitchNumberingSide, firstRowDirection, alternating }
            for (let row = 1; row <= 4; row++) {
              expect(lineToRow(g, rowToLine(g, row))).toBe(row)
              // The first stitch worked sits on the side the direction starts from.
              expect(stitchToColumn(g, stitchAt(g, row, 1))).toBe(rowDirection(g, row) === 'rtl' ? 4 : 0)
              for (let n = 1; n <= 5; n++) {
                expect(workIndex(g, row, stitchAt(g, row, n))).toBe(n)
                expect(columnToStitch(g, stitchToColumn(g, n))).toBe(n)
              }
            }
          }
  })
})

describe('tap-to-cell mapping', () => {
  // 1.4:1 cells: 28 x 20 px, with the grid starting at (80, 120).
  const crop = { x: 80, y: 120, width: 72 * 28, height: 106 * 20 }
  const grid = gridTransform(rectToQuad(crop), { width: 1, height: 1 })

  it('finds the corner cells', () => {
    expect(cellAt({ x: 81, y: 121 }, flat, grid)).toEqual({ row: 106, stitch: 72 })
    expect(cellAt({ x: 80 + crop.width - 1, y: 120 + crop.height - 1 }, flat, grid)).toEqual({ row: 1, stitch: 1 })
  })

  it('counts rows from the top when the chart does', () => {
    expect(cellAt({ x: 81, y: 121 }, { ...flat, firstRowEdge: 'top' }, grid)).toEqual({ row: 1, stitch: 72 })
  })

  it('assigns a shared border to the cell after it', () => {
    expect(cellAt({ x: 80 + 27.9, y: 121 }, flat, grid)?.stitch).toBe(72)
    expect(cellAt({ x: 80 + 28, y: 121 }, flat, grid)?.stitch).toBe(71)
    expect(cellAt({ x: 81, y: 120 + 20 }, flat, grid)?.row).toBe(105)
  })

  it('ignores taps outside the crop', () => {
    const { x, y, width, height } = crop
    for (const p of [{ x: x - 1, y: y + 5 }, { x: x + 5, y: y - 1 }, { x: x + width, y: y + 5 }, { x: x + 5, y: y + height }])
      expect(cellAt(p, flat, grid)).toBeNull()
  })

  it('maps every cell centre back to itself through zoom and pan', () => {
    const view = zoomAt({ scale: 0.3, x: -40, y: 25 }, { x: 180, y: 300 }, 1.7)
    for (let line = 0; line < 106; line += 7)
      for (let column = 0; column < 72; column += 5) {
        const image = { x: 80 + (column + 0.5) * 28, y: 120 + (line + 0.5) * 20 }
        const screen = { x: image.x * view.scale + view.x, y: image.y * view.scale + view.y }
        expect(cellAt(screenToImage(screen, view), flat, grid)).toEqual({ row: 106 - line, stitch: 72 - column })
      }
  })

  it('keeps the image point under the fingers fixed while zooming', () => {
    const view = { scale: 0.5, x: 10, y: 20 }
    const anchor = { x: 100, y: 200 }
    const before = screenToImage(anchor, view)
    const after = screenToImage(anchor, zoomAt(view, anchor, 2))
    expect(after.x).toBeCloseTo(before.x)
    expect(after.y).toBeCloseTo(before.y)
  })

  it('restores a crop rectangle from its stored corners', () => {
    const r = cropRect(rectToQuad({ x: 0.1, y: 0.2, width: 0.5, height: 0.25 }), { width: 1000, height: 400 })
    expect(r.x).toBeCloseTo(100)
    expect(r.y).toBeCloseTo(80)
    expect(r.width).toBeCloseTo(500)
    expect(r.height).toBeCloseTo(100)
  })
})
