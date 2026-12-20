import { countCells } from '../cells/editor'
import { sameThread } from '../cells/threads'
import { parseDecimal } from '../decimal'
import type { Chart, ChartCells, Thread } from '../types'

/**
 * Everything that the estimate rests on. Starting values: they will be tuned by comparing with finished projects.
 * Raise CROSS_STITCH_VERSION whenever a change here gives another result for the same inputs.
 */
export const CROSS_STITCH = {
  /** Fact. The count of a fabric is per inch. */
  mmPerInch: 25.4,
  /**
   * Thread for one full cross, in sides of a cell, for each strand. Geometry: two diagonals on the front (2√2).
   * Assumption: stitched in rows, there and back, which leaves two upright stitches (2) on the back.
   */
  sidesPerCross: 2 * Math.SQRT2 + 2,
  /** Assumption, in percent: ends, starts and mistakes. Only the value to start with, which the user can change. */
  wastePercent: 30,
  /** Assumption, in percent: tension and ways between areas. Fixed. Added to the lower estimate to get the upper one. */
  extraPercent: 25,
  /** A usual skein of embroidery floss. Values to start with. */
  skeinMeters: 8,
  skeinStrands: 6,
} as const

/** The formulas and constants above. Saved with every calculation. */
export const CROSS_STITCH_VERSION = 1

/** As typed, so that half a number is not lost. */
export interface CrossStitchForm {
  /** Threads or squares of the fabric per inch. */
  fabricCount: string
  /** Threads of the fabric that a cross goes over: 1 on Aida, usually 2 on linen. */
  over: string
  strands: string
  waste: string
  skeinMeters: string
  skeinStrands: string
}
export type CrossStitchField = keyof CrossStitchForm

export const DEFAULT_CROSS_STITCH: CrossStitchForm = {
  fabricCount: '14',
  over: '1',
  strands: '2',
  waste: String(CROSS_STITCH.wastePercent),
  skeinMeters: String(CROSS_STITCH.skeinMeters),
  skeinStrands: String(CROSS_STITCH.skeinStrands),
}

export const CROSS_STITCH_LIMITS: Record<CrossStitchField, { min: number; max: number; whole: boolean }> = {
  fabricCount: { min: 5, max: 60, whole: false },
  over: { min: 1, max: 4, whole: true },
  strands: { min: 1, max: 12, whole: true },
  waste: { min: 0, max: 100, whole: false },
  skeinMeters: { min: 1, max: 1000, whole: false },
  skeinStrands: { min: 1, max: 24, whole: true },
}
export const CROSS_STITCH_FIELDS = Object.keys(CROSS_STITCH_LIMITS) as CrossStitchField[]

/** The crosses of one color, copied from a chart. */
export interface CountLine {
  /** May be empty. Then it goes by its place in the list. */
  name: string
  color?: string
  thread?: Thread
  count: number
}

/** One line for every color of the palette, or for every thread that was typed in. */
export function countLines(chart: Chart, cells: Pick<ChartCells, 'palette' | 'data'> | undefined): CountLine[] {
  if (chart.source === 'image')
    return (chart.threads ?? []).map(({ name, thread, count }) => ({ name, ...(thread && { thread }), count }))
  if (!cells) return []
  const counts = countCells(cells.data, cells.palette.length)
  return cells.palette.map(({ name, color, thread }, i) => ({ name, ...(color && { color }), ...(thread && { thread }), count: counts[i + 1]! }))
}

export const sameLines = (a: CountLine[], b: CountLine[]) =>
  a.length === b.length &&
  a.every((line, i) => line.name === b[i]!.name && line.color === b[i]!.color && line.count === b[i]!.count && sameThread(line.thread, b[i]!.thread))

export const sameForm = (a: CrossStitchForm, b: CrossStitchForm) => CROSS_STITCH_FIELDS.every((field) => a[field] === b[field])

export interface Estimate {
  /** Taken from the skein, with all its strands. */
  meters: number
  skeins: number
}

export interface ThreadEstimate {
  /** The lines that are stitched with this thread, by their place in the list. */
  lines: number[]
  thread?: Thread
  crosses: number
  lower: Estimate
  /** The one to buy by. */
  upper: Estimate
}

export interface CrossStitchEvaluation {
  /** The fields that are empty or wrong. */
  wrong: CrossStitchField[]
  /** Null if a field is wrong. Colors without crosses are left out. */
  threads: ThreadEstimate[] | null
  /** Whole skeins of all threads together. */
  total: { lower: number; upper: number }
}

/** Reads all fields, or names the ones that make no sense. */
function readForm(form: CrossStitchForm): { wrong: CrossStitchField[]; numbers: Record<CrossStitchField, number> } {
  const numbers = {} as Record<CrossStitchField, number>
  const wrong = CROSS_STITCH_FIELDS.filter((field) => {
    const { min, max, whole } = CROSS_STITCH_LIMITS[field]
    const n = (numbers[field] = parseDecimal(form[field]))
    return !(n >= min && n <= max && (!whole || Number.isInteger(n)))
  })
  return { wrong, numbers }
}

export function evaluateCrossStitch(form: CrossStitchForm, lines: CountLine[]): CrossStitchEvaluation {
  const { wrong, numbers: n } = readForm(form)
  if (wrong.length > 0) return { wrong, threads: null, total: { lower: 0, upper: 0 } }

  // The same code is the same thread, so its crosses are added up before rounding.
  const groups: Pick<ThreadEstimate, 'lines' | 'thread' | 'crosses'>[] = []
  lines.forEach(({ thread, count }, i) => {
    if (count === 0) return
    const known = thread && groups.find((g) => sameThread(g.thread, thread))
    if (known) {
      known.lines.push(i)
      known.crosses += count
    } else groups.push({ lines: [i], ...(thread && { thread }), crosses: count })
  })

  const cell = (CROSS_STITCH.mmPerInch * n.over) / n.fabricCount
  const metersPerCross = ((cell * CROSS_STITCH.sidesPerCross) / 1000) * (n.strands / n.skeinStrands)
  const estimate = (meters: number): Estimate => ({ meters, skeins: Math.ceil(meters / n.skeinMeters) })
  const threads = groups.map((group): ThreadEstimate => {
    const lower = group.crosses * metersPerCross * (1 + n.waste / 100)
    return { ...group, lower: estimate(lower), upper: estimate(lower * (1 + CROSS_STITCH.extraPercent / 100)) }
  })
  const sum = (end: 'lower' | 'upper') => threads.reduce((all, t) => all + t[end].skeins, 0)
  return { wrong, threads, total: { lower: sum('lower'), upper: sum('upper') } }
}
