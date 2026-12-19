import { cellPixels } from '../domain/cells/pixels'
import type { CellsChart, ChartCells } from '../domain/types'

export const cssColour = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim()

/** The chart with one pixel per cell, to be scaled up without smoothing. */
export function cellsCanvas({ rows, stitches }: Pick<CellsChart, 'rows' | 'stitches'>, cells: Pick<ChartCells, 'palette' | 'data'>): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = stitches
  canvas.height = rows
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas is not available')
  ctx.putImageData(new ImageData(cellPixels(cells, cssColour('--cell-empty')), stitches, rows), 0, 0)
  return canvas
}
