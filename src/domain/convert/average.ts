import type { Pixels } from '../grid/warp'
import { LINEAR, toByte } from './lab'

/** The picture reduced to one color per cell. */
export interface Averaged {
  stitches: number
  rows: number
  /** Three bytes per cell. */
  rgb: Uint8Array
  /** 1 for cells that are mostly transparent. */
  clear: Uint8Array
}

/** For each cell along one side: the pixels it covers, and how much of each. */
export function spans(cells: number, pixels: number): { at: number; weight: number }[][] {
  return Array.from({ length: cells }, (_, i) => {
    const from = (i * pixels) / cells
    const to = ((i + 1) * pixels) / cells
    const covered = []
    for (let at = Math.floor(from); at < Math.min(pixels, Math.ceil(to)); at++) {
      const weight = Math.min(to, at + 1) - Math.max(from, at)
      if (weight > 1e-9) covered.push({ at, weight })
    }
    return covered
  })
}

/** Averages the area of every cell. Light is averaged, not bytes, so fine patterns do not turn darker. */
export function averageCells({ data, width, height }: Pixels, stitches: number, rows: number): Averaged {
  const rgb = new Uint8Array(rows * stitches * 3)
  const clear = new Uint8Array(rows * stitches)
  const columns = spans(stitches, width)
  spans(rows, height).forEach((lines, row) => {
    columns.forEach((pixels, column) => {
      let r = 0
      let g = 0
      let b = 0
      let opaque = 0
      let total = 0
      for (const line of lines)
        for (const pixel of pixels) {
          const i = (line.at * width + pixel.at) * 4
          const weight = line.weight * pixel.weight
          const alpha = (weight * data[i + 3]!) / 255
          r += LINEAR[data[i]!]! * alpha
          g += LINEAR[data[i + 1]!]! * alpha
          b += LINEAR[data[i + 2]!]! * alpha
          opaque += alpha
          total += weight
        }
      const cell = row * stitches + column
      if (opaque < total / 2) clear[cell] = 1
      else rgb.set([toByte(r / opaque), toByte(g / opaque), toByte(b / opaque)], cell * 3)
    })
  })
  return { stitches, rows, rgb, clear }
}
