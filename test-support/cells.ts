import { encodePng } from './chart'

/** A frog drawn by formula, as a chart made of cells. */
export const FROG = { stitches: 36, rows: 44, cellRatio: 1.4 }

const COLOURS = { lime: '#9bd36a', green: '#2f6b3c', ink: '#1d2a1f', cream: '#f4faea', coral: '#ff8a5c' }
export const FROG_PALETTE = Object.entries(COLOURS).map(([name, color]) => ({ id: name, name, color }))

/** 0 is empty, n is the nth color. */
export function frogCell(column: number, line: number): number {
  const x = Math.abs((column + 0.5) * FROG.cellRatio - (FROG.stitches * FROG.cellRatio) / 2)
  const y = line + 0.5
  const within = (cx: number, cy: number, rx: number, ry = rx) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1
  if (y > 38) return (column + line) % 4 < 2 ? 2 : 1
  if (within(11, 10, 2.6)) return 3
  if (within(11, 10, 5)) return 4
  if (within(15, 24, 2.6)) return 5
  if (within(0, 22, 11, 8) && !within(0, 20.5, 12, 8)) return 2
  if (within(11, 10, 7.5) || within(0, 22, 21, 13)) return 1
  return 0
}

export const frogData = () =>
  Array.from({ length: FROG.rows * FROG.stitches }, (_, i) => frogCell(i % FROG.stitches, Math.floor(i / FROG.stitches)))

/** The frog as a picture on white, with 14 x 10 pixels per cell. */
export const frogPng = () =>
  encodePng(FROG.stitches * 14, FROG.rows * 10, (x, y) => {
    const n = frogCell(Math.floor(x / 14), Math.floor(y / 10))
    return n === 0 ? 0xffffff : parseInt(FROG_PALETTE[n - 1]!.color.slice(1), 16)
  })
