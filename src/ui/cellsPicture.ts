import type { CellsChart, ChartCells } from '../domain/types'
import { cellsCanvas, cssColour } from '../platform/cellsCanvas'
import type { Picture } from './picture'

/** Height of a cell in the pixels of the picture. */
const CELL_HEIGHT = 20

type Look = Pick<CellsChart, 'rows' | 'stitches' | 'firstRowEdge' | 'stitchNumberingSide' | 'cellRatio'>

export interface CellsPicture extends Picture {
  /** Takes over cells that have changed in `data`. */
  refresh(indexes: number[]): void
}

/** A chart drawn from its cells: colors, grid lines, and a dot in every empty cell. */
export function cellsPicture(chart: Look, cells: Pick<ChartCells, 'palette' | 'data'>): CellsPicture {
  const { rows, stitches, firstRowEdge, stitchNumberingSide, cellRatio } = chart
  const colours = cellsCanvas(chart, cells)
  const line = cssColour('--cell-line')
  const empty = cssColour('--cell-empty')
  const width = stitches * CELL_HEIGHT * cellRatio
  const height = rows * CELL_HEIGHT

  return {
    width,
    height,
    refresh(indexes) {
      const ctx = colours.getContext('2d')
      if (!ctx) return
      for (const i of indexes) {
        ctx.fillStyle = cells.palette[cells.data[i]! - 1]?.color ?? empty
        ctx.fillRect(i % stitches, Math.floor(i / stitches), 1, 1)
      }
    },
    draw(ctx, view, size, ratio) {
      const w = (width * view.scale) / stitches
      const h = (height * view.scale) / rows
      ctx.imageSmoothingEnabled = Math.min(w, h) * ratio < 1
      ctx.drawImage(colours, view.x, view.y, w * stitches, h * rows)

      // Only what is on the screen.
      const first = { column: Math.max(0, Math.floor(-view.x / w)), line: Math.max(0, Math.floor(-view.y / h)) }
      const last = {
        column: Math.min(stitches, Math.ceil((size.width - view.x) / w)),
        line: Math.min(rows, Math.ceil((size.height - view.y) / h)),
      }
      if (first.column >= last.column || first.line >= last.line) return
      const cell = Math.min(w, h)
      ctx.save()
      ctx.fillStyle = line
      ctx.strokeStyle = line

      if (cell >= 10)
        for (let l = first.line; l < last.line; l++)
          for (let c = first.column; c < last.column; c++)
            if (cells.data[l * stitches + c] === 0) ctx.fillRect(view.x + (c + 0.5) * w - 1, view.y + (l + 0.5) * h - 1, 2, 2)

      const left = view.x + first.column * w
      const right = view.x + last.column * w
      const top = view.y + first.line * h
      const bottom = view.y + last.line * h
      // Every tenth line is stronger, counted from row 1 and stitch 1. It stays when the others are too dense.
      for (const strong of [false, true]) {
        if (cell < (strong ? 1.5 : 5)) continue
        ctx.beginPath()
        for (let c = first.column; c <= last.column; c++) {
          if (((stitchNumberingSide === 'right' ? stitches - c : c) % 10 === 0) !== strong) continue
          ctx.moveTo(view.x + c * w, top)
          ctx.lineTo(view.x + c * w, bottom)
        }
        for (let l = first.line; l <= last.line; l++) {
          if (((firstRowEdge === 'bottom' ? rows - l : l) % 10 === 0) !== strong) continue
          ctx.moveTo(left, view.y + l * h)
          ctx.lineTo(right, view.y + l * h)
        }
        ctx.globalAlpha = strong ? 1 : 0.6
        ctx.lineWidth = strong && cell >= 5 ? 2 : 1
        ctx.stroke()
      }
      ctx.restore()
    },
  }
}
