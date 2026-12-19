import { columnToStitch, lineToRow, rowDirection, rowToLine, stitchAt, stitchToColumn } from '../../domain/grid/layout'
import type { GridTransform, Size, View } from '../../domain/grid/mapping'
import { isFinished, nextStitch } from '../../domain/progress/progress'
import type { Chart, Point, Progress } from '../../domain/types'

export interface TrackerColours {
  night: string
  cream: string
  muted: string
  coral: string
  done: string
  font: string
}

/** A canvas cannot use CSS variables directly. */
export function readColours(): TrackerColours {
  const style = getComputedStyle(document.documentElement)
  const read = (name: string) => style.getPropertyValue(name).trim()
  return {
    night: read('--night'),
    cream: read('--cream'),
    muted: read('--night-muted'),
    coral: read('--coral'),
    done: read('--done'),
    font: read('--font-body'),
  }
}

/** Space for the stitch numbers above the chart and the row numbers beside it. */
export const AXES = { top: 28, right: 54 }

/** Centre of the next stitch to work, in image pixels. */
export function nextStitchCentre(p: Progress, chart: Chart, grid: GridTransform): Point {
  const n = Math.min(p.stitchesDone + 1, chart.stitches)
  const column = stitchToColumn(chart, stitchAt(chart, p.currentRow, n))
  return grid.toImage((column + 0.5) / chart.stitches, (rowToLine(chart, p.currentRow) + 0.5) / chart.rows)
}

export function drawProgress(ctx: CanvasRenderingContext2D, view: View, p: Progress, chart: Chart, grid: GridTransform, colours: TrackerColours): void {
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
  ctx.fillStyle = colours.done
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

  // A dark line under a bright one stays visible on both dark and light charts.
  const outline = (colour: string, width: number) => {
    ctx.strokeStyle = colours.night
    ctx.lineWidth = width + 3
    ctx.stroke()
    ctx.strokeStyle = colour
    ctx.lineWidth = width
    ctx.stroke()
  }
  block(0, line, chart.stitches, line + 1)
  outline(colours.coral, 3)
  const next = stitchToColumn(chart, stitchAt(chart, p.currentRow, p.stitchesDone + 1))
  block(next, line, next + 1, line + 1)
  outline(colours.cream, 3)
}

/** Every nth label, so that labels are at least `space` pixels apart. */
const labelStep = (cell: number, space: number) => [1, 2, 5, 10, 20, 50, 100].find((n) => cell * n >= space) ?? 200

/** Numbers along the top and right, read on the current row and stitch, as on a printed chart. */
export function drawAxes(
  ctx: CanvasRenderingContext2D, view: View, size: Size, p: Progress, chart: Chart, grid: GridTransform, colours: TrackerColours,
): void {
  const finished = isFinished(p, chart)
  const current = { row: p.currentRow, stitch: nextStitch(p, chart) }
  const u = (stitchToColumn(chart, current.stitch) + 0.5) / chart.stitches
  const v = (rowToLine(chart, current.row) + 0.5) / chart.rows
  const columnX = (column: number) => grid.toImage((column + 0.5) / chart.stitches, v).x * view.scale + view.x
  const lineY = (line: number) => grid.toImage(u, (line + 0.5) / chart.rows).y * view.scale + view.y
  const right = size.width - AXES.right

  ctx.save()
  ctx.fillStyle = colours.night
  ctx.fillRect(0, 0, size.width, AXES.top)
  ctx.fillRect(right, 0, AXES.right, size.height)
  ctx.font = `600 12px ${colours.font}`
  ctx.textBaseline = 'middle'

  ctx.textAlign = 'center'
  const currentX = columnX(stitchToColumn(chart, current.stitch))
  const columnStep = labelStep(Math.abs(columnX(chart.stitches - 1) - columnX(0)) / Math.max(1, chart.stitches - 1), 26)
  ctx.fillStyle = colours.muted
  for (let column = 0; column < chart.stitches; column++) {
    const stitch = columnToStitch(chart, column)
    const x = columnX(column)
    if (stitch % columnStep !== 0 || x < 10 || x > right - 10 || (!finished && Math.abs(x - currentX) < 26)) continue
    ctx.fillText(String(stitch), x, AXES.top / 2)
  }
  if (!finished && currentX > 0 && currentX < right) {
    ctx.fillStyle = colours.cream
    ctx.beginPath()
    ctx.roundRect(currentX - 15, 4, 30, AXES.top - 8, 6)
    ctx.fill()
    ctx.fillStyle = colours.night
    ctx.fillText(String(current.stitch), currentX, AXES.top / 2)
  }

  ctx.textAlign = 'left'
  const currentY = lineY(rowToLine(chart, current.row))
  const lineStep = labelStep(Math.abs(lineY(chart.rows - 1) - lineY(0)) / Math.max(1, chart.rows - 1), 17)
  for (let line = 0; line < chart.rows; line++) {
    const row = lineToRow(chart, line)
    const isCurrent = !finished && row === current.row
    const y = lineY(line)
    if (y < AXES.top + 6 || y > size.height - 6) continue
    if (!isCurrent && (row % lineStep !== 0 || (!finished && Math.abs(y - currentY) < 17))) continue
    ctx.fillStyle = isCurrent ? colours.coral : colours.muted
    ctx.fillText(`${row} ${rowDirection(chart, row) === 'rtl' ? '←' : '→'}`, right + 8, y)
  }
  ctx.restore()
}
