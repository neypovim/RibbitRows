import { describe, expect, it } from 'vitest'
import type { Chart } from '../types'
import { CROSS_STITCH_FIELDS, countLines, DEFAULT_CROSS_STITCH, evaluateCrossStitch, sameLines, type CountLine, type CrossStitchForm } from './crossStitch'

const withCode = (code: string) => ({ brand: 'dmc' as const, code })
const line = (count: number, code?: string): CountLine => ({ name: '', ...(code && { thread: withCode(code) }), count })
const evaluate = (lines: CountLine[], changes: Partial<CrossStitchForm> = {}) => evaluateCrossStitch({ ...DEFAULT_CROSS_STITCH, ...changes }, lines)
const one = (count: number, changes: Partial<CrossStitchForm> = {}) => evaluate([line(count)], changes).threads![0]!
/** The most crosses that one skein is enough for, at each end. */
const perSkein = (changes: Partial<CrossStitchForm>) => {
  const { lower, upper } = one(1000, changes)
  return [lower, upper].map(({ meters }) => Math.floor((8 / meters) * 1000))
}

describe('thread for crosses', () => {
  it('follows from the geometry on 14 count with 2 strands', () => {
    // A cell is 25.4 / 14 = 1.814 mm, and a cross takes 4.828 of them: 8.76 mm for each of 2 strands.
    // 1000 crosses are 17.52 m of a single strand, or 2.920 m of a skein with 6 strands.
    const bare = one(1000, { waste: '0' })
    expect(bare.lower.meters).toBeCloseTo(2.92, 3)
    expect(bare.upper.meters).toBeCloseTo(2.92 * 1.25, 3)
    const { lower, upper } = one(1000)
    expect(lower.meters).toBeCloseTo(3.796, 3)
    expect(upper.meters).toBeCloseTo(4.745, 3)
    expect([lower.skeins, upper.skeins]).toEqual([1, 1])
  })
  it('gives the crosses of one skein for usual fabrics', () => {
    expect(['11', '14', '16', '18'].map((fabricCount) => perSkein({ fabricCount }))).toEqual([[1655, 1324], [2107, 1685], [2408, 1926], [2709, 2167]])
  })
  it('depends on every input', () => {
    const { meters } = one(1000).lower
    expect(one(1000, { fabricCount: '28', over: '2' }).lower.meters).toBeCloseTo(meters, 9)
    expect(one(1000, { strands: '3' }).lower.meters).toBeCloseTo(meters * 1.5, 9)
    expect(one(1000, { skeinStrands: '12' }).lower.meters).toBeCloseTo(meters / 2, 9)
    expect(one(1000, { waste: '56' }).lower.meters).toBeCloseTo(meters * 1.2, 9)
    expect(one(5000, { skeinMeters: '20,5' }).upper.skeins).toBe(Math.ceil((meters * 5 * 1.25) / 20.5))
  })
})

describe('skeins', () => {
  it('are rounded up', () => {
    expect([1, 1685, 1686, 3371, 3372].map((n) => one(n).upper.skeins)).toEqual([1, 1, 2, 2, 3])
    expect([2107, 2108].map((n) => one(n).lower.skeins)).toEqual([1, 2])
  })
  it('are counted after adding up the same code, however it is written', () => {
    const { threads, total } = evaluate([line(1000, 'Blanc'), line(500, '310'), line(600, 'BLANC'), line(100)])
    expect(threads!.map((t) => [t.lines, t.crosses, t.upper.skeins])).toEqual([[[0, 2], 1600, 1], [[1], 500, 1], [[3], 100, 1]])
    expect(total.upper).toBe(3)
    // Without codes, nothing says that they are the same.
    expect(evaluate([line(1000), line(600)]).total.upper).toBe(2)
  })
  it('are added up for all threads, and colors without crosses are left out', () => {
    const { threads, total } = evaluate([line(2000, '1'), line(0, '2'), line(4000, '3')])
    expect(threads!.map((t) => t.lines)).toEqual([[0], [2]])
    expect(total).toEqual({ lower: 1 + 2, upper: 2 + 3 })
    expect(evaluate([])).toEqual({ wrong: [], threads: [], total: { lower: 0, upper: 0 } })
  })
})

it('names the fields that are empty or make no sense', () => {
  expect(evaluate([line(5)], { fabricCount: '', strands: '1,5', waste: '101' })).toMatchObject({ wrong: ['fabricCount', 'strands', 'waste'], threads: null })
  const empty = Object.fromEntries(CROSS_STITCH_FIELDS.map((f) => [f, ''])) as unknown as CrossStitchForm
  expect(evaluate([], empty).wrong).toEqual(CROSS_STITCH_FIELDS)
  expect(evaluate([], { waste: '0', fabricCount: '13,5' }).wrong).toEqual([])
})

describe('counts of a chart', () => {
  const base = { id: 'c', projectId: 'p', name: '', order: 0, rows: 2, stitches: 3 }
  it('come from its cells, for every color', () => {
    const palette = [{ id: 'a', name: 'ink', color: '#000000', thread: withCode('310') }, { id: 'b', name: '', symbol: 'x' }]
    const lines = countLines({ ...base, source: 'cells' } as Chart, { palette, data: Uint8Array.from([0, 1, 1, 2, 1, 0]) })
    expect(lines).toEqual([{ name: 'ink', color: '#000000', thread: withCode('310'), count: 3 }, { name: '', count: 1 }])
  })
  it('come from the typed threads, if it is an image', () => {
    expect(countLines({ ...base, source: 'image', threads: [{ id: 'x', name: '●', thread: withCode('310'), count: 12 }] } as unknown as Chart, undefined)).toEqual([{ name: '●', thread: withCode('310'), count: 12 }])
    expect(countLines({ ...base, source: 'image' } as Chart, undefined)).toEqual([])
  })
  it('are the same only with the same colors, threads and numbers', () => {
    const lines = [line(5, '310'), line(6)]
    expect(sameLines(lines, [line(5, '310'), line(6)])).toBe(true)
    for (const other of [[line(5, '310')], [line(5, '311'), line(6)], [line(5, '310'), line(7)], [line(6), line(5, '310')], [{ ...lines[0]!, color: '#000000' }, line(6)]])
      expect(sameLines(lines, other)).toBe(false)
  })
})
