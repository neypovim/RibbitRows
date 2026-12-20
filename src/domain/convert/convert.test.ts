import { describe, expect, it } from 'vitest'
import { FROG, FROG_PALETTE, frogCell, frogData } from '../../../test-support/cells'
import { hexToRgb, type Rgb } from '../cells/pixels'
import type { Pixels } from '../grid/warp'
import { averageCells } from './average'
import { convert } from './convert'
import { distance, labToRgb, rgbToLab } from './lab'

type Colour = Rgb | [...Rgb, number]
function picture(width: number, height: number, colour: (x: number, y: number) => Colour): Pixels {
  const data = new Uint8ClampedArray(width * height * 4)
  for (let i = 0; i < width * height; i++) {
    const [r, g, b, a = 255] = colour(i % width, Math.floor(i / width))
    data.set([r, g, b, a], i * 4)
  }
  return { data, width, height }
}

const WHITE: Rgb = [255, 255, 255]
const BLACK: Rgb = [0, 0, 0]
const RED: Rgb = [220, 20, 20]
const plain = { colours: 12, dither: false, emptyBackground: false }

/** The frog on white, with 14 x 10 pixels per cell. */
const frog = picture(FROG.stitches * 14, FROG.rows * 10, (x, y) => {
  const n = frogCell(Math.floor(x / 14), Math.floor(y / 10))
  return n === 0 ? WHITE : hexToRgb(FROG_PALETTE[n - 1]!.color)
})
/** Each cell as a color, so the order of the palette does not matter. */
const colourful = ({ colours, data }: ReturnType<typeof convert>) => Array.from(data, (n) => (n === 0 ? '' : colours[n - 1]!))
const frogColours = (empty: string) => frogData().map((n) => (n === 0 ? empty : FROG_PALETTE[n - 1]!.color))

describe('Lab', () => {
  it('matches known values', () => {
    const close = (rgb: Rgb, expected: number[]) => rgbToLab(rgb).forEach((v, i) => expect(v).toBeCloseTo(expected[i]!, 1))
    close(WHITE, [100, 0, 0])
    close(BLACK, [0, 0, 0])
    close([255, 0, 0], [53.24, 80.09, 67.2])
    close([0, 0, 255], [32.3, 79.19, -107.86])
    close([119, 119, 119], [50.03, 0, 0])
  })
  it('converts back exactly', () => {
    for (let r = 0; r < 256; r += 15)
      for (let g = 0; g < 256; g += 17) for (let b = 0; b < 256; b += 51) expect(labToRgb(rgbToLab([r, g, b]))).toEqual([r, g, b])
  })
})

describe('averaging', () => {
  it('averages light, not bytes', () => {
    const { rgb } = averageCells(picture(2, 2, (x, y) => ((x + y) % 2 ? WHITE : BLACK)), 1, 1)
    expect([...rgb]).toEqual([188, 188, 188])
  })
  it('counts pixels partly if they lie on the border of a cell', () => {
    // Three pixels in two cells: the middle one belongs half to each.
    const { rgb } = averageCells(picture(3, 1, (x) => (x === 0 ? WHITE : BLACK)), 2, 1)
    expect([...rgb]).toEqual([213, 213, 213, 0, 0, 0])
  })
  it('works if there are more cells than pixels', () => {
    const { rgb } = averageCells(picture(2, 1, (x) => (x ? WHITE : BLACK)), 4, 2)
    expect([...rgb].filter((_, i) => i % 3 === 0)).toEqual([0, 0, 255, 255, 0, 0, 255, 255])
  })
  it('ignores the color of transparent pixels, and clears cells that are mostly transparent', () => {
    const { rgb, clear } = averageCells(picture(8, 1, (x) => (x === 0 || x >= 5 ? [9, 9, 9, 0] : RED)), 2, 1)
    expect([...clear]).toEqual([0, 1])
    expect([...rgb.slice(0, 3)]).toEqual(RED)
  })
})

