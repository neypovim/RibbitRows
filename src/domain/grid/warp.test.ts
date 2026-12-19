import { expect, it } from 'vitest'
import type { Quad } from '../types'
import { gridTransform } from './mapping'
import { warp } from './warp'

it('straightens a tilted grid', () => {
  // A 40 x 40 image whose left half of the tilted grid is red and right half blue.
  const size = { width: 40, height: 40 }
  const crop: Quad = [{ x: 0.2, y: 0.1 }, { x: 0.9, y: 0.2 }, { x: 0.8, y: 0.9 }, { x: 0.1, y: 0.8 }]
  const grid = gridTransform(crop, size)
  const data = new Uint8ClampedArray(40 * 40 * 4)
  for (let y = 0; y < 40; y++)
    for (let x = 0; x < 40; x++) {
      const { u, v } = grid.toGrid({ x: x + 0.5, y: y + 0.5 })
      const inside = u > -0.1 && u < 1.1 && v > -0.1 && v < 1.1
      data.set(!inside ? [255, 255, 255, 255] : u < 0.5 ? [200, 0, 0, 255] : [0, 0, 200, 255], (y * 40 + x) * 4)
    }
  const out = warp({ data, ...size }, 20, 20, grid.toImage)
  const pixel = (x: number, y: number) => [...out.data.slice((y * 20 + x) * 4, (y * 20 + x) * 4 + 4)]
  for (const y of [0, 10, 19]) {
    for (const x of [0, 7]) expect(pixel(x, y)).toEqual([200, 0, 0, 255])
    for (const x of [12, 19]) expect(pixel(x, y)).toEqual([0, 0, 200, 255])
  }
})
