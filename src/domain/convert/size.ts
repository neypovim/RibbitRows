import type { Size } from '../grid/mapping'
import { MAX_CELLS, MAX_CELLS_SIDE, MAX_RATIO, MIN_RATIO, type Craft } from '../types'

export const MIN_CELLS_SIDE = 10
const START_STITCHES = 60

/** Width of a cell divided by its height. Knitted stitches are wider than they are tall. */
export const defaultRatio = (craft: Craft) => (craft === 'knitting' ? 1.4 : 1)

/** The ratio that matches a swatch, or null if it is not usable. */
export function gaugeRatio(stitchesPer10: number, rowsPer10: number): number | null {
  const ratio = rowsPer10 / stitchesPer10
  return stitchesPer10 > 0 && rowsPer10 > 0 && ratio >= MIN_RATIO && ratio <= MAX_RATIO ? ratio : null
}

export const fitsLimits = (stitches: number, rows: number) =>
  [stitches, rows].every((n) => Number.isInteger(n) && n >= MIN_CELLS_SIDE && n <= MAX_CELLS_SIDE) && stitches * rows <= MAX_CELLS

/** The number of rows that keeps the proportions of the picture. */
export const rowsFor = (stitches: number, picture: Size, ratio: number) => Math.round((stitches * ratio * picture.height) / picture.width)
export const stitchesFor = (rows: number, picture: Size, ratio: number) => Math.round((rows * picture.width) / picture.height / ratio)

/** A grid to start with. Very long pictures do not fit the limits in their own proportions: `keeps` is false. */
export function startSize(picture: Size, ratio: number): { stitches: number; rows: number; keeps: boolean } {
  let best: number | null = null
  for (let stitches = MIN_CELLS_SIDE; stitches <= MAX_CELLS_SIDE; stitches++)
    if (fitsLimits(stitches, rowsFor(stitches, picture, ratio)) && (best === null || Math.abs(stitches - START_STITCHES) < Math.abs(best - START_STITCHES)))
      best = stitches
  if (best !== null) return { stitches: best, rows: rowsFor(best, picture, ratio), keeps: true }
  const wide = picture.width > picture.height
  return { stitches: wide ? MAX_CELLS_SIDE : MIN_CELLS_SIDE, rows: wide ? MIN_CELLS_SIDE : MAX_CELLS_SIDE, keeps: false }
}
