import type { Rgb } from '../cells/pixels'
import type { Pixels } from '../grid/warp'
import { spans } from './average'
import { findBackground } from './background'
import { byUse, type Converted, type ConvertSettings, type Mode } from './convert'
import { distance, nearest, rgbToLab, type Lab } from './lab'
import { chooseColours, mergeClose, type Weighted } from './quantize'

/** Twice as many as asked for, and at least this many, so that small colors are found before similar ones are joined. */
const CANDIDATES = 24
/** Neighbours must differ this much, in RGB, before a pixel between them can be a blend. */
const EDGE = 40 ** 2
/** How far a blurred edge can reach. */
const REACH = 3
const OPAQUE = 128
/** Squared Lab distance of shades that compression can make out of one color. */
const SPECKLE = 18 ** 2

/** Pixels of nearly the same color, with five bits per channel. */
interface Bin extends Weighted {
  bin: number
  rgb: Rgb
}

export interface Analysed {
  pixels: Pixels
  /** The bin of each pixel, or -1 if it is transparent. */
  bins: Int32Array
  /** For pixels that are only a blend of the colors on both sides: the way across the edge. Otherwise 0. */
  across: Int32Array
  /** All colors except blends. */
  colours: Bin[]
}

/** Where c lies between a and b (0-1), and its squared distance from the line between them. */
function between(a: Rgb, b: Rgb, c: Rgb): { t: number; off: number } {
  let length = 0
  let along = 0
  for (let i = 0; i < 3; i++) {
    length += (b[i]! - a[i]!) ** 2
    along += (c[i]! - a[i]!) * (b[i]! - a[i]!)
  }
  if (length < EDGE) return { t: -1, off: Infinity }
  const t = along / length
  let off = 0
  for (let i = 0; i < 3; i++) off += (a[i]! + t * (b[i]! - a[i]!) - c[i]!) ** 2
  return { t, off }
}

/**
 * Finds the colors of a picture. The edges between two flat areas are usually smoothed, which makes
 * pixels with colors that nobody drew. They are marked, so that they do not end up in the palette.
 */
export function analyse(pixels: Pixels): Analysed {
  const { data, width, height } = pixels
  const bins = new Int32Array(width * height).fill(-1)
  const across = new Int32Array(width * height)
  const sums = new Map<number, [number, number, number, number]>()
  const opaque = (i: number) => data[i * 4 + 3]! >= OPAQUE

  const isBlend = (i: number, step: number): boolean => {
    const [p, a, b] = [i * 4, (i - step) * 4, (i + step) * 4]
    if (data[a + 3]! < OPAQUE || data[b + 3]! < OPAQUE) return false
    let length = 0
    let along = 0
    for (let c = 0; c < 3; c++) {
      const d = data[b + c]! - data[a + c]!
      length += d * d
      along += (data[p + c]! - data[a + c]!) * d
    }
    if (length < EDGE) return false
    const t = along / length
    if (t < 0.04 || t > 0.96) return false
    let off = 0
    for (let c = 0; c < 3; c++) off += (data[a + c]! + t * (data[b + c]! - data[a + c]!) - data[p + c]!) ** 2
    return off <= Math.max(144, length * 0.01)
  }

  for (let y = 0, i = 0; y < height; y++)
    for (let x = 0; x < width; x++, i++) {
      if (!opaque(i)) continue
      const [r, g, b] = [data[i * 4]!, data[i * 4 + 1]!, data[i * 4 + 2]!]
      const bin = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3)
      bins[i] = bin
      const inX = x > 0 && x < width - 1
      const inY = y > 0 && y < height - 1
      if (inX && isBlend(i, 1)) across[i] = 1
      else if (inY && isBlend(i, width)) across[i] = width
      else if (inX && inY && isBlend(i, width + 1)) across[i] = width + 1
      else if (inX && inY && isBlend(i, width - 1)) across[i] = width - 1
      if (across[i]) continue
      const sum = sums.get(bin)
      if (sum) {
        sum[0] += r
        sum[1] += g
        sum[2] += b
        sum[3]++
      } else sums.set(bin, [r, g, b, 1])
    }

  const colours = [...sums].map(([bin, [r, g, b, weight]]): Bin => {
    const rgb = [r, g, b].map((n) => Math.round(n / weight)) as Rgb
    return { bin, rgb, lab: rgbToLab(rgb), weight }
  })
  // A fixed order, so that equal colors are always treated the same.
  colours.sort((a, b) => b.weight - a.weight || a.bin - b.bin)
  return { pixels, bins, across, colours }
}

/** Squared Lab distance, number of colors and share of the pixels that make a picture an illustration. */
const NEAR = 8 ** 2
const FEW = 8
const MOST = 0.85

/** Illustrations have a few colors that cover nearly everything. */
export function suggestMode({ colours }: Analysed): Mode {
  const total = colours.reduce((sum, c) => sum + c.weight, 0)
  let rest = colours
  for (let n = 0; n < FEW && rest.length > 0; n++) {
    const { lab } = rest[0]!
    rest = rest.filter((c) => distance(lab, c.lab) > NEAR)
  }
  return rest.reduce((sum, c) => sum + c.weight, 0) <= total * (1 - MOST) ? 'illustration' : 'photo'
}

