import type { Point } from '../../domain/types'
import type { Drag } from '../../ui/ZoomCanvas'

/** How far a finger may slip, in screen pixels, and still mean one cell. */
export const SLIP = 10
/** Cells smaller than this on the screen cannot be hit with a finger. */
export const MIN_CELL = 12
/** How large they are after zooming in to them. */
export const COMFORTABLE_CELL = 28

interface Touch {
  /** In pixels of the picture, like all points here. */
  start: Point
  /** Screen pixels per pixel of the picture. */
  scale: number
  /** The shorter side of a cell, in screen pixels. */
  cell: number
  /** A finger or a pen. A mouse is exact. */
  touch: boolean
}

interface Actions {
  begin(p: Point): void
  move(p: Point): void
  /** Gets the last point that counted. */
  end(p: Point): void
  cancel(): void
  /** A tap where the cells are too small. Nothing was painted. */
  tooSmall(p: Point): void
}

/** Painting with one finger: a tap is one cell even if the finger slips, and a longer movement is a line. */
export function paintDrag({ start, scale, cell, touch }: Touch, actions: Actions): Drag {
  let last = start
  let slipped = !touch
  let painting = !touch || cell >= MIN_CELL
  if (painting) actions.begin(start)
  return {
    move(p) {
      if (!slipped && Math.hypot(p.x - start.x, p.y - start.y) * scale < SLIP) return
      slipped = true
      if (!painting) actions.begin(start)
      painting = true
      last = p
      actions.move(p)
    },
    end() {
      if (painting) actions.end(last)
      else actions.tooSmall(start)
    },
    cancel() {
      if (painting) actions.cancel()
    },
  }
}
