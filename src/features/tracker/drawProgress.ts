import { rowToLine, stitchAt, stitchToColumn } from '../../domain/grid/layout'
import type { Rect, View } from '../../domain/grid/mapping'
import { isFinished } from '../../domain/progress/progress'
import type { Chart, Point, Progress } from '../../domain/types'

const DONE = '#ffffffb8'

/** Centre of the next stitch to work, in image pixels. */
export function nextStitchCentre(p: Progress, chart: Chart, crop: Rect): Point {
  const n = Math.min(p.stitchesDone + 1, chart.stitches)
  const column = stitchToColumn(chart, stitchAt(chart, p.currentRow, n))
  return {
    x: crop.x + ((column + 0.5) * crop.width) / chart.stitches,
    y: crop.y + ((rowToLine(chart, p.currentRow) + 0.5) * crop.height) / chart.rows,
  }
}

export function drawProgress(ctx: CanvasRenderingContext2D, view: View, p: Progress, chart: Chart, crop: Rect): void {
  const x = crop.x * view.scale + view.x
  const y = crop.y * view.scale + view.y
  const width = crop.width * view.scale
  const cellWidth = width / chart.stitches
  const cellHeight = (crop.height * view.scale) / chart.rows

  // Neighbouring rows are filled as one block, so no seams show between them.
  ctx.fillStyle = DONE
  const lines = p.completedRows.map((r) => rowToLine(chart, r)).sort((a, b) => a - b)
  for (let i = 0; i < lines.length; ) {
    let end = i + 1
    while (end < lines.length && lines[end] === lines[end - 1]! + 1) end++
    ctx.fillRect(x, y + lines[i]! * cellHeight, width, (end - i) * cellHeight)
    i = end
  }
  if (isFinished(p, chart)) return

  const top = y + rowToLine(chart, p.currentRow) * cellHeight
  if (p.stitchesDone > 0) {
    const a = stitchToColumn(chart, stitchAt(chart, p.currentRow, 1))
    const b = stitchToColumn(chart, stitchAt(chart, p.currentRow, p.stitchesDone))
    ctx.fillRect(x + Math.min(a, b) * cellWidth, top, (Math.abs(a - b) + 1) * cellWidth, cellHeight)
  }

  // White under a colour stays visible on both dark and light charts.
  const outline = (left: number, w: number, colour: string, line: number) => {
    ctx.strokeStyle = '#fff'
    ctx.lineWidth = line + 2
    ctx.strokeRect(left, top, w, cellHeight)
    ctx.strokeStyle = colour
    ctx.lineWidth = line
    ctx.strokeRect(left, top, w, cellHeight)
  }
  outline(x, width, '#0057d9', 2)
  const next = stitchToColumn(chart, stitchAt(chart, p.currentRow, p.stitchesDone + 1))
  outline(x + next * cellWidth, cellWidth, '#d6006c', 3)
}
