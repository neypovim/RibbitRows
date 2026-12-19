import { describe, expect, it } from 'vitest'
import type { GridLayout } from '../types'
import { UNDO_LIMIT, pushUndo } from './history'
import { addStitch, finishRow, fitProgress, initialProgress, isFinished, jumpTo, removeStitch } from './progress'

const g: GridLayout = {
  rows: 4,
  stitches: 3,
  firstRowEdge: 'bottom',
  stitchNumberingSide: 'right',
  firstRowDirection: 'rtl',
  alternating: true,
}
const start = initialProgress('c')

describe('progress', () => {
  it('completes a row with its last stitch and starts the next', () => {
    let p = addStitch(addStitch(start, g), g)
    expect(p).toMatchObject({ currentRow: 1, stitchesDone: 2, completedRows: [] })
    p = addStitch(p, g)
    expect(p).toMatchObject({ currentRow: 2, stitchesDone: 0, completedRows: [1] })
  })

  it('steps back over a row boundary', () => {
    const p = removeStitch(finishRow(start, g), g)
    expect(p).toMatchObject({ currentRow: 1, stitchesDone: 2, completedRows: [] })
    expect(removeStitch(start, g)).toBe(start)
  })

  it('does not step back into a row that was skipped', () => {
    const p = { ...start, currentRow: 3 }
    expect(removeStitch(p, g)).toBe(p)
  })

  it('counts a tapped stitch in working order', () => {
    expect(jumpTo(start, g, { row: 1, stitch: 1 })).toMatchObject({ currentRow: 1, stitchesDone: 1 })
    // Row 2 is worked from stitch 3 down to stitch 1.
    expect(jumpTo(start, g, { row: 2, stitch: 3 })).toMatchObject({ currentRow: 2, stitchesDone: 1 })
  })

  it('leaves skipped rows incomplete and returns to them at the end', () => {
    let p = jumpTo(start, g, { row: 3, stitch: 1 })
    expect(p.completedRows).toEqual([])
    p = finishRow(finishRow(p, g), g)
    expect(p).toMatchObject({ completedRows: [3, 4], currentRow: 1 })
  })

  it('reopens a completed row when it is tapped', () => {
    const p = jumpTo(finishRow(start, g), g, { row: 1, stitch: 2 })
    expect(p).toMatchObject({ completedRows: [], currentRow: 1, stitchesDone: 2 })
  })

  it('stops at the end, and can step back from there', () => {
    let p = start
    for (let i = 0; i < 4; i++) p = finishRow(p, g)
    expect(isFinished(p, g)).toBe(true)
    expect(addStitch(p, g)).toBe(p)
    expect(finishRow(p, g)).toBe(p)
    expect(removeStitch(p, g)).toMatchObject({ completedRows: [1, 2, 3], currentRow: 4, stitchesDone: 2 })
  })

  it('stays valid when the grid shrinks', () => {
    const p = { ...start, completedRows: [1, 4], currentRow: 3, stitchesDone: 2 }
    expect(fitProgress(p, { ...g, rows: 2, stitches: 2 })).toMatchObject({ completedRows: [1], currentRow: 2, stitchesDone: 0 })
    expect(fitProgress(p, { ...g, rows: 1 })).toMatchObject({ completedRows: [1], currentRow: 1, stitchesDone: 3 })
  })

  it('moves on when a finished chart grows', () => {
    const done = { ...start, completedRows: [1, 2, 3, 4], currentRow: 4, stitchesDone: 3 }
    expect(fitProgress(done, { ...g, rows: 6 })).toMatchObject({ currentRow: 5, stitchesDone: 0 })
  })
})

it('keeps a limited undo history', () => {
  let h: (typeof start)[] = []
  for (let i = 0; i < UNDO_LIMIT + 5; i++) h = pushUndo(h, { ...start, stitchesDone: i })
  expect(h).toHaveLength(UNDO_LIMIT)
  expect(h.at(-1)?.stitchesDone).toBe(UNDO_LIMIT + 4)
})
