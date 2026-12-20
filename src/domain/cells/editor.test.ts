import { beforeEach, describe, expect, it } from 'vitest'
import { CellsEditor, cellsBetween, countCells, MAX_EDITOR_COLOURS, UNDO_STEPS } from './editor'

const palette = ['#111111', '#222222', '#333333'].map((color, i) => ({ id: `c${i + 1}`, name: '', color }))
const at = (column: number, line: number) => ({ column, line })
/** 5 x 4 cells. */
const START = [
  0, 0, 0, 0, 0,
  0, 1, 1, 2, 0,
  0, 1, 3, 2, 0,
  2, 0, 0, 0, 1,
]
let editor: CellsEditor
const cells = () => [...editor.data]
beforeEach(() => {
  editor = new CellsEditor({ palette, data: Uint8Array.from(START) }, 5, 4)
})

it('draws lines without gaps', () => {
  expect(cellsBetween(at(0, 0), at(3, 1)).map((c) => [c.column, c.line])).toEqual([[0, 0], [1, 0], [2, 1], [3, 1]])
  expect(cellsBetween(at(2, 2), at(2, 2))).toEqual([at(2, 2)])
})

it('counts the cells of every color, and the empty ones', () => {
  expect(countCells(editor.data, 3)).toEqual([12, 4, 3, 1])
})

describe('strokes', () => {
  it('are one undo step, with the cells in between', () => {
    editor.startStroke(at(0, 0), 3)
    expect(editor.continueStroke(at(4, 0))).toEqual([1, 2, 3, 4])
    // Back over the same cells, and out of the grid.
    editor.continueStroke(at(-3, 0))
    expect(editor.endStroke()).toBe(true)
    expect(cells().slice(0, 5)).toEqual([3, 3, 3, 3, 3])
    expect(cells().slice(5)).toEqual(START.slice(5))
    editor.undo()
    expect(cells()).toEqual(START)
    expect(editor.canUndo).toBe(false)
    editor.redo()
    expect(cells().slice(0, 5)).toEqual([3, 3, 3, 3, 3])
  })

  it('can be cancelled without a trace', () => {
    editor.startStroke(at(1, 1), 2)
    editor.endStroke()
    editor.undo()
    editor.startStroke(at(0, 1), 3)
    editor.continueStroke(at(4, 1))
    expect(editor.cancelStroke().sort()).toEqual([5, 6, 7, 8, 9])
    expect(cells()).toEqual(START)
    expect(editor.canUndo).toBe(false)
    // Redo from before the cancelled stroke still works.
    expect(editor.canRedo).toBe(true)
    // Late movements of the finger do nothing.
    expect(editor.continueStroke(at(0, 0))).toEqual([])
    expect(editor.endStroke()).toBe(false)
    expect(cells()).toEqual(START)
  })

  it('leave no undo step if nothing changes', () => {
    editor.startStroke(at(1, 1), 1)
    editor.continueStroke(at(2, 1))
    expect(editor.endStroke()).toBe(false)
    expect(editor.canUndo).toBe(false)
  })
})

describe('fill', () => {
  it('fills a connected area, not across corners or around the edge', () => {
    expect(editor.fill(at(0, 0), 3)).toHaveLength(9)
    // The empty cells at the bottom touch the others only at a corner... through neither side nor edge.
    expect(cells()).toEqual([3, 3, 3, 3, 3, 3, 1, 1, 2, 3, 3, 1, 3, 2, 3, 2, 0, 0, 0, 1])
    editor.undo()
    expect(cells()).toEqual(START)
  })
  it('does nothing with the same color or outside the grid', () => {
    expect(editor.fill(at(1, 1), 1)).toEqual([])
    expect(editor.fill(at(5, 1), 1)).toEqual([])
    expect(editor.canUndo).toBe(false)
  })
})

