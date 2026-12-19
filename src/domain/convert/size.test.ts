import { expect, it } from 'vitest'
import { fitsLimits, gaugeRatio, rowsFor, startSize, stitchesFor } from './size'

it('keeps the proportions of the picture with cells of any shape', () => {
  const picture = { width: 800, height: 600 }
  expect(rowsFor(100, picture, 1)).toBe(75)
  // Knitted stitches are 1.4 times wider, so more rows are needed for the same height.
  expect(rowsFor(100, picture, 1.4)).toBe(105)
  expect(stitchesFor(105, picture, 1.4)).toBe(100)
})

it('computes the shape of a cell from the gauge', () => {
  expect(gaugeRatio(20, 28)).toBe(1.4)
  expect(gaugeRatio(22, 22)).toBe(1)
  for (const [stitches, rows] of [[0, 20], [20, 0], [-5, -5], [1, 100], [100, 1], [NaN, 20]] as const) expect(gaugeRatio(stitches, rows)).toBeNull()
})

it('limits both sides and the number of cells', () => {
  expect(fitsLimits(10, 300)).toBe(true)
  expect(fitsLimits(200, 300)).toBe(true)
  for (const [stitches, rows] of [[9, 50], [50, 301], [201, 300], [50.5, 50], [NaN, 50]] as const) expect(fitsLimits(stitches, rows)).toBe(false)
})

it('starts with a grid that is allowed, for pictures of any shape', () => {
  expect(startSize({ width: 500, height: 500 }, 1.4)).toEqual({ stitches: 60, rows: 84, keeps: true })
  for (const ratio of [0.2, 1, 1.4, 5])
    for (const [width, height] of [[1000, 1000], [1000, 100], [100, 1000], [1000, 1], [1, 1000]] as const) {
      const { stitches, rows, keeps } = startSize({ width, height }, ratio)
      expect(fitsLimits(stitches, rows)).toBe(true)
      if (keeps) expect(rows).toBe(rowsFor(stitches, { width, height }, ratio))
    }
  expect(startSize({ width: 1000, height: 1 }, 1).keeps).toBe(false)
})
