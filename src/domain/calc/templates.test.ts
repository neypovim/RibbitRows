import { describe, expect, it } from 'vitest'
import { HANDS, HEADS, MEN, middle, WOMEN, type Fit } from './sizes'
import { hat, mittens, scarf, sweater, type PieceDraft } from './templates'
import { calculate, FACTORS } from './yarn'

const byName = (pieces: PieceDraft[]) => Object.fromEntries(pieces.map((p) => [p.name, p]))
const medium = WOMEN.find((s) => s.id === 'M')!
const bands = { hem: 6, cuff: 5, wrist: 22, neck: 46, neckband: 3 }
const nothing = { hem: null, cuff: null, wrist: null, neck: null, neckband: null }

describe('sweater', () => {
  it('matches sizes calculated by hand', () => {
    const p = byName(sweater({ size: medium, fit: 'classic', ...bands }))
    // Chest 94 + 7.5 = 101.5. Length 43.5 + 15 - 6 = 52.5.
    expect(p.body).toMatchObject({ kind: 'tube', width: 101.5, height: 52.5, quantity: 1, pattern: 'plain' })
    expect(p.hem).toMatchObject({ kind: 'tube', width: 101.5, height: 6, pattern: 'rib' })
    // Neck to wrist 71.75 - 101.5 / 4 - 5 = 41.375. Armhole depth 18.25 x 2 = 36.5.
    expect(p.sleeve).toMatchObject({ kind: 'trapezoid', width: 22, top: 36.5, height: 41.4, quantity: 2 })
    expect(p.cuff).toMatchObject({ width: 22, height: 5, quantity: 2, pattern: 'rib' })
    expect(p.neckband).toMatchObject({ width: 46, height: 3, pattern: 'rib' })
  })
  it('leaves everything without a source empty', () => {
    const p = byName(sweater({ size: medium, fit: 'classic', ...nothing }))
    expect([p.hem!.height, p.cuff!.height, p.cuff!.width, p.sleeve!.width, p.neckband!.width, p.neckband!.height]).toEqual(Array(6).fill(null))
    expect([p.body!.width, p.body!.height]).toEqual([101.5, 58.5])
  })
  it('makes sense in every size and fit', () => {
    for (const sizes of [WOMEN, MEN])
      for (const fit of ['veryClose', 'close', 'classic', 'loose', 'oversized'] as Fit[]) {
        const all = sizes.map((size) => byName(sweater({ size, fit, ...bands })))
        all.forEach((p, i) => {
          expect(p.sleeve!.height).toBeGreaterThan(20)
          expect(p.body!.height).toBeGreaterThan(40)
          if (i > 0) {
            expect(p.body!.width).toBeGreaterThan(all[i - 1]!.body!.width!)
            expect(p.sleeve!.top).toBeGreaterThan(all[i - 1]!.sleeve!.top!)
            expect(p.body!.height).toBeGreaterThanOrEqual(all[i - 1]!.body!.height!)
          }
        })
      }
  })
  it('does not go below zero with a very long hem', () => {
    expect(byName(sweater({ size: medium, fit: 'close', ...bands, hem: 80 })).body!.height).toBeNull()
  })
})

it('makes a hat that narrows to a point', () => {
  const around = middle(HEADS[0]!.around)
  expect(hat({ around, band: 5, sides: 10, crown: null })).toMatchObject([
    { name: 'band', width: 55.75, height: 5, pattern: 'rib' },
    { name: 'sides', width: 55.75, height: 10 },
    { name: 'crown', kind: 'trapezoid', width: 55.75, top: 0, height: null },
  ])
})

it('makes two mittens, as long as the hand', () => {
  const size = HANDS.women[1]!
  const p = byName(mittens({ size, cuff: 6, tip: 4, thumbAround: null, thumb: null }))
  expect(p.hand!.height! + p.tip!.height!).toBe(size.length)
  expect(p.thumb).toMatchObject({ width: null, height: null })
  expect(Object.values(p).every((x) => x.quantity === 2)).toBe(true)
})

it('starts a scarf empty', () => {
  expect(scarf()).toMatchObject([{ kind: 'rectangle', width: null, height: null, pattern: 'plain' }])
})

it('gives a believable amount for a whole sweater', () => {
  const pieces = sweater({ size: medium, fit: 'classic', ...bands }).map((p) => ({
    shape: { kind: p.kind, width: p.width!, top: p.top ?? 0, height: p.height! },
    quantity: p.quantity, pattern: p.pattern, factor: FACTORS[p.pattern],
  }))
  const { minimum, enough } = calculate({
    yarn: { grams: 100, meters: 200 }, gauge: { stitches: 20, rows: 28 }, ribGauge: { stitches: 22, rows: 30 }, swatch: null, pieces, margin: 0.1,
  })
  // Body 5328.75 + sleeves 2 x 29.25 x 41.4 = 7750.65 cm2 x 5.6, rib 609 + 220 + 138 = 967 cm2 x 6.6: 49,786 stitches x 1.96396 cm.
  expect(minimum.meters).toBeCloseTo(977.8, 0)
  expect([minimum.skeins, enough.skeins]).toEqual([6, 6])
})
