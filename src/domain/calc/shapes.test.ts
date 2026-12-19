import { expect, it } from 'vitest'
import { area, measure, type Shape } from './shapes'

const gauge = { stitches: 20, rows: 28 }
const shape = (kind: Shape['kind'], width: number, height: number, top = 0): Shape => ({ kind, width, height, top })

it('measures a rectangle', () => {
  // 50 x 60 = 3000 cm2. 50 x 2 = 100 stitches, 60 x 2.8 = 168 rows, 100 x 168 = 16,800 stitches.
  const { stitches, ...rest } = measure(shape('rectangle', 50, 60), gauge)
  expect(rest).toEqual({ area: 3000, castOn: 100, rows: 168 })
  expect(stitches).toBeCloseTo(16_800, 6)
})

it('measures a tube like a flat piece as wide as the way around it', () => {
  expect(measure(shape('tube', 100, 40), gauge)).toEqual(measure(shape('rectangle', 100, 40), gauge))
})

it('measures a trapezoid with the average width, and casts on at the wide or narrow end as given', () => {
  // (22 + 36) / 2 x 45 = 1305 cm2. 22 x 2 = 44 stitches, 45 x 2.8 = 126 rows, 1305 x 5.6 = 7308 stitches.
  const { stitches, ...rest } = measure(shape('trapezoid', 22, 45, 36), gauge)
  expect(rest).toEqual({ area: 1305, castOn: 44, rows: 126 })
  expect(stitches).toBeCloseTo(7308, 6)
})

it('agrees between shapes where they are the same', () => {
  expect(area(shape('trapezoid', 30, 20, 30))).toBe(area(shape('rectangle', 30, 20)))
  // Down to a point, it is a triangle.
  expect(area(shape('trapezoid', 30, 20, 0))).toBe(300)
  // Other shapes ignore a width that was left over from a trapezoid.
  expect(area(shape('rectangle', 30, 20, 99))).toBe(600)
})

it('rounds stitches and rows to whole numbers', () => {
  expect(measure(shape('rectangle', 25.3, 10.1), { stitches: 21, rows: 29 })).toMatchObject({ castOn: 53, rows: 29 })
})