describe('conversion', () => {
  it('finds exactly the colors and cells of a simple picture', () => {
    const averaged = averageCells(frog, FROG.stitches, FROG.rows)
    const result = convert(averaged, { ...plain, colours: 6 })
    expect(colourful(result)).toEqual(frogColours('#ffffff'))
    expect(result.colours).toHaveLength(6)
    // The most used color comes first.
    const counts = result.colours.map((_, i) => result.data.filter((n) => n === i + 1).length)
    expect(counts).toEqual([...counts].sort((a, b) => b - a))
  })

  it('returns fewer colors if the picture has fewer', () => {
    const averaged = averageCells(picture(20, 20, (x) => (x < 10 ? RED : WHITE)), 10, 10)
    expect(convert(averaged, plain).colours.sort()).toEqual(['#dc1414', '#ffffff'])
  })

  it('never returns more colors than asked for, and always the same ones', () => {
    const noisy = picture(64, 64, (x, y) => [(x * 37 + y * 11) % 256, (x * 5 + y * 71) % 256, (x * y) % 256])
    for (const dither of [false, true])
      for (const colours of [2, 5, 12, 32]) {
        const run = () => convert(averageCells(noisy, 40, 40), { colours, dither, emptyBackground: false })
        const result = run()
        expect(result.colours.length).toBeLessThanOrEqual(colours)
        expect(Math.max(...result.data)).toBe(result.colours.length)
        expect(Math.min(...result.data)).toBe(1)
        expect(run()).toEqual(result)
      }
  })

  it('merges the colors that look most alike', () => {
    const almost: Rgb = [214, 26, 24]
    const averaged = averageCells(picture(30, 10, (x) => (x < 10 ? RED : x < 20 ? almost : [20, 60, 200])), 30, 10)
    const { data } = convert(averaged, { ...plain, colours: 2 })
    expect(new Set([data[0], data[15]]).size).toBe(1)
    expect(data[25]).not.toBe(data[0])
  })

  it('leaves the background empty, but not the same color inside the picture', () => {
    const averaged = averageCells(frog, FROG.stitches, FROG.rows)
    // The eyes are nearly white, and surrounded by green. Five colors are enough without the background.
    expect(colourful(convert(averaged, { colours: 5, dither: false, emptyBackground: true }))).toEqual(frogColours(''))
    const ring = picture(9, 9, (x, y) => (Math.max(Math.abs(x - 4), Math.abs(y - 4)) === 2 ? RED : WHITE))
    const { data } = convert(averageCells(ring, 9, 9), { ...plain, emptyBackground: true })
    expect([data[0], data[4 * 9 + 4] !== 0, data.filter((n) => n === 0).length]).toEqual([0, true, 56])
  })

  it('keeps transparent areas empty', () => {
    const averaged = averageCells(picture(10, 10, (x) => (x < 5 ? [0, 0, 0, 0] : RED)), 10, 10)
    for (const dither of [false, true]) {
      const { colours, data } = convert(averaged, { ...plain, dither })
      expect(colours).toEqual(['#dc1414'])
      expect(data.every((n, i) => n === (i % 10 < 5 ? 0 : 1))).toBe(true)
    }
    expect(convert(averageCells(picture(10, 10, () => [0, 0, 0, 0]), 10, 10), plain).colours).toEqual([])
  })

  it('mixes colors when dithering, and keeps the overall brightness', () => {
    const ramp = picture(60, 60, (x) => [x * 4, x * 4, x * 4])
    const averaged = averageCells(ramp, 60, 60)
    const light = (rgb: Rgb) => ((rgb[0] / 255 + 0.055) / 1.055) ** 2.4
    const average = (values: number[]) => values.reduce((sum, v) => sum + v, 0) / values.length
    const wanted = average(Array.from({ length: 60 }, (_, x) => light([x * 4, x * 4, x * 4])))
    const changes = (dither: boolean) => {
      const { colours, data } = convert(averaged, { ...plain, colours: 2, dither })
      const line = [...data.slice(30 * 60, 31 * 60)]
      return { light: average([...data].map((n) => light(hexToRgb(colours[n - 1]!)))), count: line.filter((n, i) => i > 0 && n !== line[i - 1]).length }
    }
    // Without dithering there is one clear border between the two colors.
    expect(changes(false).count).toBe(1)
    expect(changes(true).count).toBeGreaterThan(5)
    expect(Math.abs(changes(true).light - wanted)).toBeLessThan(0.06)
  })

  it('joins colors that are almost the same', () => {
    const shades: Rgb[] = [RED, [222, 24, 22], WHITE, [252, 252, 252]]
    const averaged = averageCells(picture(40, 10, (x) => shades[Math.floor(x / 10)]!), 40, 10)
    expect(convert(averaged, plain).colours).toHaveLength(2)
  })

  it('keeps the order of shades in a smooth gradient', () => {
    // Like a photo: a gradient from dark blue to light orange, with some noise.
    const photo = picture(240, 60, (x, y) => {
      const t = x / 239
      const noise = ((x * 31 + y * 17) % 7) - 3
      return [30 + 210 * t + noise, 40 + 140 * t + noise, 110 - 20 * t + noise].map(Math.round) as Rgb
    })
    const run = () => convert(averageCells(photo, 60, 15), { ...plain, colours: 8 })
    const { colours, data } = run()
    expect(run()).toEqual({ colours, data })
    expect(colours.length).toBeGreaterThanOrEqual(6)
    const labs = colours.map((c) => rgbToLab(hexToRgb(c)))
    labs.forEach((a, i) => labs.slice(i + 1).forEach((b) => expect(Math.sqrt(distance(a, b))).toBeGreaterThanOrEqual(6)))
    const line = [...data.slice(7 * 60, 8 * 60)].map((n) => labs[n - 1]![0])
    line.slice(1).forEach((l, i) => expect(l).toBeGreaterThanOrEqual(line[i]!))
  })
})