export interface Flattened {
  width: number
  height: number
  palette: Rgb[]
  /** For each pixel: 0 is transparent, n is the nth color. */
  labels: Uint8Array
}

/** The most common colors, as they are in the picture: never an average of different ones. */
function findColours(colours: Bin[], count: number): Bin[] {
  const centres = chooseColours(colours, Math.max(CANDIDATES, count * 2)).map(rgbToLab)
  const groups = new Map<number, Bin>()
  for (const c of colours) {
    const group = nearest(c.lab, centres)
    const known = groups.get(group)
    // The bins are sorted, so the first one is the most common.
    groups.set(group, known ? { ...known, weight: known.weight + c.weight } : c)
  }
  return mergeClose([...groups.values()])
}

/** Joins the two colors where it changes the picture least, until there are few enough. */
function reduce(colours: Bin[], count: number): Bin[] {
  const left = [...colours]
  while (left.length > count) {
    let least = Infinity
    let pair: [number, number] = [0, 1]
    for (let i = 0; i < left.length; i++)
      for (let j = i + 1; j < left.length; j++) {
        const [a, b] = [left[i]!, left[j]!]
        const cost = (distance(a.lab, b.lab) * a.weight * b.weight) / (a.weight + b.weight)
        if (cost < least) [least, pair] = [cost, [i, j]]
      }
    const [a, b] = [left[pair[0]]!, left[pair[1]]!]
    left[pair[0]] = { ...(b.weight > a.weight ? b : a), weight: a.weight + b.weight }
    left.splice(pair[1], 1)
  }
  return left
}

/** Gives every pixel one of at most `count` colors, before anything is made smaller. */
export function flatten({ pixels, bins, across, colours }: Analysed, count: number): Flattened {
  const { data, width, height } = pixels
  const labels = new Uint8Array(width * height)
  if (colours.length === 0) return { width, height, palette: [], labels }
  const rgbAt = (i: number): Rgb => [data[i * 4]!, data[i * 4 + 1]!, data[i * 4 + 2]!]

  const found = findColours(colours, count)
  const table = new Uint8Array(1 << 15)
  const fillTable = () => {
    const labs = found.map((c) => c.lab)
    for (const bin of new Set(bins)) {
      if (bin < 0) continue
      const rgb: Rgb = [((bin >> 10) << 3) + 4, (((bin >> 5) & 31) << 3) + 4, ((bin & 31) << 3) + 4]
      table[bin] = nearest(rgbToLab(rgb), labs) + 1
    }
    for (const c of colours) table[c.bin] = nearest(c.lab, labs) + 1
  }
  fillTable()
  bins.forEach((bin, i) => (labels[i] = bin < 0 ? 0 : table[bin]!))

  // Very thin lines have no pixel with their full color. What is left of their blends has no solid
  // area anywhere, and lies between two other colors.
  const solid = new Uint8Array(labels.length)
  for (let y = 0; y < height - 1; y++)
    for (let x = 0; x < width - 1; x++) {
      const i = y * width + x
      const n = labels[i]!
      if (n && labels[i + 1] === n && labels[i + width] === n && labels[i + width + 1] === n)
        solid[i] = solid[i + 1] = solid[i + width] = solid[i + width + 1] = 1
    }
  const size = new Float64Array(found.length + 1)
  const solidSize = new Float64Array(found.length + 1)
  labels.forEach((n, i) => {
    size[n]!++
    solidSize[n]! += solid[i]!
  })
  const mixes = new Map<number, [number, number]>()
  const order = found.map((_, i) => i + 1).sort((a, b) => size[a]! - size[b]! || a - b)
  for (const n of order) {
    const others = order.filter((m) => m !== n && !mixes.has(m))
    const solidShare = solidSize[n]! / Math.max(1, size[n]!)
    // Speckles of a similar shade come from compression. They would split the votes of a line.
    const shade = others
      .filter((m) => size[m]! > size[n]! && distance(found[m - 1]!.lab, found[n - 1]!.lab) < SPECKLE)
      .sort((a, b) => distance(found[a - 1]!.lab, found[n - 1]!.lab) - distance(found[b - 1]!.lab, found[n - 1]!.lab))[0]
    if (shade && solidShare < 0.6) {
      mixes.set(n, [shade, shade])
      continue
    }
    if (solidShare > 0.25) continue
    let best = 20 ** 2
    for (const a of others)
      for (const b of others) {
        if (a >= b) continue
        const { t, off } = between(found[a - 1]!.rgb, found[b - 1]!.rgb, found[n - 1]!.rgb)
        if (t > 0.08 && t < 0.92 && off < best) {
          best = off
          mixes.set(n, [a, b])
        }
      }
  }
  // One mix may have been explained by another that was found later.
  const real = (n: number, towards: Rgb): number => {
    const mix = mixes.get(n)
    if (!mix) return n
    const [a, b] = mix
    return real(between(found[a - 1]!.rgb, found[b - 1]!.rgb, towards).t > 0.5 ? b : a, towards)
  }
  if (mixes.size > 0) {
    const drawn = labels.slice()
    drawn.forEach((n, i) => {
      const mix = mixes.get(n)
      if (!mix || across[i]) return
      const p = rgbAt(i)
      const [a, b] = mix.map((m) => found[m - 1]!.rgb) as [Rgb, Rgb]
      // A grey line on white stands for a black one: what counts is how it differs from its surroundings.
      const x = i % width
      const around = [x > 0 ? i - 1 : -1, x < width - 1 ? i + 1 : -1, i - width, i + width].filter((j) => j >= 0 && j < drawn.length && drawn[j] !== 0)
      const here = between(a, b, p).t
      const there = around.reduce((sum, j) => sum + between(a, b, rgbAt(j)).t, 0) / Math.max(1, around.length)
      const contrast = around.length > 0 ? here - there : 0
      labels[i] = real(Math.abs(contrast) < 0.05 ? n : contrast > 0 ? mix[1] : mix[0], p)
    })
  }
  // Blends belong to the side they are closer to, never to a third color that happens to be similar.
  across.forEach((step, i) => {
    if (!step) return
    const end = (direction: number) => {
      let at = i
      for (let n = 0; n < REACH && across[at]; n++) {
        const next = at + direction
        if (next < 0 || next >= labels.length || bins[next]! < 0) break
        at = next
      }
      return at
    }
    const p = rgbAt(i)
    const [a, b] = [end(-step), end(step)]
    const off = (j: number) => rgbAt(j).reduce((sum, v, c) => sum + (v - p[c]!) ** 2, 0)
    const side = off(a) <= off(b) ? a : b
    labels[i] = real(labels[side]!, rgbAt(side))
  })

  size.fill(0)
  for (const n of labels) size[n]!++
  const left = found.map((c, i) => ({ ...c, weight: size[i + 1]! })).filter((c) => c.weight > 0)
  const palette = reduce(left, count)
  const labs = palette.map((c) => c.lab)
  const final = [0, ...found.map((c) => nearest(c.lab, labs) + 1)]
  return { width, height, palette: palette.map((c) => c.rgb), labels: labels.map((n) => final[n]!) }
}

