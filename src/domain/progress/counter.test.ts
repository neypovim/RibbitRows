import { describe, expect, it } from 'vitest'
import type { Part } from '../calc/parts'
import { MAX_GRID, type Counter, type RowProgress } from '../types'
import { counterGrid, counterState, effectsOf, fitCounter, followPart, hasStarted, keepNumbers, listedCopies, partHasChanged, partName, partNews, startAtRow, takeOverPart } from './counter'
import { addStitch, finishRow, removeStitch } from './progress'

const shaped = { rows: 116 }
const straight = { rows: 180, stitches: 110 }
const open = {}
const at = (row: number, stitchesDone = 0): RowProgress => ({ ...startAtRow('c', row), stitchesDone })

describe('counting rows only', () => {
  it('takes a step for every row, and back', () => {
    const g = counterGrid(shaped)
    const p = finishRow(addStitch(at(1), g), g)
    expect(counterState(shaped, p)).toEqual({ row: 3, rows: 116, finished: false, fraction: 2 / 116 })
    expect(addStitch(p, g)).toEqual(finishRow(p, g))
    expect(counterState(shaped, removeStitch(p, g)).row).toBe(2)
    expect(removeStitch(at(1), g)).toEqual(at(1))
  })

  it('never tells about stitches, wherever it is', () => {
    const states = [at(1), at(50), at(116), finishRow(at(116), counterGrid(shaped))].flatMap((p) => [counterState(shaped, p), counterState(open, p)])
    for (const state of states) expect(Object.keys(state)).not.toContain('stitches')
    expect(states.map((s) => s.finished)).toEqual([false, false, false, false, false, false, true, false])
    expect(counterState(straight, at(3, 4)).stitches).toEqual({ done: 4, next: 5, total: 110 })
  })

  it('goes on without an end, up to the largest number of rows', () => {
    const g = counterGrid(open)
    expect(counterState(open, finishRow(at(900), g))).toEqual({ row: 901, finished: false, fraction: null })
    const last = finishRow(at(MAX_GRID), g)
    expect(counterState(open, last)).toEqual({ row: MAX_GRID, finished: false, fraction: null })
    expect(finishRow(last, g)).toBe(last)
    expect(counterState(open, removeStitch(last, g)).row).toBe(MAX_GRID)
  })
})

it('counts stitches from 1 in every row', () => {
  const g = counterGrid({ rows: 2, stitches: 3 })
  let p = at(1)
  const seen: string[] = []
  for (let i = 0; i < 6; i++) {
    const { row, stitches } = counterState({ rows: 2, stitches: 3 }, p)
    seen.push(`${row}:${stitches!.next}`)
    p = addStitch(p, g)
  }
  expect(seen).toEqual(['1:1', '1:2', '1:3', '2:1', '2:2', '2:3'])
  expect(counterState({ rows: 2, stitches: 3 }, p)).toEqual({ row: 2, rows: 2, stitches: { done: 3, next: 3, total: 3 }, finished: true, fraction: 1 })
})

it('starts in any row, and knows whether anything is counted', () => {
  expect(startAtRow('c', 4)).toEqual({ chartId: 'c', kind: 'rows', completedRows: [1, 2, 3], currentRow: 4, stitchesDone: 0 })
  expect([at(1), at(1, 1), at(2)].map(hasStarted)).toEqual([false, true, true])
})

it('tells the side of the row only if it is known', () => {
  const sides = (firstRowSide: 'right' | 'wrong') => [1, 2, 3].map((row) => counterState({ firstRowSide }, at(row)).side)
  expect(sides('right')).toEqual(['right', 'wrong', 'right'])
  expect(sides('wrong')).toEqual(['wrong', 'right', 'wrong'])
  expect(counterState({}, at(2))).not.toHaveProperty('side')
})