describe('colors', () => {
  it('merges two colors and keeps the numbers in step with the palette', () => {
    // Color 3 becomes color 2 when color 1 goes away.
    expect(editor.merge(1, 3)).toBe(2)
    expect(editor.palette.map((e) => e.id)).toEqual(['c2', 'c3'])
    expect(countCells(editor.data, 2)).toEqual([12, 3, 5])
    editor.undo()
    expect(cells()).toEqual(START)
    expect(editor.palette).toEqual(palette)
    editor.redo()
    expect(countCells(editor.data, 2)).toEqual([12, 3, 5])
  })
  it('can merge a color into the empty cells, but not into itself', () => {
    expect(editor.merge(2, 0)).toBe(0)
    expect(countCells(editor.data, 2)).toEqual([15, 4, 1])
    expect(editor.merge(1, 1)).toBeNull()
    expect(editor.merge(0, 1)).toBeNull()
    expect(editor.merge(1, 9)).toBeNull()
  })
  it('changes a color without touching the cells', () => {
    expect(editor.recolour(2, '#abcdef')).toBe(true)
    expect(editor.recolour(2, '#abcdef')).toBe(false)
    expect(editor.palette[1]).toEqual({ id: 'c2', name: '', color: '#abcdef' })
    expect(cells()).toEqual(START)
    editor.undo()
    expect(editor.palette).toEqual(palette)
  })
  it('replaces a color with a new one, in one step', () => {
    expect(editor.replace(1, '#abcdef')).toBe(1)
    expect(editor.palette.map((e) => e.color)).toEqual(['#abcdef', '#222222', '#333333'])
    expect(cells()).toEqual(START)
    editor.undo()
    expect([editor.palette, editor.canUndo]).toEqual([palette, false])
  })
  it('merges when the new color is in the palette already, in one step', () => {
    expect(editor.replace(1, '#333333')).toBe(2)
    expect(editor.palette.map((e) => e.id)).toEqual(['c2', 'c3'])
    expect(countCells(editor.data, 2)).toEqual([12, 3, 5])
    editor.undo()
    expect([cells(), editor.palette, editor.canUndo]).toEqual([START, palette, false])
  })
  it('replaces nothing with the same color, and no empty cells', () => {
    expect([editor.replace(2, '#222222'), editor.replace(0, '#abcdef'), editor.replace(0, '#222222'), editor.replace(9, '#abcdef')]).toEqual([null, null, null, null])
    expect(editor.canUndo).toBe(false)
  })
  it('finds a color of the palette', () => {
    expect([editor.find('#111111'), editor.find('#333333'), editor.find('#abcdef')]).toEqual([1, 3, null])
  })
  it('adds a color in one undo step, without changing cells', () => {
    expect(editor.addColour({ id: 'new', name: '', color: '#abcdef' })).toBe(4)
    expect([editor.find('#abcdef'), cells()]).toEqual([4, START])
    editor.undo()
    expect([editor.palette, editor.canUndo]).toEqual([palette, false])
  })
  it('sets and removes the thread of a color, each in one undo step', () => {
    const thread = { brand: 'dmc' as const, code: 'Blanc' }
    expect([editor.setThread(2, null), editor.setThread(0, thread), editor.setThread(9, thread), editor.canUndo]).toEqual([false, false, false, false])
    expect(editor.setThread(2, thread)).toBe(true)
    expect(editor.palette).toEqual([palette[0], { ...palette[1], thread }, palette[2]])
    expect(cells()).toEqual(START)
    // The same code in capitals.
    expect(editor.setThread(2, { brand: 'dmc', code: 'BLANC' })).toBe(false)
    expect(editor.setThread(2, null)).toBe(true)
    expect(editor.palette).toEqual(palette)
    editor.undo()
    expect(editor.palette[1]!.thread).toEqual(thread)
    editor.undo()
    expect([editor.palette, editor.canUndo]).toEqual([palette, false])
  })
  it('drops the thread with the color it belonged to, until that is undone', () => {
    const thread = { brand: 'dmc' as const, code: '310' }
    editor.setThread(1, thread)
    editor.recolour(1, '#abcdef')
    expect(editor.palette[0]).toEqual({ ...palette[0], color: '#abcdef' })
    editor.undo()
    expect(editor.palette[0]!.thread).toEqual(thread)
    // Cells that take over another color get its thread, too.
    editor.merge(2, 1)
    expect(editor.palette.map((e) => e.thread)).toEqual([thread, undefined])
  })
  it('limits the palette', () => {
    for (let n = 4; n <= MAX_EDITOR_COLOURS; n++) expect(editor.addColour({ id: `c${n}`, name: '', color: '#000000' })).toBe(n)
    expect(editor.addColour({ id: 'more', name: '', color: '#000000' })).toBeNull()
    expect(editor.palette).toHaveLength(32)
  })
})

describe('undo', () => {
  it('keeps the last hundred steps', () => {
    for (let i = 0; i <= UNDO_STEPS; i++) {
      editor.startStroke(at(0, 0), i % 2 === 0 ? 1 : 2)
      editor.endStroke()
    }
    let steps = 0
    for (; editor.canUndo; steps++) editor.undo()
    expect(steps).toBe(UNDO_STEPS)
    // The very first step is gone, so its result stays.
    expect(cells()[0]).toBe(1)
  })
  it('returns to the start after a random mix of changes, and forward again', () => {
    let seed = 7
    const random = (n: number) => (seed = (seed * 48271) % 2147483647) % n
    for (let i = 0; i < 60; i++) {
      const value = random(editor.palette.length + 1)
      const action = random(6)
      if (action < 2) {
        editor.startStroke(at(random(5), random(4)), value)
        editor.continueStroke(at(random(5), random(4)))
        editor.endStroke()
      } else if (action === 2) editor.fill(at(random(5), random(4)), value)
      else if (action === 3) editor.addColour({ id: `n${i}`, name: '', color: '#777777' })
      else if (action === 4) editor.recolour(value, `#0000${(10 + i).toString(16)}`)
      else editor.merge(value, random(editor.palette.length + 1))
      expect(Math.max(...editor.data)).toBeLessThanOrEqual(editor.palette.length)
    }
    const end = { cells: cells(), palette: editor.palette }
    while (editor.canUndo) editor.undo()
    expect([cells(), editor.palette]).toEqual([START, palette])
    while (editor.canRedo) editor.redo()
    expect({ cells: cells(), palette: editor.palette }).toEqual(end)
  })
  it('forgets the steps ahead after a new change', () => {
    editor.fill(at(0, 0), 1)
    editor.undo()
    editor.recolour(1, '#999999')
    expect(editor.canRedo).toBe(false)
  })
})
