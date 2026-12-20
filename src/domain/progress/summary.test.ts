import { expect, it } from 'vitest'
import type { Chart, Counter } from '../types'
import { startAtRow } from './counter'
import { finishRow, initialProgress } from './progress'
import { chartFraction, summarize } from './summary'

const chart = (id: string, rows: number, stitches: number) =>
  ({ id, rows, stitches, firstRowEdge: 'bottom', stitchNumberingSide: 'right', firstRowDirection: 'rtl', alternating: true }) as Chart
const small = chart('small', 2, 10)
const large = chart('large', 8, 10)
const done = (c: Chart) => ({
  ...initialProgress(c.id),
  completedRows: Array.from({ length: c.rows }, (_, i) => i + 1),
  currentRow: c.rows,
  stitchesDone: c.stitches,
})

it('counts the stitches of the current row', () => {
  expect(chartFraction({ ...finishRow(initialProgress('small'), small), stitchesDone: 5 }, small)).toBe(0.75)
  expect(chartFraction(done(small), small)).toBe(1)
})

it('weighs charts by their size and continues with the one in progress', () => {
  const started = { ...initialProgress('large'), completedRows: [1, 2], currentRow: 3 }
  const s = summarize([{ chart: small, progress: initialProgress('small') }, { chart: large, progress: started }])
  expect(s).toMatchObject({ percent: 20, finished: false })
  expect(s.current).toMatchObject({ chart: { id: 'large' } })
})

it('reaches 100 percent only when every chart is finished', () => {
  const almost = { ...done(large), completedRows: [1, 2, 3, 4, 5, 6, 7], stitchesDone: 9.99 }
  expect(summarize([{ chart: small, progress: done(small) }, { chart: large, progress: almost }]).percent).toBe(99)
  expect(summarize([{ chart: small, progress: done(small) }])).toMatchObject({ percent: 100, finished: true, current: null })
  expect(summarize([])).toEqual({ fraction: null, percent: null, finished: false, current: null })
})

/** A counter in a row, with all rows before it complete. */
const counted = (id: string, row: number, numbers: Partial<Counter> = {}) =>
  ({ counter: { id, projectId: 'p', name: id, order: 0, ...numbers } as Counter, progress: startAtRow(id, row) })

it('weighs by rows once there are counters, also the charts', () => {
  const wide = chart('wide', 10, 1000)
  const charts = [{ chart: small, progress: done(small) }, { chart: wide, progress: initialProgress('wide') }]
  expect(summarize(charts).percent).toBe(0)
  // 2 of 12 rows, and then 2 + 9 of 12 + 18.
  expect(summarize(charts, [counted('endless', 1)]).percent).toBe(16)
  expect(summarize(charts, [counted('sleeve', 10, { rows: 18 })]).percent).toBe(36)
  // A row that is half done counts as a half, where stitches are counted.
  const body = counted('body', 2, { rows: 4, stitches: 10 })
  expect(summarize([], [{ ...body, progress: { ...body.progress, stitchesDone: 5 } }]).fraction).toBe(0.375)
})

it('is finished only with all counters, and never with one that has no end', () => {
  const chartDone = { chart: small, progress: done(small) }
  const sleeve = counted('sleeve', 5, { rows: 4 })
  expect(summarize([chartDone], [sleeve])).toEqual({ fraction: 1, percent: 100, finished: true, current: null })
  expect(summarize([], [sleeve])).toMatchObject({ percent: 100, finished: true })
  const last = counted('cuff', 500, { rows: 500 })
  expect(summarize([chartDone], [sleeve, last])).toMatchObject({ percent: 99, finished: false, current: last })
  const scarf = counted('scarf', 1999)
  expect(summarize([chartDone], [sleeve, scarf])).toMatchObject({ percent: 100, finished: false, current: scarf })
  expect(summarize([], [scarf])).toEqual({ fraction: null, percent: null, finished: false, current: scarf })
  // More rows than its end, after it became shorter: no more than all of them.
  expect(summarize([], [counted('a', 90, { rows: 84 }), counted('b', 1, { rows: 84 })]).percent).toBe(50)
})

it('continues with what is in progress, charts first', () => {
  const fresh = { chart: small, progress: initialProgress('small') }
  const begun = { chart: large, progress: startAtRow('large', 2) }
  const [first, second] = [counted('first', 1, { rows: 9 }), counted('second', 3)]
  expect(summarize([fresh], [first, second]).current).toBe(second)
  expect(summarize([fresh, begun], [first, second]).current).toBe(begun)
  expect(summarize([fresh], [first]).current).toBe(fresh)
})