describe('another number of rows or stitches', () => {
  it('leaves progress alone that still fits', () => {
    for (const p of [at(1), at(90), at(180, 109)]) expect(fitCounter(p, straight)).toBe(p)
  })

  it('never loses a row: a shorter counter is finished, and goes on when it is longer again', () => {
    const p = at(90)
    const short = fitCounter(p, { rows: 84 })
    expect(short).toBe(p)
    expect(counterState({ rows: 84 }, short)).toEqual({ row: 90, rows: 84, finished: true, fraction: 1 })
    expect(finishRow(short, counterGrid({ rows: 84 }))).toBe(short)
    expect(counterState({ rows: 102 }, fitCounter(short, { rows: 102 }))).toMatchObject({ row: 90, finished: false })
    // Steps back are possible beyond the end, too.
    expect(removeStitch(short, counterGrid({ rows: 84 }))).toEqual(at(89))
    // In the last row, or just before it.
    expect(counterState({ rows: 90 }, fitCounter(p, { rows: 90 }))).toMatchObject({ row: 90, finished: false })
    expect(counterState({ rows: 89 }, fitCounter(p, { rows: 89 }))).toMatchObject({ row: 90, finished: true })
  })

  it('goes on after the last row if a finished counter gets longer, or has no end any more', () => {
    const done = finishRow(at(84), counterGrid({ rows: 84 }))
    expect(fitCounter(done, { rows: 102 })).toEqual(at(85))
    expect(fitCounter(done, {})).toEqual(at(85))
    expect(fitCounter(done, { rows: 80 })).toBe(done)
    expect(fitCounter(fitCounter(done, { rows: 80 }), { rows: 102 })).toEqual(at(85))
  })

  it('only touches the stitches of the current row', () => {
    expect(fitCounter(at(40, 100), { rows: 180, stitches: 90 })).toEqual(at(40, 89))
    expect(fitCounter(at(40, 100), { rows: 180 })).toEqual(at(40, 0))
    expect(fitCounter(at(40, 100), { rows: 180, stitches: 120 })).toEqual(at(40, 100))
    const done = finishRow(at(180), counterGrid(straight))
    expect(fitCounter(done, { rows: 180, stitches: 90 })).toEqual({ ...done, stitchesDone: 90 })
    expect(fitCounter(done, { rows: 180 })).toEqual({ ...done, stitchesDone: 1 })
  })

  it('can tell the effects before', () => {
    const none = { finishes: false, fewerStitches: 0, onlyRows: false }
    expect(effectsOf(at(40, 10), straight, { rows: 200, stitches: 120 })).toEqual(none)
    expect(effectsOf(at(90), shaped, { rows: 84 })).toEqual({ ...none, finishes: true })
    expect(effectsOf(at(40, 100), straight, { rows: 180, stitches: 90 })).toEqual({ ...none, fewerStitches: 11 })
    expect(effectsOf(at(40, 100), straight, { rows: 180 })).toEqual({ ...none, fewerStitches: 100, onlyRows: true })
    expect(effectsOf(finishRow(at(116), counterGrid(shaped)), shaped, { rows: 100 })).toEqual(none)
  })
})

it('gives every copy of a part a name, and does not list too many', () => {
  expect([partName('Sleeve', 1, 2), partName('Sleeve', 2, 2), partName('Body', 1, 1)]).toEqual(['Sleeve 1', 'Sleeve 2', 'Body'])
  expect(listedCopies(1, new Set())).toEqual([1])
  expect(listedCopies(2, new Set([2]))).toEqual([1, 2])
  expect(listedCopies(99, new Set())).toEqual([1, 2, 3, 4])
  expect(listedCopies(99, new Set([1, 2, 3, 4]))).toEqual([1, 2, 3, 4, 5])
  expect(listedCopies(99, new Set([40]))).toEqual([1, 2, 3, 4, 40])
  expect(listedCopies(5, new Set([1, 2, 3, 4, 5]))).toEqual([1, 2, 3, 4, 5])
})

