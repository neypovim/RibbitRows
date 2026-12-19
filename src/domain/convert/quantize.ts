import type { Rgb } from '../cells/pixels'
import { distance, labToRgb, nearest, type Lab } from './lab'

export interface Weighted {
  lab: Lab
  /** How many cells have this color. */
  weight: number
}

const MAX_ROUNDS = 24
/** Squared. Colors closer than this look the same once they are knitted. */
const SAME = 6 ** 2

/** Joins colors that are almost the same, the closest ones first. The more common one stays. */
export function mergeClose<T extends Weighted>(colours: T[]): T[] {
  const left = [...colours]
  for (;;) {
    let least = SAME
    let pair: [number, number] | null = null
    for (let i = 0; i < left.length; i++)
      for (let j = i + 1; j < left.length; j++) {
        const d = distance(left[i]!.lab, left[j]!.lab)
        if (d < least) [least, pair] = [d, [i, j]]
      }
    if (!pair) return left
    const [a, b] = [left[pair[0]]!, left[pair[1]]!]
    left[pair[0]] = { ...(b.weight > a.weight ? b : a), weight: a.weight + b.weight }
    left.splice(pair[1], 1)
  }
}

function statistics(points: Weighted[]): { mean: Lab; spread: Lab } {
  const total = points.reduce((sum, p) => sum + p.weight, 0)
  const mean = [0, 1, 2].map((c) => points.reduce((sum, p) => sum + p.lab[c]! * p.weight, 0) / total) as Lab
  const spread = [0, 1, 2].map((c) => points.reduce((sum, p) => sum + (p.lab[c]! - mean[c]!) ** 2 * p.weight, 0)) as Lab
  return { mean, spread }
}

/** Splits the colors again and again along the axis where they differ most. */
function split(points: Weighted[], count: number): Lab[] {
  const boxes = [{ points, ...statistics(points) }]
  while (boxes.length < count) {
    let widest = -1
    let axis = 0
    let most = 1e-9
    boxes.forEach(({ spread }, i) =>
      spread.forEach((s, c) => {
        if (s > most) [widest, axis, most] = [i, c, s]
      }),
    )
    // Every box has a single color left.
    if (widest < 0) break
    const box = boxes[widest]!
    const low = box.points.filter((p) => p.lab[axis]! <= box.mean[axis]!)
    const high = box.points.filter((p) => p.lab[axis]! > box.mean[axis]!)
    if (low.length === 0 || high.length === 0) break
    boxes.splice(widest, 1, { points: low, ...statistics(low) }, { points: high, ...statistics(high) })
  }
  return boxes.map((b) => b.mean)
}

/** At most `count` colors that represent all the others. Nothing is random, so the result is always the same. */
export function chooseColours(points: Weighted[], count: number): Rgb[] {
  if (points.length === 0) return []
  let centres = split(points, count)
  let assigned = new Int32Array(points.length).fill(-1)
  for (let round = 0; round < MAX_ROUNDS; round++) {
    const next = Int32Array.from(points, (p) => nearest(p.lab, centres))
    if (next.every((n, i) => n === assigned[i])) break
    assigned = next
    const sums = centres.map(() => [0, 0, 0, 0])
    points.forEach(({ lab, weight }, i) => {
      const sum = sums[next[i]!]!
      for (let c = 0; c < 3; c++) sum[c]! += lab[c]! * weight
      sum[3]! += weight
    })
    centres = centres.map((centre, i) => {
      const [l, a, b, weight] = sums[i] as [number, number, number, number]
      return weight > 0 ? [l / weight, a / weight, b / weight] : centre
    })
  }
  const unique = new Map(centres.map(labToRgb).map((rgb) => [rgb.join(), rgb]))
  return [...unique.values()]
}
