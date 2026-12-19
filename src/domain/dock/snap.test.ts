import { describe, expect, it } from 'vitest'
import { nearestDock } from './snap'

describe.each([
  ['phone', { width: 360, height: 760 }],
  ['desktop', { width: 1240, height: 700 }],
])('nearestDock on a %s', (_, area) => {
  const at = (x: number, y: number) => nearestDock({ x: x * area.width, y: y * area.height }, area)

  it('picks the edge the centre is nearest to', () => {
    expect(at(0.5, 0.1)).toBe('top')
    expect(at(0.5, 0.9)).toBe('bottom')
    expect(at(0.1, 0.5)).toBe('left')
    expect(at(0.9, 0.5)).toBe('right')
  })
  it('switches between top and bottom halfway', () => {
    expect(at(0.5, 0.49)).toBe('top')
    expect(at(0.5, 0.51)).toBe('bottom')
  })
  it('splits the corners along the diagonals', () => {
    expect(at(0.1, 0.2)).toBe('left')
    expect(at(0.2, 0.1)).toBe('top')
    expect(at(0.9, 0.8)).toBe('right')
    expect(at(0.8, 0.9)).toBe('bottom')
  })
  it('handles a centre outside the area', () => {
    expect(at(-0.1, 0.5)).toBe('left')
    expect(at(0.5, 1.2)).toBe('bottom')
  })
})
