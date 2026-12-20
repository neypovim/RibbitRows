import { beforeEach, expect, it, vi } from 'vitest'
import { MIN_CELL, paintDrag, SLIP } from './paintDrag'

const actions = { begin: vi.fn(), move: vi.fn(), end: vi.fn(), cancel: vi.fn(), tooSmall: vi.fn() }
const calls = () => Object.fromEntries(Object.entries(actions).map(([name, f]) => [name, f.mock.calls.length]))
const NONE = { begin: 0, move: 0, end: 0, cancel: 0, tooSmall: 0 }
const start = { x: 100, y: 100 }
/** Two screen pixels for each pixel of the picture. */
const finger = { start, scale: 2, cell: MIN_CELL, touch: true }
beforeEach(() => vi.clearAllMocks())

it('paints one cell at once, however the finger slips', () => {
  const drag = paintDrag(finger, actions)
  expect(actions.begin).toHaveBeenCalledWith(start)
  drag.move({ x: start.x + SLIP / 2 - 0.5, y: start.y })
  drag.move({ x: start.x, y: start.y - SLIP / 2 + 0.5 })
  drag.end()
  expect(calls()).toEqual({ ...NONE, begin: 1, end: 1 })
  expect(actions.end).toHaveBeenCalledWith(start)
})

it('paints a line after a longer movement, also back over the start', () => {
  const drag = paintDrag(finger, actions)
  drag.move({ x: 120, y: 100 })
  drag.move({ x: 101, y: 100 })
  drag.end()
  expect(actions.move.mock.calls).toEqual([[{ x: 120, y: 100 }], [{ x: 101, y: 100 }]])
  expect(actions.end).toHaveBeenCalledWith({ x: 101, y: 100 })
})

it('does not paint with a tap on cells that are too small, but still draws a line from the start', () => {
  const tiny = { ...finger, cell: MIN_CELL - 0.1 }
  paintDrag(tiny, actions).end()
  expect(calls()).toEqual({ ...NONE, tooSmall: 1 })
  expect(actions.tooSmall).toHaveBeenCalledWith(start)
  vi.clearAllMocks()
  const drag = paintDrag(tiny, actions)
  drag.move({ x: 120, y: 100 })
  drag.end()
  expect(calls()).toEqual({ ...NONE, begin: 1, move: 1, end: 1 })
  expect(actions.begin).toHaveBeenCalledWith(start)
})

it('takes back what a second finger interrupts, and does nothing if nothing was painted', () => {
  paintDrag(finger, actions).cancel?.()
  expect(calls()).toEqual({ ...NONE, begin: 1, cancel: 1 })
  vi.clearAllMocks()
  paintDrag({ ...finger, cell: 5 }, actions).cancel?.()
  expect(calls()).toEqual(NONE)
})

it('is exact with a mouse, on cells of any size', () => {
  const drag = paintDrag({ ...finger, cell: 3, touch: false }, actions)
  drag.move({ x: 101, y: 100 })
  drag.end()
  expect(calls()).toEqual({ ...NONE, begin: 1, move: 1, end: 1 })
})
