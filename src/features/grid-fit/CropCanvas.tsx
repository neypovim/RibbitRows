import { cropRect, rectToQuad, type View } from '../../domain/grid/mapping'
import type { GridLayout, Point, Quad } from '../../domain/types'
import { ZoomCanvas } from '../../ui/ZoomCanvas'

interface Props {
  bitmap: ImageBitmap
  crop: Quad
  rows: number
  stitches: number
  firstRowEdge: GridLayout['firstRowEdge']
  stitchNumberingSide: GridLayout['stitchNumberingSide']
  label: string
  onChange: (crop: Quad) => void
}

const HANDLE = 12
const GRAB_DISTANCE = 32
const MIN_CROP = 0.01
const clamp = (v: number, min: number, max: number) => Math.min(Math.max(v, min), max)

/** Stage 1 crops are rectangles: a corner is dragged against the opposite one. */
function moveCorner(crop: Quad, corner: number, to: Point): Quad {
  const fixed = crop[(corner + 2) % 4]!
  const isLeft = corner === 0 || corner === 3
  const isTop = corner < 2
  const x = isLeft ? clamp(to.x, 0, fixed.x - MIN_CROP) : clamp(to.x, fixed.x + MIN_CROP, 1)
  const y = isTop ? clamp(to.y, 0, fixed.y - MIN_CROP) : clamp(to.y, fixed.y + MIN_CROP, 1)
  return rectToQuad({
    x: Math.min(x, fixed.x),
    y: Math.min(y, fixed.y),
    width: Math.abs(x - fixed.x),
    height: Math.abs(y - fixed.y),
  })
}

export function CropCanvas({ bitmap, crop, rows, stitches, firstRowEdge, stitchNumberingSide, label, onChange }: Props) {
  const toScreen = (p: Point, v: View): Point => ({
    x: p.x * bitmap.width * v.scale + v.x,
    y: p.y * bitmap.height * v.scale + v.y,
  })

  const draw = (ctx: CanvasRenderingContext2D, v: View) => {
    const r = cropRect(crop, bitmap)
    const x = r.x * v.scale + v.x
    const y = r.y * v.scale + v.y
    const width = r.width * v.scale
    const height = r.height * v.scale

    // Dense lines are skipped. Counting from 1 makes the rest match the chart's own 10-lines.
    const lines = (count: number, length: number, fromEnd: boolean, line: (at: number) => void) => {
      const step = [1, 5, 10, 50, 100].find((s) => (length / count) * s >= 6) ?? count
      for (let i = step; i < count; i += step) line((length * (fromEnd ? count - i : i)) / count)
    }
    ctx.beginPath()
    if (stitches > 0) lines(stitches, width, stitchNumberingSide === 'right', (at) => { ctx.moveTo(x + at, y); ctx.lineTo(x + at, y + height) })
    if (rows > 0) lines(rows, height, firstRowEdge === 'bottom', (at) => { ctx.moveTo(x, y + at); ctx.lineTo(x + width, y + at) })
    ctx.strokeStyle = '#00a2ffaa'
    ctx.lineWidth = 1
    ctx.stroke()

    ctx.strokeStyle = '#0057d9'
    ctx.lineWidth = 2
    ctx.strokeRect(x, y, width, height)
    for (const corner of crop) {
      const p = toScreen(corner, v)
      ctx.beginPath()
      ctx.arc(p.x, p.y, HANDLE, 0, Math.PI * 2)
      ctx.fillStyle = '#ffffff99'
      ctx.fill()
      ctx.stroke()
    }
  }

  const onGrab = (screen: Point, v: View) => {
    const distances = crop.map((c) => {
      const p = toScreen(c, v)
      return Math.hypot(p.x - screen.x, p.y - screen.y)
    })
    const nearest = Math.min(...distances)
    if (nearest > GRAB_DISTANCE) return null
    const corner = distances.indexOf(nearest)
    // Keeps the distance between finger and corner, so the corner does not jump on touch.
    const from = toScreen(crop[corner]!, v)
    const dx = (from.x - screen.x) / v.scale
    const dy = (from.y - screen.y) / v.scale
    return (image: Point) =>
      onChange(moveCorner(crop, corner, { x: (image.x + dx) / bitmap.width, y: (image.y + dy) / bitmap.height }))
  }

  return <ZoomCanvas bitmap={bitmap} label={label} draw={draw} onGrab={onGrab} />
}
