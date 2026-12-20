import { useEffect, useImperativeHandle, useLayoutEffect, useRef, type Ref } from 'react'
import { screenToImage, zoomAt, type Size, type View } from '../domain/grid/mapping'
import type { Point } from '../domain/types'
import { Gestures } from './gestures'
import type { Picture } from './picture'

export interface ZoomCanvasHandle {
  zoomBy(ratio: number): void
  fit(): void
  /** Centres an image point, zooming in if the scale is below `minScale`. */
  centre(p: Point, minScale?: number): void
  /** Centres an image point only if it is outside the comfortable part of the screen. */
  reveal(p: Point): void
  /** Reveals the point to start at once the canvas has got its new size. */
  revealAfterResize(): void
  /** Needed only if the picture has changed by itself. */
  redraw(): void
}

export interface Drag {
  move(image: Point): void
  end(): void
  /** A second finger landed, or the system took over. Ends the drag if not set. */
  cancel?(): void
}

export interface Insets {
  top: number
  right: number
}
const NO_INSETS: Insets = { top: 0, right: 0 }

interface Props {
  ref?: Ref<ZoomCanvasHandle>
  picture: Picture
  label: string
  /** Draws over the picture, in screen pixels. */
  draw: (ctx: CanvasRenderingContext2D, view: View, size: Size) => void
  /** Strips covered by labels. Taps there are ignored, and fitting avoids them. */
  insets?: Insets
  /** Height of a strip that lies over the picture now, right below the top inset. */
  strip?: number
  /** Height to keep free for such a strip, so that the picture does not have to move when it appears. */
  reserve?: number
  /** Where to start. Shows the whole image if not set. */
  start?: { point: Point; minScale: number }
  onTap?: (image: Point) => void
  /** Starts a drag if something draggable is under the pointer. */
  onGrab?: (screen: Point, view: View, size: Size, touch: boolean) => Drag | null
}

const PADDING = 20

function fitView(size: Size, image: Size, { top, right }: Insets): View {
  const width = size.width - right
  const height = size.height - top
  const scale = Math.max(0.001, Math.min((width - 2 * PADDING) / image.width, (height - 2 * PADDING) / image.height))
  return { scale, x: (width - image.width * scale) / 2, y: top + (height - image.height * scale) / 2 }
}

