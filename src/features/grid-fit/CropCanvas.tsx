import type { Ref } from 'react'
import { cropRect, gridTransform, type Size, type View } from '../../domain/grid/mapping'
import { CORNERS, EDGES, isEdge, moveHandle, pointOnHandle, visibleSpan, type Handle } from '../../domain/grid/quad'
import type { GridLayout, Point, Quad } from '../../domain/types'
import { imagePicture } from '../../ui/picture'
import { ZoomCanvas, type Drag, type ZoomCanvasHandle } from '../../ui/ZoomCanvas'

/** What the magnifier is centred on; `t` is the position along an edge. */
export interface LoupeTarget {
  handle: Handle
  t: number
}

export interface GridOverlayProps {
  bitmap: ImageBitmap
  crop: Quad
  rows: number
  stitches: number
  firstRowEdge: GridLayout['firstRowEdge']
  stitchNumberingSide: GridLayout['stitchNumberingSide']
  onChange: (crop: Quad) => void
}

interface Props extends GridOverlayProps {
  ref?: Ref<ZoomCanvasHandle>
  label: string
  free: boolean
  visible: boolean
  opacity: number
  loupe: LoupeTarget | null
  onLoupe: (target: LoupeTarget | null) => void
}

const GRAB_DISTANCE = 32
const CORNER_RADIUS = 12
const BAR = { length: 36, width: 10 }
const LOUPE_RADIUS = 68
const LINE = '#0084e8'
const HANDLE = '#0057d9'

