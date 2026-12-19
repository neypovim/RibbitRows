export const KINDS = ['rectangle', 'tube', 'trapezoid'] as const

/** All sizes are in centimetres. */
export interface Shape {
  /** A tube is knitted in the round. A tapered tube, like a sleeve, is a trapezoid. */
  kind: (typeof KINDS)[number]
  /** At the cast-on edge. For a tube, the way around it. */
  width: number
  /** The width at the other end. Only for a trapezoid, and 0 for a point. */
  top: number
  height: number
}

/** Stitches and rows in 10 cm. */
export interface Gauge {
  stitches: number
  rows: number
}

export interface Measures {
  /** cm2 */
  area: number
  castOn: number
  rows: number
  /** All stitches of the piece. Not rounded, because it is only used to calculate further. */
  stitches: number
}

/** Stitches in 1 cm2 = stitches per cm x rows per cm. */
export const density = ({ stitches, rows }: Gauge): number => (stitches / 10) * (rows / 10)

/** Rectangle and tube: width x height. Trapezoid: the average of both widths x height. */
export const area = ({ kind, width, top, height }: Shape): number => (kind === 'trapezoid' ? (width + top) / 2 : width) * height

/**
 * One piece, with the gauge of its own stitch pattern:
 *   cast on = width x stitches per cm
 *   rows    = height x rows per cm
 *   stitches = area x stitches per cm2
 */
export function measure(shape: Shape, gauge: Gauge): Measures {
  return {
    area: area(shape),
    castOn: Math.round((shape.width * gauge.stitches) / 10),
    rows: Math.round((shape.height * gauge.rows) / 10),
    stitches: area(shape) * density(gauge),
  }
}