export function ZoomCanvas({ ref, picture, label, draw, insets = NO_INSETS, strip = 0, reserve = 0, start, onTap, onGrab }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const size = useRef<Size>({ width: 0, height: 0 })
  const view = useRef<View | null>(null)
  const frame = useRef(0)
  const revealNext = useRef(false)
  const latest = useRef({ picture, draw, insets, strip, reserve, start, onTap, onGrab })

  const render = () => {
    frame.current = 0
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    const v = view.current
    if (!canvas || !ctx || !v) return
    const ratio = canvas.width / size.current.width
    const { picture: image, draw: overlay } = latest.current
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
    ctx.clearRect(0, 0, size.current.width, size.current.height)
    image.draw(ctx, v, size.current, ratio)
    overlay(ctx, v, size.current)
  }
  const schedule = () => {
    if (!frame.current) frame.current = requestAnimationFrame(render)
  }

  /** Shows the whole picture in the part that nothing covers. */
  const fitted = () => {
    const { picture: image, insets: { top, right }, strip: covered } = latest.current
    return fitView(size.current, image, { top: top + covered, right })
  }
  /** Where a centred point goes: lower down if a strip is there, or may appear. */
  const middle = () => {
    const { insets: { top }, strip: covered, reserve: kept } = latest.current
    const free = Math.max(covered, kept)
    return (size.current.height + (free && top + free)) / 2
  }

  /** Limits zoom, and keeps part of the image in the middle of the screen. */
  const setView = (next: View) => {
    const { width, height } = size.current
    const image = latest.current.picture
    const min = fitted().scale * 0.8
    const scale = Math.min(Math.max(next.scale, min), Math.max(8, min))
    const v = scale === next.scale ? next : zoomAt(next, { x: width / 2, y: height / 2 }, scale)
    view.current = {
      scale,
      x: Math.min(width / 2, Math.max(width / 2 - image.width * scale, v.x)),
      y: Math.min(middle(), Math.max(height / 2 - image.height * scale, v.y)),
    }
    schedule()
  }
  const zoom = (anchor: Point, ratio: number) => {
    const v = view.current
    if (!v) return
    const min = fitted().scale * 0.8
    setView(zoomAt(v, anchor, Math.min(Math.max(v.scale * ratio, min), Math.max(8, min))))
  }
  const centre = (p: Point, minScale = 0) => {
    if (!view.current) return
    const scale = Math.max(view.current.scale, minScale)
    setView({ scale, x: size.current.width / 2 - p.x * scale, y: middle() - p.y * scale })
  }

  const reveal = (p: Point) => {
    const v = view.current
    if (!v) return
    const x = (p.x * v.scale + v.x) / size.current.width
    const y = (p.y * v.scale + v.y) / size.current.height
    const right = latest.current.insets.right / size.current.width
    const top = latest.current.insets.top / size.current.height
    const covered = Math.max(latest.current.strip, latest.current.reserve) / size.current.height
    if (x < 0.08 || x > 0.92 - right || y < 0.1 + top || y > 0.9) centre(p)
    // Only the strip is in the way, so the columns stay where they are.
    else if (y < 0.1 + top + covered) setView({ ...v, y: middle() - p.y * v.scale })
  }

  useLayoutEffect(() => {
    latest.current = { picture, draw, insets, strip, reserve, start, onTap, onGrab }
    schedule()
  })

  useImperativeHandle(ref, () => ({
    zoomBy: (ratio) => zoom({ x: size.current.width / 2, y: size.current.height / 2 }, ratio),
    fit: () => {
      if (view.current) setView(fitted())
    },
    centre,
    redraw: schedule,
    reveal,
    revealAfterResize: () => {
      revealNext.current = true
    },
  }))

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    const observer = new ResizeObserver(() => {
      const { clientWidth: width, clientHeight: height } = canvas
      if (!width || !height) return
      const old = size.current
      const ratio = window.devicePixelRatio || 1
      size.current = { width, height }
      canvas.width = Math.round(width * ratio)
      canvas.height = Math.round(height * ratio)
      const v = view.current
      if (v) {
        setView({ ...v, x: v.x + (width - old.width) / 2, y: v.y + (height - old.height) / 2 })
        const from = latest.current.start
        if (revealNext.current && from) reveal(from.point)
        revealNext.current = false
      } else {
        view.current = fitted()
        const from = latest.current.start
        if (from) centre(from.point, from.minScale)
      }
      // Resizing clears the canvas, so draw now instead of showing an empty frame.
      render()
    })
    observer.observe(canvas)

    let drag: Drag | null = null
    const gestures = new Gestures({
      onTap: (p) => {
        const { insets: covered, onTap: tap } = latest.current
        if (!view.current || p.y < covered.top || p.x > size.current.width - covered.right) return
        tap?.(screenToImage(p, view.current))
      },
      onPan: (dx, dy) => view.current && setView({ ...view.current, x: view.current.x + dx, y: view.current.y + dy }),
      onPinch: zoom,
      onGrab: (p, touch) => {
        drag = view.current ? (latest.current.onGrab?.(p, view.current, size.current, touch) ?? null) : null
        return drag !== null
      },
      onGrabMove: (p) => view.current && drag?.move(screenToImage(p, view.current)),
      onGrabEnd: () => {
        drag?.end()
        drag = null
      },
      onGrabCancel: () => {
        if (drag?.cancel) drag.cancel()
        else drag?.end()
        drag = null
      },
    })
    const at = (e: MouseEvent): Point => {
      const box = canvas.getBoundingClientRect()
      return { x: e.clientX - box.left, y: e.clientY - box.top }
    }
    const down = (e: PointerEvent) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return
      canvas.setPointerCapture(e.pointerId)
      gestures.down(e.pointerId, at(e), e.timeStamp, e.pointerType !== 'mouse')
    }
    const move = (e: PointerEvent) => gestures.move(e.pointerId, at(e))
    const up = (e: PointerEvent) => gestures.up(e.pointerId, e.timeStamp)
    const cancel = (e: PointerEvent) => gestures.cancel(e.pointerId)
    const wheel = (e: WheelEvent) => {
      e.preventDefault()
      zoom(at(e), Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.002)))
    }
    // Otherwise a quick pan counts as a fling, and the browser drops the next tap to stop it.
    const prevent = (e: TouchEvent) => e.preventDefault()
    canvas.addEventListener('touchmove', prevent, { passive: false })
    canvas.addEventListener('pointerdown', down)
    canvas.addEventListener('pointermove', move)
    canvas.addEventListener('pointerup', up)
    canvas.addEventListener('pointercancel', cancel)
    // React registers wheel listeners as passive, which would not stop the page from scrolling.
    canvas.addEventListener('wheel', wheel, { passive: false })
    return () => {
      observer.disconnect()
      cancelAnimationFrame(frame.current)
      frame.current = 0
      canvas.removeEventListener('touchmove', prevent)
      canvas.removeEventListener('pointerdown', down)
      canvas.removeEventListener('pointermove', move)
      canvas.removeEventListener('pointerup', up)
      canvas.removeEventListener('pointercancel', cancel)
      canvas.removeEventListener('wheel', wheel)
    }
    // Everything else is read through refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return <canvas ref={canvasRef} className="zoom-canvas" role="img" aria-label={label} />
}