export function CropCanvas(props: Props) {
  const { ref, bitmap, crop, rows, stitches, firstRowEdge, stitchNumberingSide, label, free, visible, opacity, loupe, onLoupe, onChange } = props
  const grid = gridTransform(crop, bitmap)

  const toScreen = (p: Point, v: View): Point => ({ x: p.x * v.scale + v.x, y: p.y * v.scale + v.y })
  const handlePoint = (handle: Handle, t: number): Point => {
    const p = pointOnHandle(crop, handle, t)
    return { x: p.x * bitmap.width, y: p.y * bitmap.height }
  }

  /** Edge handles sit in the middle of the visible part of their edge, so they stay reachable when zoomed in. */
  const handles = (v: View, size: Size): { handle: Handle; t: number; at: Point }[] => {
    const corners = CORNERS.map((handle) => ({ handle, t: 0, at: toScreen(handlePoint(handle, 0), v) }))
    const edges = EDGES.flatMap((handle) => {
      const a = toScreen(handlePoint(handle, 0), v)
      const b = toScreen(handlePoint(handle, 1), v)
      const span = visibleSpan(a, b, size)
      if (!span || (span[1] - span[0]) * Math.hypot(b.x - a.x, b.y - a.y) < 80) return []
      const t = (span[0] + span[1]) / 2
      return [{ handle, t, at: toScreen(handlePoint(handle, t), v) }]
    })
    return [...corners, ...edges]
  }

  const drawLines = (ctx: CanvasRenderingContext2D, v: View) => {
    const area = cropRect(crop, bitmap)
    const line = (from: Point, to: Point) => {
      const a = toScreen(from, v)
      const b = toScreen(to, v)
      ctx.moveTo(a.x, a.y)
      ctx.lineTo(b.x, b.y)
    }
    // Lines are numbered from row 1 and stitch 1, so every tenth one matches the chart's own.
    // Where they would be too dense to read, some are skipped.
    const lines = (count: number, length: number, fromEnd: boolean, draw: (at: number) => void) => {
      const step = [1, 5, 10, 50, 100].find((s) => (length * v.scale * s) / count >= 6) ?? count
      for (const tens of [false, true]) {
        ctx.beginPath()
        for (let i = step; i < count; i += step) if ((i % 10 === 0) === tens) draw((fromEnd ? count - i : i) / count)
        ctx.lineWidth = tens ? 2 : 1
        ctx.stroke()
      }
    }
    ctx.save()
    ctx.globalAlpha = opacity
    ctx.strokeStyle = LINE
    if (stitches > 0) lines(stitches, area.width, stitchNumberingSide === 'right', (u) => line(grid.toImage(u, 0), grid.toImage(u, 1)))
    if (rows > 0) lines(rows, area.height, firstRowEdge === 'bottom', (w) => line(grid.toImage(0, w), grid.toImage(1, w)))
    ctx.beginPath()
    for (const edge of EDGES) line(handlePoint(edge, 0), handlePoint(edge, 1))
    ctx.strokeStyle = HANDLE
    ctx.lineWidth = 2
    ctx.stroke()
    ctx.restore()
  }

  const drawHandles = (ctx: CanvasRenderingContext2D, v: View, size: Size) => {
    ctx.strokeStyle = HANDLE
    ctx.lineWidth = 2
    for (const { handle, at } of handles(v, size)) {
      ctx.beginPath()
      if (isEdge(handle)) {
        const upright = handle === 'left' || handle === 'right'
        const width = upright ? BAR.width : BAR.length
        const height = upright ? BAR.length : BAR.width
        ctx.roundRect(at.x - width / 2, at.y - height / 2, width, height, 5)
      } else {
        ctx.arc(at.x, at.y, CORNER_RADIUS, 0, Math.PI * 2)
      }
      ctx.fillStyle = '#ffffffa0'
      ctx.fill()
      ctx.stroke()
    }
  }

  const drawLoupe = (ctx: CanvasRenderingContext2D, v: View, size: Size, target: LoupeTarget) => {
    const point = handlePoint(target.handle, target.t)
    const at = toScreen(point, v)
    // In the opposite corner of the screen, so the finger never covers it.
    const margin = LOUPE_RADIUS + 8
    const cx = at.x < size.width / 2 ? size.width - margin : margin
    const cy = at.y < size.height / 2 ? size.height - margin : margin
    const area = cropRect(crop, bitmap)
    const cell = Math.min(area.width / (stitches || 50), area.height / (rows || 50))
    const scale = Math.min(Math.max(v.scale * 2.5, 30 / cell), Math.max(16, v.scale))
    const zoomed: View = { scale, x: cx - point.x * scale, y: cy - point.y * scale }

    ctx.save()
    ctx.beginPath()
    ctx.arc(cx, cy, LOUPE_RADIUS, 0, Math.PI * 2)
    ctx.fillStyle = '#cfd6cc'
    ctx.fill()
    ctx.save()
    ctx.clip()
    ctx.imageSmoothingEnabled = false
    ctx.drawImage(bitmap, zoomed.x, zoomed.y, bitmap.width * scale, bitmap.height * scale)
    drawLines(ctx, zoomed)
    ctx.restore()
    // Drawing the lines replaced the circle as the current path.
    ctx.beginPath()
    ctx.arc(cx, cy, LOUPE_RADIUS, 0, Math.PI * 2)
    ctx.strokeStyle = '#fff'
    ctx.lineWidth = 6
    ctx.stroke()
    ctx.strokeStyle = HANDLE
    ctx.lineWidth = 2
    ctx.stroke()
    ctx.restore()
  }

  const draw = (ctx: CanvasRenderingContext2D, v: View, size: Size) => {
    // The bitmap is closed when the image is being replaced.
    if (!visible || bitmap.width === 0) return
    drawLines(ctx, v)
    drawHandles(ctx, v, size)
    if (loupe) drawLoupe(ctx, v, size, loupe)
  }

  const onGrab = (screen: Point, v: View, size: Size): Drag | null => {
    if (!visible) return null
    const nearest = handles(v, size)
      .map((h) => ({ ...h, distance: Math.hypot(h.at.x - screen.x, h.at.y - screen.y) }))
      .sort((a, b) => a.distance - b.distance)[0]
    if (!nearest || nearest.distance > GRAB_DISTANCE) return null
    const { handle, t } = nearest
    const start = { x: (screen.x - v.x) / v.scale, y: (screen.y - v.y) / v.scale }
    onLoupe({ handle, t })
    return {
      // Measured from where the drag began, so the handle does not jump and errors do not add up.
      move: (image) => {
        const by = { x: (image.x - start.x) / bitmap.width, y: (image.y - start.y) / bitmap.height }
        const moved = moveHandle(crop, handle, by, free)
        if (moved) onChange(moved)
      },
      end: () => onLoupe(null),
    }
  }

  return <ZoomCanvas ref={ref} picture={imagePicture(bitmap)} label={label} draw={draw} onGrab={onGrab} />
}
