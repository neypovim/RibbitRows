import { describe, expect, it } from 'vitest'
import type { GridLayout, RowMark, RowProgress } from '../types'
import { dismiss, dismissedAfterMove, listMarks, marksAt, nextMarks, openMarks, passedRows, rowsOf, rowsText, type Dismissed } from './marks'
import { addStitch, finishRow, initialProgress, jumpTo, removeStitch } from './progress'

const g: GridLayout = { rows: 50, stitches: 3, firstRowEdge: 'bottom', stitchNumberingSide: 'right', firstRowDirection: 'rtl', alternating: false }
const once = (row: number, id = `once ${row}`): RowMark => ({ id, text: id, row })
const every = (n: number, from = n, to?: number): RowMark => ({ id: `every ${n}`, text: 'increase', every: n, from, ...(to !== undefined && { to }) })
/** All rows below `row` are complete. */
const at = (row: number, stitchesDone = 0): RowProgress => ({
  ...initialProgress('c'), completedRows: Array.from({ length: row - 1 }, (_, i) => i + 1), currentRow: row, stitchesDone,
})
const tap = (p: RowProgress, row: number, stitch: number) => jumpTo(p, g, { row, stitch })

describe('rows of a mark', () => {
  it('are shortened, and have no last one without an end', () => {
    expect(rowsText(every(6), 30)).toBe('6, 12, 18, 24, 30')
    expect(rowsText(every(6), 116)).toBe('6, 12, 18, …, 114')
    expect(rowsText(every(6), 116, 100)).toBe('106, 112, 118, …, 214')
    expect(rowsText(every(6), undefined)).toBe('6, 12, 18, …')
    expect(rowsText(every(6, 6, 18), undefined)).toBe('6, 12, 18')
    expect(rowsText(once(700), undefined)).toBe('700')
    expect(rowsText(once(700), 116)).toBe('')
    // It really has none: the mark is found in every row that can be counted.
    expect(openMarks([every(6)], new Map(), 1998)).toHaveLength(1)
  })
  it('repeat from the first row to the last one, both included', () => {
    expect(rowsOf(every(6), 20)).toEqual([6, 12, 18])
    expect(rowsOf(every(6), 18)).toEqual([6, 12, 18])
    expect(rowsOf(every(6), 17)).toEqual([6, 12])
    expect(rowsOf(every(6, 20, 32), 50)).toEqual([20, 26, 32])
    expect(rowsOf(every(6, 20, 31), 50)).toEqual([20, 26])
    expect(rowsOf(every(6, 1, 1), 50)).toEqual([1])
  })
  it('are none beyond the chart', () => {
    expect(rowsOf(once(50), 50)).toEqual([50])
    expect(rowsOf(once(51), 50)).toEqual([])
    expect(rowsOf(every(6, 60), 50)).toEqual([])
  })
  it('are the same as the rows where the mark is found', () => {
    for (const mark of [once(1), once(50), every(2), every(7, 3), every(6, 20, 32), every(50)])
      expect(Array.from({ length: 50 }, (_, i) => i + 1).filter((r) => marksAt([mark], r).length > 0)).toEqual(rowsOf(mark, 50))
  })
  it('may have several marks', () => {
    expect(marksAt([once(12), every(6), once(13)], 12).map((m) => m.id)).toEqual(['once 12', 'every 6'])
  })
})

it('finds what comes next', () => {
  const marks = [once(40), every(6, 6, 36)]
  expect(nextMarks(marks, 5, 50)).toEqual({ row: 6, marks: [marks[1]] })
  expect(nextMarks(marks, 6, 50)?.row).toBe(12)
  expect(nextMarks(marks, 36, 50)).toEqual({ row: 40, marks: [marks[0]] })
  expect(nextMarks(marks, 40, 50)).toBeNull()
  expect(nextMarks(marks, 36, 39)).toBeNull()
})

