import type { Rgb } from '../cells/pixels'

/** CIELAB with the D65 white point. Equal distances look about equally different. */
export type Lab = [number, number, number]

/** The amount of light for each sRGB byte, from 0 to 1. */
export const LINEAR = Float64Array.from({ length: 256 }, (_, i) => {
  const c = i / 255
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
})

export function toByte(linear: number): number {
  const c = Math.min(Math.max(linear, 0), 1)
  return Math.round(255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055))
}

const WHITE = [0.95047, 1, 1.08883] as const
const DELTA = 6 / 29
const f = (t: number) => (t > DELTA ** 3 ? Math.cbrt(t) : t / (3 * DELTA ** 2) + 4 / 29)
const inverse = (t: number) => (t > DELTA ? t ** 3 : 3 * DELTA ** 2 * (t - 4 / 29))

export function linearToLab(r: number, g: number, b: number): Lab {
  const x = f((0.4124564 * r + 0.3575761 * g + 0.1804375 * b) / WHITE[0])
  const y = f(0.2126729 * r + 0.7151522 * g + 0.072175 * b)
  const z = f((0.0193339 * r + 0.119192 * g + 0.9503041 * b) / WHITE[2])
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)]
}

export const rgbToLab = ([r, g, b]: Rgb): Lab => linearToLab(LINEAR[r]!, LINEAR[g]!, LINEAR[b]!)

export function labToRgb([l, a, b]: Lab): Rgb {
  const fy = (l + 16) / 116
  const x = WHITE[0] * inverse(fy + a / 500)
  const y = inverse(fy)
  const z = WHITE[2] * inverse(fy - b / 200)
  return [
    toByte(3.2404542 * x - 1.5371385 * y - 0.4985314 * z),
    toByte(-0.969266 * x + 1.8760108 * y + 0.041556 * z),
    toByte(0.0556434 * x - 0.2040259 * y + 1.0572252 * z),
  ]
}

/** Squared distance. */
export const distance = (p: Lab, q: Lab) => (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2

/** The index of the closest color; the first one if several are equally close. */
export function nearest(p: Lab, colours: readonly Lab[]): number {
  let best = 0
  let least = Infinity
  for (let i = 0; i < colours.length; i++) {
    const d = distance(p, colours[i]!)
    if (d < least) {
      least = d
      best = i
    }
  }
  return best
}