describe('a part with other numbers', () => {
  const part = (rows: number, stitches?: number): Part => ({ pieceId: 'p', name: 'Back', copies: 1, rows, castOn: 110, bindOff: stitches ?? 60, ...(stitches !== undefined && { stitches }) })
  const source = { calculationId: 'a', pieceId: 'p', copy: 1, rows: 180, stitches: 110 }
  const back: Counter = { id: 'c', projectId: 'x', name: 'Back', order: 0, rows: 180, stitches: 110, source }

  it('is noticed, until its numbers are taken over or the own ones are kept', () => {
    expect(partHasChanged(back, part(180, 110))).toBe(false)
    expect([part(181, 110), part(180, 111), part(180)].map((p) => partHasChanged(back, p))).toEqual([true, true, true])
    const taken = takeOverPart(back, part(190, 120))
    expect(taken).toEqual({ ...back, rows: 190, stitches: 120, source: { ...source, rows: 190, stitches: 120 } })
    const kept = keepNumbers(back, part(190, 120))
    expect(kept).toEqual({ ...back, source: { ...source, rows: 190, stitches: 120 } })
    for (const counter of [taken, kept]) expect([partHasChanged(counter, part(190, 120)), partHasChanged(counter, part(191, 120))]).toEqual([false, true])
    const { source: _, ...manual } = back
    expect(partHasChanged(manual, part(1))).toBe(false)
  })

  it('is told about only if taking its numbers over would change something', () => {
    const news = (changes: Partial<Counter>, p: Part, row = 50, done = 0) => partNews({ ...back, ...changes }, p, at(row, done))
    const calm = { finishes: false, fewerStitches: 0, onlyRows: false }
    expect(news({}, part(180, 110))).toBeNull()
    expect(news({}, part(190, 110))).toEqual({ rows: { now: 190, before: 180 }, endsBefore: false, effects: calm })
    expect(news({}, part(180, 100), 50, 105)).toEqual({ stitches: { now: 100, before: 110 }, endsBefore: false, effects: { ...calm, fewerStitches: 6 } })
    expect(news({}, part(170), 50, 5)).toEqual({ rows: { now: 170, before: 180 }, endsBefore: false, effects: { ...calm, fewerStitches: 5, onlyRows: true } })
    // The current row is 90, so 89 are complete.
    expect(news({}, part(90, 110), 90)).toMatchObject({ endsBefore: false, effects: calm })
    expect(news({}, part(89, 110), 90)).toMatchObject({ endsBefore: true, effects: { finishes: true } })
    // Typed by the user before, or not counted at all.
    expect(news({ rows: 190 }, part(190, 110))).toBeNull()
    const { stitches: _, ...rowsOnly } = back
    expect(partNews(rowsOnly, part(180, 90), at(50))).toBeNull()
    expect(partNews(rowsOnly, part(190, 90), at(50))).toEqual({ rows: { now: 190, before: 180 }, endsBefore: false, effects: calm })
    const { source: __, ...manual } = back
    expect(partNews(manual, part(1), at(50))).toBeNull()
  })

  it('makes a counter count only rows once it is shaped, and never turns stitches on', () => {
    const rowsOnly = takeOverPart(back, part(190))
    expect(rowsOnly).toEqual({ id: 'c', projectId: 'x', name: 'Back', order: 0, rows: 190, source: { calculationId: 'a', pieceId: 'p', copy: 1, rows: 190 } })
    expect(takeOverPart(rowsOnly, part(190, 110))).not.toHaveProperty('stitches')
  })

  it('is followed before anything is counted, except where the user has chosen otherwise', () => {
    expect(followPart(back, part(190, 120))).toMatchObject({ rows: 190, stitches: 120 })
    expect(followPart({ ...back, rows: 200 }, part(190, 120))).toMatchObject({ rows: 200, stitches: 120, source: { rows: 190 } })
    const { stitches: _, ...rowsOnly } = back
    const followed = followPart(rowsOnly, part(190, 120))
    expect(followed).toMatchObject({ rows: 190, source: { stitches: 120 } })
    expect(followed).not.toHaveProperty('stitches')
  })
})
