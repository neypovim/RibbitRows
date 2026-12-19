import type { Averaged } from './average'
import { distance, type Lab } from './lab'

/** Colors closer than this count as the same background. */
const TOLERANCE = 12 ** 2

/**
 * Marks the background: cells in the main color of the border that are connected to the border.
 * The same color inside the subject, like the white of an eye, is kept.
 */
export function findBackground({ stitches, rows, clear }: Omit<Averaged, 'rgb'>, labs: Lab[]): Uint8Array {
  const border: number[] = []
  for (let i = 0; i < clear.length; i++) {
    const column = i % stitches
    if (i < stitches || i >= clear.length - stitches || column === 0 || column === stitches - 1) border.push(i)
  }

  const found = Uint8Array.from(clear)
  const candidates = new Map<string, { lab: Lab; weight: number }>()
  for (const i of border) {
    if (clear[i]) continue
    const key = labs[i]!.join()
    const known = candidates.get(key)
    if (known) known.weight++
    else candidates.set(key, { lab: labs[i]!, weight: 1 })
  }
  const colours = [...candidates.values()]
  let main: Lab | null = null
  let most = 0
  for (const { lab } of colours) {
    const similar = colours.reduce((sum, c) => (distance(lab, c.lab) <= TOLERANCE ? sum + c.weight : sum), 0)
    if (similar > most) [main, most] = [lab, similar]
  }
  if (!main) return found

  const colour = main
  const matches = (i: number) => clear[i] === 1 || distance(labs[i]!, colour) <= TOLERANCE
  const visited = new Uint8Array(clear.length)
  const queue = border.filter(matches)
  for (const i of queue) visited[i] = 1
  for (let i = queue.pop(); i !== undefined; i = queue.pop()) {
    found[i] = 1
    const column = i % stitches
    for (const next of [i - stitches, i + stitches, column > 0 ? i - 1 : -1, column < stitches - 1 ? i + 1 : -1]) {
      if (next < 0 || next >= stitches * rows || visited[next] || !matches(next)) continue
      visited[next] = 1
      queue.push(next)
    }
  }
  return found
}