export const MAX_DETAIL = 100
export const DEFAULT_DETAIL = 50

/** The share of a cell that a thin line must cover to be kept: from 50% down to 20%. */
export const threshold = (detail: number) => 0.5 - (0.3 * detail) / MAX_DETAIL

type GridSettings = Pick<ConvertSettings, 'stitches' | 'rows' | 'detail' | 'emptyBackground'>

/** Gives each cell the color that most of its pixels have, or the color of a thin line that crosses it. */
export function illustrate({ width, height, palette, labels }: Flattened, { stitches, rows, detail, emptyBackground }: GridSettings): Converted {
  const total = new Float64Array(palette.length + 1)
  for (const n of labels) total[n]!++
  const border = new Float64Array(palette.length + 1)
  labels.forEach((n, i) => {
    const x = i % width
    if (x === 0 || x === width - 1 || i < width || i >= labels.length - width) border[n]!++
  })
  const background = border.indexOf(Math.max(...border))

  const data = new Uint8Array(rows * stitches)
  const columns = spans(stitches, width)
  const share = new Float64Array(palette.length + 1)
  // A little less, so that rounding does not decide.
  const enough = threshold(detail) - 1e-6
  spans(rows, height).forEach((lines, row) => {
    columns.forEach((across, column) => {
      share.fill(0)
      let area = 0
      for (const line of lines)
        for (const pixel of across) {
          const weight = line.weight * pixel.weight
          share[labels[line.at * width + pixel.at]!]! += weight
          area += weight
        }
      let most = 0
      let detailed = 0
      for (let n = 0; n < share.length; n++) {
        if (share[n]! > share[most]!) most = n
        // The rarest color wins. Deciding by share would make the border between two areas ragged.
        if (n !== 0 && n !== background && share[n]! >= area * enough && (detailed === 0 || total[n]! < total[detailed]!)) detailed = n
      }
      data[row * stitches + column] = detailed || most
    })
  })

  if (emptyBackground && palette.length > 0) {
    const labs = palette.map(rgbToLab)
    const clear = Uint8Array.from(data, (n) => (n === 0 ? 1 : 0))
    const empty = findBackground({ stitches, rows, clear }, Array.from(data, (n): Lab => labs[n - 1] ?? [0, 0, 0]))
    empty.forEach((e, i) => {
      if (e) data[i] = 0
    })
  }
  return byUse(palette, data)
}

/**
 * Converts an illustration. A background that is left empty does not use up one of the colors,
 * unless it also appears inside the picture.
 */
export function convertIllustration(flattened: (count: number) => Flattened, settings: GridSettings & Pick<ConvertSettings, 'colours'>): Converted {
  if (settings.emptyBackground) {
    const result = illustrate(flattened(settings.colours + 1), settings)
    if (result.colours.length <= settings.colours) return result
  }
  return illustrate(flattened(settings.colours), settings)
}
