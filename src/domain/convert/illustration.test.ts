import { describe, expect, it } from 'vitest'
import { FROG, FROG_PALETTE, frogCell, frogData } from '../../../test-support/cells'
import { hexToRgb, type Rgb } from '../cells/pixels'
import type { Pixels } from '../grid/warp'
import { analyse, convertIllustration, DEFAULT_DETAIL, flatten, MAX_DETAIL, suggestMode, threshold } from './illustration'

function picture(width: number, height: number, colour: (x: number, y: number) => Rgb | [...Rgb, number]): Pixels {
  const data = new Uint8ClampedArray(width * height * 4)
  for (let i = 0; i < width * height; i++) {
    const [r, g, b, a = 255] = colour(i % width, Math.floor(i / width))
    data.set([r, g, b, a], i * 4)
  }
  return { data, width, height }
}
const run = (pixels: Pixels, stitches: number, rows: number, { colours = 6, detail = DEFAULT_DETAIL, emptyBackground = false } = {}) =>
  convertIllustration((count) => flatten(analyse(pixels), count), { stitches, rows, colours, detail, emptyBackground })
const mix = (a: Rgb, b: Rgb, t: number) => a.map((v, i) => Math.round(v + (b[i]! - v) * t)) as Rgb

const PAPER: Rgb = [250, 244, 236]
const INK: Rgb = [43, 32, 84]
const RED: Rgb = [196, 60, 60]
const SKIN: Rgb = [244, 190, 150]
const [paper, ink] = ['#faf4ec', '#2b2054']

/** Lines one pixel wide (one upright, one level, one diagonal) and a block. */
const lines = picture(120, 80, (x, y) => (x === 21 || y === 31 || x - y === 60 || (x >= 80 && y >= 40 && x < 100 && y < 60) ? INK : PAPER))

describe('lines one pixel wide', () => {
  it('gives exactly two colors, and keeps every line', () => {
    const result = run(lines, 60, 40)
    expect(result.colours).toEqual([paper, ink])
    const at = (column: number, row: number) => result.data[row * 60 + column]
    for (let row = 0; row < 40; row++) expect(at(10, row)).toBe(2)
    for (let column = 0; column < 60; column++) expect(at(column, 15)).toBe(2)
    for (let row = 0; row < 30; row++) expect(at(row + 30, row)).toBe(2)
    for (let row = 20; row < 30; row++) for (let column = 40; column < 50; column++) expect(at(column, row)).toBe(2)
    // Nothing else is drawn.
    expect([at(9, 3), at(11, 3), at(20, 14), at(20, 16), at(39, 25), at(50, 25), at(59, 39)]).toEqual([1, 1, 1, 1, 1, 1, 1])
    for (let i = 0; i < 3; i++) expect(run(lines, 60, 40)).toEqual(result)
  })

  it('needs more detail for larger cells', () => {
    expect([threshold(0), threshold(DEFAULT_DETAIL), threshold(MAX_DETAIL)].map((n) => Math.round(n * 100))).toEqual([50, 35, 20])
    // In cells of 4 x 4 pixels, a line covers a quarter.
    const column = (detail: number) => Array.from({ length: 20 }, (_, row) => run(lines, 30, 20, { detail }).data[row * 30 + 5])
    expect(new Set(column(MAX_DETAIL))).toEqual(new Set([2]))
    expect(column(0)).toContain(1)
    expect(run(lines, 30, 20, { detail: 0 }).data[12 * 30 + 22]).toBe(2)
  })
})

describe('smooth edges', () => {
  /** A ring with smoothed edges, as a drawing program makes it. */
  const ring = (width: number, noise = 0) =>
    picture(400, 400, (x, y) => {
      const t = Math.min(1, Math.max(0, width / 2 + 0.5 - Math.abs(Math.hypot(x - 199.5, y - 199.5) - 150)))
      return mix(PAPER, INK, t).map((v, c) => v + (noise ? ((x * 31 + y * 17 + c * 7) % (2 * noise + 1)) - noise : 0)) as Rgb
    })
  it('never turns blends into colors', () => {
    for (const width of [1.5, 3, 6]) expect(run(ring(width), 80, 80, { colours: 12, detail: MAX_DETAIL }).colours).toEqual([paper, ink])
  })
  it('does not count noise as colors either', () => {
    expect(run(ring(6, 5), 80, 80, { colours: 12 }).colours).toHaveLength(2)
  })
  it('keeps the ring closed', () => {
    const { data } = run(ring(6), 50, 50)
    // The middle is cut off from the corner.
    const inside = new Set([0])
    for (const i of inside)
      for (const next of [i - 50, i + 50, i % 50 ? i - 1 : -1, i % 50 < 49 ? i + 1 : -1]) if (data[next] === 1) inside.add(next)
    expect(inside.has(25 * 50 + 25)).toBe(false)
  })
  it('keeps a real grey', () => {
    const grey = mix(PAPER, INK, 0.5)
    const shapes = picture(120, 60, (x) => (x < 40 ? PAPER : x < 80 ? grey : INK))
    expect(run(shapes, 30, 30).colours).toHaveLength(3)
  })
})

