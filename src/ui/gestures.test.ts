import { beforeEach, expect, it, vi } from 'vitest'
import { Gestures } from './gestures'

const handlers = { onTap: vi.fn(), onPan: vi.fn(), onPinch: vi.fn() }
let g: Gestures
beforeEach(() => {
  vi.clearAllMocks()
  g = new Gestures(handlers)
})

it('treats a slightly shaky touch as a tap at its starting point', () => {
  g.down(1, { x: 50, y: 50 }, 0, true)
  g.move(1, { x: 55, y: 54 })
  g.up(1, 200)
  expect(handlers.onTap).toHaveBeenCalledWith({ x: 50, y: 50 })
  expect(handlers.onPan).not.toHaveBeenCalled()
})

it('treats a longer movement as a pan, even if it returns to the start', () => {
  g.down(1, { x: 50, y: 50 }, 0, true)
  g.move(1, { x: 70, y: 50 })
  g.move(1, { x: 50, y: 50 })
  g.up(1, 200)
  expect(handlers.onTap).not.toHaveBeenCalled()
  expect(handlers.onPan.mock.calls).toEqual([[20, 0], [-20, 0]])
})

it('does not tap after a pinch or a long press', () => {
  g.down(1, { x: 0, y: 0 }, 0, true)
  g.down(2, { x: 100, y: 0 }, 10, true)
  g.move(2, { x: 200, y: 0 })
  g.up(2, 50)
  g.up(1, 60)
  expect(handlers.onPinch).toHaveBeenCalledWith({ x: 100, y: 0 }, 2)
  g.down(3, { x: 0, y: 0 }, 100, true)
  g.up(3, 900)
  expect(handlers.onTap).not.toHaveBeenCalled()
})

it('cancels a grabbed drag when a second finger lands, and does not resume it', () => {
  const grab = { ...handlers, onGrab: vi.fn(() => true), onGrabMove: vi.fn(), onGrabEnd: vi.fn(), onGrabCancel: vi.fn() }
  g = new Gestures(grab)
  g.down(1, { x: 0, y: 0 }, 0, true)
  g.move(1, { x: 5, y: 0 })
  g.down(2, { x: 100, y: 0 }, 50, true)
  expect(grab.onGrabCancel).toHaveBeenCalledTimes(1)
  g.move(2, { x: 200, y: 0 })
  expect(handlers.onPinch).toHaveBeenCalled()
  // The finger that stays pans. Only a new touch can grab again.
  g.up(2, 100)
  g.move(1, { x: 30, y: 0 })
  g.up(1, 150)
  expect([grab.onGrab, grab.onGrabMove, grab.onGrabEnd, grab.onGrabCancel].map((f) => f.mock.calls.length)).toEqual([1, 1, 0, 1])
  g.down(3, { x: 0, y: 0 }, 200, true)
  g.cancel(3)
  expect(grab.onGrabCancel).toHaveBeenCalledTimes(2)
  g.down(4, { x: 0, y: 0 }, 300, true)
  g.up(4, 350)
  expect(grab.onGrabEnd).toHaveBeenCalledTimes(1)
})

it('ends a grabbed drag once, on release or when a second finger starts a pinch', () => {
  const grab = { ...handlers, onGrab: () => true, onGrabMove: vi.fn(), onGrabEnd: vi.fn() }
  g = new Gestures(grab)
  g.down(1, { x: 0, y: 0 }, 0, true)
  g.move(1, { x: 2, y: 0 })
  g.up(1, 100)
  expect(grab.onGrabMove).toHaveBeenCalledWith({ x: 2, y: 0 })
  expect(grab.onGrabEnd).toHaveBeenCalledTimes(1)
  g.down(1, { x: 0, y: 0 }, 200, true)
  g.down(2, { x: 50, y: 0 }, 210, true)
  g.up(2, 300)
  g.up(1, 310)
  expect(grab.onGrabEnd).toHaveBeenCalledTimes(2)
  expect(handlers.onTap).not.toHaveBeenCalled()
})
