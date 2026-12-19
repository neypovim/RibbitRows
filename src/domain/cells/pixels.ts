import type { ChartCells } from '../types'

export type Rgb = [number, number, number]

/** Reads a color like #9bd36a. */
export function hexToRgb(hex: string): Rgb {
  const n = parseInt(hex.slice(1), 16)
  return [n >> 16, (n >> 8) & 255, n & 255]
}

/** One RGBA pixel per cell. Entries without a color look like empty cells. */
export function cellPixels({ palette, data }: Pick<ChartCells, 'palette' | 'data'>, empty: string): Uint8ClampedArray<ArrayBuffer> {
  const colours = [empty, ...palette.map((e) => e.color ?? empty)].map(hexToRgb)
  const pixels = new Uint8ClampedArray(data.length * 4)
  data.forEach((n, i) => pixels.set([...colours[n]!, 255], i * 4))
  return pixels
}
