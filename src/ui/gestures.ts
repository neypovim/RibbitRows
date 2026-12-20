import type { Point } from '../domain/types'

export interface GestureHandlers {
  onTap(p: Point): void
  onPan(dx: number, dy: number): void
  onPinch(anchor: Point, ratio: number): void
  /** Return true to take over the drag, for example on a crop handle. */
  onGrab?(p: Point, touch: boolean): boolean
  onGrabMove?(p: Point): void
  onGrabEnd?(): void
  /** The drag was interrupted, by a second finger or by the system. Without this, it ends normally. */
  onGrabCancel?(): void
}

const LONG_PRESS = 600

/** Turns pointer events into taps, drags and pinches. A finger wobbles more than a mouse. */
export class Gestures {
  private pointers = new Map<number, Point>()
  private start: { p: Point; time: number; threshold: number } | null = null
  private mode: 'idle' | 'pending' | 'pan' | 'grab' | 'pinch' = 'idle'

  constructor(private handlers: GestureHandlers) {}

  down(id: number, p: Point, time: number, touch: boolean): void {
    if (this.pointers.size >= 2) return
    this.pointers.set(id, p)
    if (this.pointers.size === 2) {
      if (this.mode === 'grab') this.interrupt()
      this.mode = 'pinch'
      return
    }
    this.start = { p, time, threshold: touch ? 10 : 4 }
    this.mode = this.handlers.onGrab?.(p, touch) ? 'grab' : 'pending'
  }

  move(id: number, p: Point): void {
    const previous = this.pointers.get(id)
    if (!previous || !this.start) return

    if (this.mode === 'pinch') {
      const before = this.pinch()
      this.pointers.set(id, p)
      const after = this.pinch()
      this.handlers.onPan(after.centre.x - before.centre.x, after.centre.y - before.centre.y)
      if (before.distance > 0 && after.distance > 0) this.handlers.onPinch(after.centre, after.distance / before.distance)
      return
    }

    if (this.mode === 'pending') {
      // The stored position stays at the start, so the first pan step catches up.
      if (Math.hypot(p.x - this.start.p.x, p.y - this.start.p.y) < this.start.threshold) return
      this.mode = 'pan'
    }
    this.pointers.set(id, p)
    if (this.mode === 'pan') this.handlers.onPan(p.x - previous.x, p.y - previous.y)
    if (this.mode === 'grab') this.handlers.onGrabMove?.(p)
  }

  up(id: number, time: number): void {
    if (!this.pointers.delete(id)) return
    if (this.mode === 'pending' && this.start && time - this.start.time < LONG_PRESS) this.handlers.onTap(this.start.p)
    if (this.mode === 'grab') this.handlers.onGrabEnd?.()
    // Lifting one finger of a pinch continues as a pan, never as a tap.
    this.mode = this.pointers.size > 0 ? 'pan' : 'idle'
  }

  cancel(id: number): void {
    if (!this.pointers.delete(id)) return
    if (this.mode === 'grab') this.interrupt()
    this.mode = this.pointers.size > 0 ? 'pan' : 'idle'
  }

  private interrupt(): void {
    if (this.handlers.onGrabCancel) this.handlers.onGrabCancel()
    else this.handlers.onGrabEnd?.()
  }

  private pinch(): { centre: Point; distance: number } {
    const [a, b] = [...this.pointers.values()] as [Point, Point]
    return { centre: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, distance: Math.hypot(a.x - b.x, a.y - b.y) }
  }
}
