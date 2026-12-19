import type { Size } from '../grid/mapping'
import type { Point } from '../types'

export const DOCKS = ['top', 'bottom', 'left', 'right'] as const
export type Dock = (typeof DOCKS)[number]

/**
 * The edge of the area nearest to the centre of the panel. Distances are fractions of the width or
 * height: in pixels, the sides of a tall phone would nearly always be nearer than its top and bottom.
 */
export function nearestDock(centre: Point, area: Size): Dock {
  const x = centre.x / area.width
  const y = centre.y / area.height
  const distance: Record<Dock, number> = { top: y, bottom: 1 - y, left: x, right: 1 - x }
  return DOCKS.reduce((best, dock) => (distance[dock] < distance[best] ? dock : best))
}
