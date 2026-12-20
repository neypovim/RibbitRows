import { describe, expect, it } from 'vitest'
import {
  calculate, calculatePiece, estimatedStitch, FORMULA_VERSION, formulaAge, isPlausible, relativeFactor, skeinsFor, swatchRatio,
  type Calculation, type Pattern, type Piece, type Swatch,
} from './yarn'

/** 100 m in 50 g, so 1 g is 2 m. 20 x 28 is 5.6 stitches per cm2, rib 24 x 30 is 7.2. */
const base: Calculation = {
  yarn: { grams: 50, meters: 100 },
  gauge: { stitches: 20, rows: 28 },
  ribGauge: { stitches: 24, rows: 30 },
  swatch: null,
  pieces: [],
  margin: 0.1,
}
const piece = (pattern: Pattern, width: number, height: number, factor = { plain: 1, rib: 1, cables: 1.25, stranded: 1.2 }[pattern], quantity = 1): Piece => ({
  shape: { kind: 'rectangle', width, height, top: 0 }, pattern, factor, quantity,
})
/** 15 x 15 = 225 cm2. */
const swatch = (pattern: Pattern, grams: number): Swatch => ({ width: 15, height: 15, grams, pattern })
const grams = (p: Piece, s: Swatch | null) => calculatePiece(p, { ...base, swatch: s }).minimum.grams

describe('without a swatch', () => {
  it('estimates the yarn in a stitch from the gauge', () => {
    // sqrt(21.6 / 5.6) = 1.96396 cm. sqrt(23.9 / 5.6) = 2.0659 cm is less than 6 / 2.8 = 2.14286 cm.
    const { minimum, enough } = estimatedStitch(base.gauge)
    expect(minimum * 100).toBeCloseTo(1.96396, 5)
    expect(enough * 100).toBeCloseTo(2.14286, 5)
    // With many rows, the other formula gives more: sqrt(23.9 / 6.4) = 1.93245 cm, and 6 / 3.2 = 1.875 cm.
    expect(estimatedStitch({ stitches: 20, rows: 32 }).enough * 100).toBeCloseTo(1.93245, 5)
  })

  it('matches the example calculated by hand', () => {
    // 50 x 60 cm: 16,800 stitches x 1.96396 cm = 329.95 m = 164.97 g. With 10%: 181.5 g, so 4 skeins.
    // High: 16,800 x 2.14286 cm = 360 m = 180 g. With 10%: 198 g, so 4 skeins, and 20 g are left.
    const { pieces, minimum, enough } = calculate({ ...base, pieces: [piece('plain', 50, 60)] })
    expect(pieces[0]).toMatchObject({ area: 3000, castOn: 100, rows: 168 })
    expect(minimum.meters).toBeCloseTo(329.95, 2)
    expect(minimum.grams).toBeCloseTo(164.97, 2)
    expect(enough.meters).toBeCloseTo(360, 6)
    expect(enough.grams).toBeCloseTo(180, 6)
    expect([minimum.skeins, enough.skeins]).toEqual([4, 4])
    expect(enough.leftover).toBeCloseTo(20, 6)
  })

  it('gives rib its own number of stitches, and no factor', () => {
    // 50 x 6 = 300 cm2 x 7.2 = 2160 stitches x 1.96396 cm = 42.42 m = 21.21 g.
    const rib = calculatePiece(piece('rib', 50, 6), base)
    expect(rib).toMatchObject({ castOn: 120, rows: 18 })
    expect(rib.stitches).toBeCloseTo(2160, 6)
    expect(rib.minimum.meters).toBeCloseTo(42.42, 2)
    expect(rib.minimum.grams).toBeCloseTo(21.21, 2)
    expect(grams(piece('rib', 50, 6, 1.5), null)).toBeCloseTo(21.21, 2)
  })

  it('uses the factors of cables and stranded knitting', () => {
    const plain = grams(piece('plain', 50, 60), null)
    expect(grams(piece('cables', 50, 60), null)).toBeCloseTo(plain * 1.25, 6)
    expect(grams(piece('stranded', 50, 60, 1.3), null)).toBeCloseTo(plain * 1.3, 6)
  })
})

