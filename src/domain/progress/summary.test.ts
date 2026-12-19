import { expect, it } from 'vitest'
import type { Chart } from '../types'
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
  expect(s.current?.chart.id).toBe('large')
})

it('reaches 100 percent only when every chart is finished', () => {
  const almost = { ...done(large), completedRows: [1, 2, 3, 4, 5, 6, 7], stitchesDone: 9.99 }
  expect(summarize([{ chart: small, progress: done(small) }, { chart: large, progress: almost }]).percent).toBe(99)
  expect(summarize([{ chart: small, progress: done(small) }])).toMatchObject({ percent: 100, finished: true, current: null })
  expect(summarize([])).toMatchObject({ percent: 0, finished: false, current: null })
})
