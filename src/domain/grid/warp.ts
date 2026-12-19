import type { Point } from '../types'

/** RGBA pixels, like ImageData. */
export interface Pixels {
  data: Uint8ClampedArray<ArrayBuffer>
  width: number
  height: number
}

/** Builds an image by looking up each of its pixels in the source, blending the four nearest. */
export function warp(source: Pixels, width: number, height: number, toSource: (u: number, v: number) => Point): Pixels {
  const data = new Uint8ClampedArray(width * height * 4)
  const clamp = (n: number, max: number) => Math.min(Math.max(n, 0), max)
  for (let y = 0, i = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const p = toSource((x + 0.5) / width, (y + 0.5) / height)
      const sx = clamp(p.x - 0.5, source.width - 1)
      const sy = clamp(p.y - 0.5, source.height - 1)
      const x0 = Math.floor(sx)
      const y0 = Math.floor(sy)
      const fx = sx - x0
      const fy = sy - y0
      const right = x0 + 1 < source.width ? 4 : 0
      const down = y0 + 1 < source.height ? source.width * 4 : 0
      const at = (y0 * source.width + x0) * 4
      for (let c = 0; c < 4; c++, i++) {
        const a = at + c
        const top = source.data[a]! * (1 - fx) + source.data[a + right]! * fx
        const bottom = source.data[a + down]! * (1 - fx) + source.data[a + down + right]! * fx
        data[i] = top * (1 - fy) + bottom * fy
      }
    }
  return { data, width, height }
}