describe('with a weighed swatch', () => {
  it('matches the example calculated by hand', () => {
    // 12 g / 225 cm2 x 3000 cm2 = 160 g = 320 m. With 10%: 176 g, so 4 skeins, and 40 g are left.
    const { minimum, enough } = calculate({ ...base, swatch: swatch('plain', 12), pieces: [piece('plain', 50, 60)] })
    expect(minimum.grams).toBeCloseTo(160, 6)
    expect(minimum.meters).toBeCloseTo(320, 6)
    expect(minimum.skeins).toBe(4)
    expect(minimum.leftover).toBeCloseTo(40, 6)
    expect(enough).toEqual(minimum)
  })

  it('is the same as grams per cm2 x area for any gauge, if the piece is knitted like the swatch', () => {
    for (const gauge of [{ stitches: 12, rows: 16 }, { stitches: 31, rows: 44 }]) {
      const result = calculatePiece(piece('plain', 37, 41), { ...base, gauge, swatch: swatch('plain', 9) })
      expect(result.minimum.grams).toBeCloseTo((9 / 225) * 37 * 41, 8)
    }
  })

  it('weighs rib by its stitches, not by its area', () => {
    // The swatch has 225 x 5.6 = 1260 stitches: 12 / 1260 g each. Rib: 2160 stitches = 20.57 g.
    expect(grams(piece('rib', 50, 6), swatch('plain', 12))).toBeCloseTo(20.5714, 4)
    // By area it would be only 300 x 12 / 225 = 16 g.
  })

  it('never applies the factor of a pattern that the swatch already has', () => {
    // 15 g / 225 cm2 x 3000 cm2 = 200 g, whatever factor is typed in.
    for (const factor of [1.25, 1.4]) expect(grams(piece('cables', 50, 60, factor), swatch('cables', 15))).toBeCloseTo(200, 6)
    expect(grams(piece('stranded', 50, 60), swatch('stranded', 15))).toBeCloseTo(200, 6)
  })

  it('compares other patterns with the pattern of the swatch', () => {
    // The plain part of a cabled swatch of 15 g weighs 15 / 1.25 = 12 g, as above.
    expect(grams(piece('plain', 50, 60), swatch('cables', 15))).toBeCloseTo(160, 6)
    expect(grams(piece('rib', 50, 6), swatch('cables', 15))).toBeCloseTo(20.5714, 4)
    expect(grams(piece('stranded', 50, 60), swatch('cables', 15))).toBeCloseTo(192, 6)
    expect(relativeFactor({ pattern: 'cables', factor: 1.25 }, 'plain')).toBe(1.25)
  })

  it('counts the stitches of a rib swatch with the rib gauge', () => {
    // 225 x 7.2 = 1620 stitches in 16.2 g: 0.01 g each.
    expect(grams(piece('rib', 50, 6), swatch('rib', 16.2))).toBeCloseTo(21.6, 6)
    expect(grams(piece('plain', 50, 60), swatch('rib', 16.2))).toBeCloseTo(168, 6)
  })

  it('notices numbers that cannot be right', () => {
    const ratio = (s: Swatch) => swatchRatio(s, base)
    // 12 g x 2 m / 1260 stitches = 1.905 cm, and the estimate is 1.964 cm.
    expect(ratio(swatch('plain', 12))).toBeCloseTo(0.97, 2)
    expect(ratio(swatch('cables', 15))).toBeCloseTo(0.97, 2)
    for (const grams of [10, 12, 15]) expect(isPlausible(ratio(swatch('plain', grams)))).toBe(true)
    // A wrong decimal point, or the sides in inches instead of centimetres.
    expect(isPlausible(ratio(swatch('plain', 120)))).toBe(false)
    expect(isPlausible(ratio({ width: 5.9, height: 5.9, grams: 12, pattern: 'plain' }))).toBe(false)
  })
})

describe('skeins', () => {
  it('does not buy one more because of a rounding error', () => {
    // 100 g + 10%, in skeins of 10 g.
    expect(Math.ceil((100 * 1.1) / 10)).toBe(12)
    expect(skeinsFor(100, 0.1, 10)).toBe(11)
    expect(skeinsFor(200, 0, 50)).toBe(4)
    let wrong = 0
    for (let n = 1; n <= 60; n++)
      for (const margin of [0, 0.05, 0.1, 0.15, 0.2]) {
        const grams = (n * 50) / (1 + margin)
        if (Math.ceil((grams * (1 + margin)) / 50) !== n) wrong++
        expect(skeinsFor(grams, margin, 50)).toBe(n)
      }
    // Without the tolerance, some of these would be one too many.
    expect(wrong).toBeGreaterThan(0)
  })
  it('rounds up as soon as it really matters', () => {
    expect(skeinsFor(200.01, 0, 50)).toBe(5)
    expect(skeinsFor(0.1, 0, 50)).toBe(1)
    expect(skeinsFor(0, 0.1, 50)).toBe(0)
  })
})

it('adds up all pieces, with their copies', () => {
  const one = calculate({ ...base, swatch: swatch('plain', 12), pieces: [piece('plain', 50, 60)] })
  const all = calculate({ ...base, swatch: swatch('plain', 12), pieces: [piece('plain', 50, 60, 1, 2), piece('rib', 50, 6)] })
  // Sizes are for one copy, yarn for both.
  expect(all.pieces[0]).toMatchObject({ castOn: 100, rows: 168, area: 3000 })
  expect(all.pieces[0]!.minimum.grams).toBeCloseTo(2 * one.minimum.grams, 6)
  expect(all.minimum.grams).toBeCloseTo(340.5714, 4)
  expect(all.minimum.skeins).toBe(8)
})

it('knows whether a calculation was saved with other formulas', () => {
  expect([FORMULA_VERSION - 1, FORMULA_VERSION, FORMULA_VERSION + 1].map((version) => formulaAge(version))).toEqual(['older', 'current', 'newer'])
})

it('refuses rib without a gauge for it', () => {
  expect(() => calculate({ ...base, ribGauge: null, pieces: [piece('rib', 50, 6)] })).toThrow()
  expect(() => calculate({ ...base, ribGauge: null, pieces: [piece('plain', 50, 6)] })).not.toThrow()
})
