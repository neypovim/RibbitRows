import { expect, it } from 'vitest'
import { cellPixels, hexToRgb } from './pixels'

it('reads colors', () => {
  expect(hexToRgb('#9bd36a')).toEqual([0x9b, 0xd3, 0x6a])
  expect(hexToRgb('#000001')).toEqual([0, 0, 1])
})

it('makes one opaque pixel per cell', () => {
  const palette = [{ id: 'a', name: '', color: '#ff0000' }, { id: 'b', name: 'Knot', symbol: '●' }]
  const pixels = cellPixels({ palette, data: Uint8Array.from([0, 1, 2]) }, '#eeeeee')
  expect([...pixels]).toEqual([238, 238, 238, 255, 255, 0, 0, 255, 238, 238, 238, 255])
})
