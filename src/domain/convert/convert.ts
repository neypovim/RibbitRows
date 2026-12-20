import type { Averaged } from './average'
import { findBackground } from './background'
import { LINEAR, linearToLab, nearest, rgbToLab, type Lab } from './lab'
import { chooseColours, mergeClose, type Weighted } from './quantize'
import type { Rgb } from '../cells/pixels'
import type { Craft } from '../types'

export const MIN_COLOURS = 2
/** Embroidery often needs many threads. The editor takes as many. */
export const MAX_COLOURS: Record<Craft, number> = { knitting: 12, embroidery: 32 }

/** Flat colors, or many shades. They need different ways to be converted. */
export type Mode = 'illustration' | 'photo'

export interface ConvertSettings {
  mode: Mode
  stitches: number
  rows: number
  colours: number
  /** Only for photos. */
  dither: boolean
  /** Only for illustrations: how thin a line may be, from 0 to 100. */
  detail: number
  emptyBackground: boolean
}

export interface Converted {
  /** Like #9bd36a, the most used first. */
  colours: string[]
  /** One byte per cell: 0 is empty, n is the nth color. */
  data: Uint8Array<ArrayBuffer>
}

const toHex = (rgb: Rgb) => `#${rgb.map((n) => n.toString(16).padStart(2, '0')).join('')}`

/** Gives every cell the closest color and hands the difference on to its neighbours (Floyd-Steinberg). */
function dither({ stitches, rows, rgb }: Averaged, empty: Uint8Array, palette: Rgb[], labs: Lab[]): Uint8Array {
  const light = Float64Array.from(rgb, (n) => LINEAR[n]!)
  const out = new Uint8Array(rows * stitches)
  for (let row = 0; row < rows; row++) {
    // Every other row goes backwards, so the pattern does not lean to one side.
    const step = row % 2 === 0 ? 1 : -1
    for (let n = 0; n < stitches; n++) {
      const column = step === 1 ? n : stitches - 1 - n
      const cell = row * stitches + column
      if (empty[cell]) continue
      const wanted = [0, 1, 2].map((c) => Math.min(Math.max(light[cell * 3 + c]!, 0), 1)) as Lab
      const chosen = nearest(linearToLab(...wanted), labs)
      out[cell] = chosen + 1
      const share = (dx: number, dy: number, part: number) => {
        const x = column + dx * step
        if (x < 0 || x >= stitches || row + dy >= rows) return
        const target = (row + dy) * stitches + x
        for (let c = 0; c < 3; c++) light[target * 3 + c]! += (wanted[c]! - LINEAR[palette[chosen]![c]!]!) * part
      }
      share(1, 0, 7 / 16)
      share(-1, 1, 3 / 16)
      share(0, 1, 5 / 16)
      share(1, 1, 1 / 16)
    }
  }
  return out
}

/** Turns an averaged picture into cells with few colors. The same input always gives the same result. */
export function convert(averaged: Averaged, settings: Pick<ConvertSettings, 'colours' | 'dither' | 'emptyBackground'>): Converted {
  const { rgb, clear } = averaged
  // Pictures repeat the same colors a lot, so each one is only looked at once.
  const known = new Map<number, { lab: Lab; weight: number; index: number }>()
  const cells = Array.from(clear, (_, i) => {
    const [r, g, b] = [rgb[i * 3]!, rgb[i * 3 + 1]!, rgb[i * 3 + 2]!]
    const key = (r << 16) | (g << 8) | b
    let entry = known.get(key)
    if (!entry) known.set(key, (entry = { lab: rgbToLab([r, g, b]), weight: 0, index: 0 }))
    return entry
  })
  const empty = settings.emptyBackground ? findBackground(averaged, cells.map((c) => c.lab)) : clear
  cells.forEach((entry, i) => {
    if (!empty[i]) entry.weight++
  })
  // The background is left out, so it does not use up one of the colors.
  const points: Weighted[] = [...known.values()].filter((c) => c.weight > 0)
  const chosen = chooseColours(points, settings.colours).map((rgb) => ({ rgb, lab: rgbToLab(rgb), weight: 0 }))
  const all = chosen.map((c) => c.lab)
  for (const { lab, weight } of points) chosen[nearest(lab, all)]!.weight += weight
  const merged = mergeClose(chosen)
  const palette = merged.map((c) => c.rgb)
  const labs = merged.map((c) => c.lab)

  let data: Uint8Array
  if (settings.dither) {
    data = dither(averaged, empty, palette, labs)
  } else {
    for (const entry of known.values()) if (entry.weight > 0) entry.index = nearest(entry.lab, labs) + 1
    data = Uint8Array.from(cells, (entry, i) => (empty[i] ? 0 : entry.index))
  }

  return byUse(palette, data)
}

/** Leaves out colors that no cell has, and puts the most used ones first. */
export function byUse(palette: Rgb[], data: Uint8Array): Converted {
  const counts = new Uint32Array(palette.length + 1)
  for (const n of data) counts[n]!++
  const order = palette.map((_, i) => i + 1).filter((n) => counts[n]! > 0).sort((a, b) => counts[b]! - counts[a]! || a - b)
  const renumbered = new Uint8Array(palette.length + 1)
  order.forEach((n, i) => (renumbered[n] = i + 1))
  return { colours: order.map((n) => toHex(palette[n - 1]!)), data: Uint8Array.from(data, (n) => renumbered[n]!) }
}