it('keeps lines on top of other colors, and even borders between two areas', () => {
  const pixels = picture(200, 200, (x, y) => {
    if (x < 20 || y < 20 || x >= 180 || y >= 180) return PAPER
    if (x % 40 >= 18 && x % 40 < 22) return INK
    return y < 103 ? SKIN : RED
  })
  const { colours, data } = run(pixels, 20, 20)
  expect([...colours].sort()).toEqual(['#c43c3c', '#f4be96', paper])
  const colourAt = (column: number, row: number) => colours[data[row * 20 + column]! - 1]
  // 4 of 10 pixels, shared by two cells, are 20% each: too little at medium detail.
  expect(colourAt(5, 5)).toBe('#f4be96')
  const fine = run(pixels, 20, 20, { detail: MAX_DETAIL })
  expect(fine.colours[fine.data[5 * 20 + 5]! - 1]).toBe(ink)
  // The border has the same shape all along.
  expect(new Set([2, 3, 4, 5, 6, 7].map((column) => colourAt(column, 10))).size).toBe(1)
})

it('finds the frog exactly, joins colors if fewer are wanted, and empties only the outer background', () => {
  const frog = picture(FROG.stitches * 14, FROG.rows * 10, (x, y) => {
    const n = frogCell(Math.floor(x / 14), Math.floor(y / 10))
    return n === 0 ? [255, 255, 255] : hexToRgb(FROG_PALETTE[n - 1]!.color)
  })
  // Five colors are enough: the background does not count.
  const { colours, data } = run(frog, FROG.stitches, FROG.rows, { colours: 5, emptyBackground: true })
  expect(Array.from(data, (n) => (n ? colours[n - 1] : ''))).toEqual(frogData().map((n) => (n ? FROG_PALETTE[n - 1]!.color : '')))
  // White inside a ring stays, so it does count.
  const ring = picture(90, 90, (x, y) => (Math.max(Math.abs(x - 45), Math.abs(y - 45)) < 30 ? (x < 45 && y > 30 && y < 60 && x > 25 ? [255, 255, 255] : y < 45 ? RED : INK) : [255, 255, 255]))
  expect(run(ring, 30, 30, { colours: 2, emptyBackground: true }).colours).toHaveLength(2)
  const three = run(frog, FROG.stitches, FROG.rows, { colours: 3 }).colours
  expect(three).toHaveLength(3)
  for (const c of three) expect(['#ffffff', ...FROG_PALETTE.map((e) => e.color)]).toContain(c)
})

it('finds 32 colors if that many are wanted', () => {
  const tile = (n: number): Rgb => [(n % 4) * 80, (Math.floor(n / 4) % 4) * 80, n < 16 ? 30 : 200]
  const tiles = picture(160, 80, (x, y) => tile(Math.floor(y / 20) * 8 + Math.floor(x / 20)))
  const { colours, data } = run(tiles, 40, 20, { colours: 32 })
  expect(new Set(colours.map((c) => hexToRgb(c).join()))).toEqual(new Set(Array.from({ length: 32 }, (_, n) => tile(n).join())))
  expect([...data].every((n, i) => hexToRgb(colours[n - 1]!).join() === tile(Math.floor(Math.floor(i / 40) / 5) * 8 + Math.floor((i % 40) / 5)).join())).toBe(true)
})

it('draws on a transparent background', () => {
  const pixels = picture(100, 100, (x, y) => (x % 25 === 10 || y === 50 ? INK : [0, 0, 0, 0]))
  const { colours, data } = run(pixels, 50, 50)
  expect(colours).toEqual([ink])
  expect([data[5], data[6], data[25 * 50 + 30]]).toEqual([1, 0, 1])
  expect(run(picture(20, 20, () => [0, 0, 0, 0]), 10, 10)).toEqual({ colours: [], data: new Uint8Array(100) })
})

describe('the suggested mode', () => {
  const suggest = (pixels: Pixels) => suggestMode(analyse(pixels))
  it('is illustration for flat colors, also with noise', () => {
    expect(suggest(lines)).toBe('illustration')
    const flat = [PAPER, INK, RED, SKIN]
    expect(suggest(picture(200, 200, (x, y) => flat[Math.floor(x / 50)]!.map((v, c) => v + ((x * 13 + y * 7 + c) % 7) - 3) as Rgb))).toBe('illustration')
  })
  it('is photo for many shades', () => {
    expect(suggest(picture(256, 256, (x, y) => [x, y, 128]))).toBe('photo')
    const wave = (n: number) => Math.round(128 + 110 * Math.sin(n))
    expect(suggest(picture(300, 300, (x, y) => [wave(x / 40), wave(y / 50 + x / 120), wave((x + y) / 60)]))).toBe('photo')
  })
})
