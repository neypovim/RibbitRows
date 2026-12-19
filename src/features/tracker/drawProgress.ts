import { rowToLine, stitchAt, stitchToColumn } from '../../domain/grid/layout'
import type { GridTransform, View } from '../../domain/grid/mapping'
import { isFinished } from '../../domain/progress/progress'
import type { Chart, Point, Progress } from '../../domain/types'

const DONE = '#ffffffb8'

/** Centre of the next stitch to work, in image pixels. */
export function nextStitchCentre(p: Progress, chart: Chart, grid: GridTransform): Point {
  const n = Math.min(p.stitchesDone + 1, chart.stitches)
  const column = stitchToColumn(chart, stitchAt(chart, p.currentRow, n))
  return grid.toImage((column + 0.5) / chart.stitches, (rowToLine(chart, p.currentRow) + 0.5) / chart.rows)
}

export function drawProgress(ctx: CanvasRenderingContext2D, view: View, p: Progress, chart: Chart, grid: GridTransform): void {
  /** Outlines a block of cells, from one column and line up to another. */
  const block = (column: number, line: number, endColumn: number, endLine: number) => {
    ctx.beginPath()
    for (const [c, l] of [[column, line], [endColumn, line], [endColumn, endLine], [column, endLine]] as const) {
      const point = grid.toImage(c / chart.stitches, l / chart.rows)
      ctx.lineTo(point.x * view.scale + view.x, point.y * view.scale + view.y)
    }
    ctx.closePath()
  }

  // Neighbouring rows are filled as one block, so no seams show between them.
  ctx.fillStyle = DONE
  const lines = p.completedRows.map((r) => rowToLine(chart, r)).sort((a, b) => a - b)
  for (let i = 0; i < lines.length; ) {
    let end = i + 1
    while (end < lines.length && lines[end] === lines[end - 1]! + 1) end++
    block(0, lines[i]!, chart.stitches, lines[end - 1]! + 1)
    ctx.fill()
    i = end
  }
  if (isFinished(p, chart)) return

  const line = rowToLine(chart, p.currentRow)
  if (p.stitchesDone > 0) {
    const a = stitchToColumn(chart, stitchAt(chart, p.currentRow, 1))
    const b = stitchToColumn(chart, stitchAt(chart, p.currentRow, p.stitchesDone))
    block(Math.min(a, b), line, Math.max(a, b) + 1, line + 1)
    ctx.fill()
  }

  // White under a colour stays visible on both dark and light charts.
  const outline = (colour: string, width: number) => {
    ctx.strokeStyle = '#fff'
    ctx.lineWidth = width + 2
    ctx.stroke()
    ctx.strokeStyle = colour
    ctx.lineWidth = width
    ctx.stroke()
  }
  block(0, line, chart.stitches, line + 1)
  outline('#0057d9', 2)
  const next = stitchToColumn(chart, stitchAt(chart, p.currentRow, p.stitchesDone + 1))
  block(next, line, next + 1, line + 1)
  outline('#d6006c', 3)
}