describe('passed marks', () => {
  const marks = [once(40), every(6, 41)]
  const passed = (before: RowProgress, after: RowProgress) => passedRows(marks, before, after)

  it('are none when working row by row', () => {
    expect(passed(at(39), finishRow(at(39), g))).toEqual([])
    expect(passed(at(40), finishRow(at(40), g))).toEqual([])
    expect(passed(at(40, 2), addStitch(at(40, 2), g))).toEqual([])
    expect(passed(at(41), removeStitch(at(41), g))).toEqual([])
  })
  it('are those between the two rows of a jump', () => {
    expect(passed(at(38), tap(at(38), 48, 1))).toEqual([40, 41, 47])
    // The marks of the row itself are shown because it is the current one.
    expect(passed(at(38), tap(at(38), 40, 1))).toEqual([])
    expect(passed(at(40), tap(at(40), 41, 1))).toEqual([])
    expect(passed(at(48), tap(at(48), 38, 1))).toEqual([])
  })
  it('include a row that was completed by tapping its last stitch', () => {
    const after = tap(at(39), 40, 3)
    expect(after.currentRow).toBe(41)
    expect(passed(at(39), after)).toEqual([40])
    // The last row of the chart, after which the skipped rows come next.
    const last = passedRows([once(50), once(45)], at(39), tap(at(39), 50, 3))
    expect(last).toEqual([50])
    // A skipped row, far below the current one.
    const gap = { ...at(48), completedRows: at(48).completedRows.filter((r) => r !== 40) }
    expect(passed(gap, tap(gap, 40, 3))).toEqual([40])
  })
  it('leave out rows that were complete before', () => {
    const ahead = { ...at(39), completedRows: [...at(39).completedRows, 40, 41] }
    expect(finishRow(ahead, g).currentRow).toBe(42)
    expect(passed(ahead, finishRow(ahead, g))).toEqual([])
    expect(passed(ahead, tap(ahead, 48, 1))).toEqual([47])
  })
})

describe('the list in a banner', () => {
  it('has the three most recent marks and counts the others', () => {
    const marks = [every(2)]
    const rows = passedRows(marks, at(1), jumpTo(at(1), { ...g, rows: 300 }, { row: 251, stitch: 1 }))
    expect(rows).toHaveLength(125)
    const { items, more } = listMarks(marks, rows)
    expect(items.map((i) => i.row)).toEqual([250, 248, 246])
    expect(more).toBe(122)
  })
  it('is complete if there are few', () => {
    const marks = [once(40), every(6, 41)]
    expect(listMarks(marks, [40, 41, 47])).toEqual({ items: [{ row: 47, mark: marks[1] }, { row: 41, mark: marks[1] }, { row: 40, mark: marks[0] }], more: 0 })
    expect(listMarks(marks, [])).toEqual({ items: [], more: 0 })
  })
  it('counts marks, not rows', () => {
    expect(listMarks(['a', 'b', 'c', 'd', 'e'].map((id) => once(7, id)), [7])).toMatchObject({ items: [{ row: 7 }, { row: 7 }, { row: 7 }], more: 2 })
  })
})

describe('dismissed marks', () => {
  const marks = [once(40)]
  const none: Dismissed = new Map()
  const shown = (d: Dismissed, row: number) => openMarks(marks, d, row).length === 1
  /** What is dismissed after visiting these rows one after the other. */
  const visit = (d: Dismissed, ...rows: number[]) => rows.reduce(dismissedAfterMove, d)
  const dismissed = dismiss(none, 40, marks)

  it('show on their row only, until they are dismissed', () => {
    expect([39, 40, 41].map((r) => shown(none, r))).toEqual([false, true, false])
    expect(shown(dismissed, 40)).toBe(false)
  })
  it('stay away after stepping back from the next row', () => {
    expect(shown(visit(dismissed, 41, 40), 40)).toBe(false)
    expect(shown(visit(dismissed, 41, 42, 41, 40), 40)).toBe(false)
  })
  it('come back when the row is really reached again', () => {
    expect(shown(visit(dismissed, 39, 40), 40)).toBe(true)
    expect(shown(visit(dismissed, 41, 10, 40), 40)).toBe(true)
  })
  it('do not hide a mark that was added to the same row later', () => {
    expect(openMarks([...marks, once(40, 'new')], dismissed, 40).map((m) => m.id)).toEqual(['new'])
  })
  it('are kept apart by row, also for a repeating mark', () => {
    const repeating = [every(6)]
    const six = dismiss(none, 6, repeating)
    expect(openMarks(repeating, six, 12)).toHaveLength(1)
    const both = dismiss(visit(six, 12), 12, repeating)
    expect(openMarks(repeating, both, 6)).toHaveLength(0)
    expect(openMarks(repeating, visit(both, 6, 12), 12)).toHaveLength(1)
  })
})
