import { expect, it } from 'vitest'
import { gridTransform, rectToQuad } from '../../domain/grid/mapping'
import type { ImageChart, Progress } from '../../domain/types'
import { AXES, drawAxes } from './drawProgress'

const chart: ImageChart = {
  source: 'image',
  id: 'c', projectId: 'p', imageId: 'i', name: '', order: 0, rows: 10, stitches: 10,
  crop: rectToQuad({ x: 0.1, y: 0.1, width: 0.8, height: 0.8 }),
  firstRowEdge: 'bottom', stitchNumberingSide: 'right', firstRowDirection: 'rtl', alternating: true, rowOffset: 0, stitchOffset: 0,
}
const progress: Progress = { chartId: 'c', kind: 'rows', completedRows: [], currentRow: 1, stitchesDone: 0 }
const colours = { night: '', cream: '', muted: '', coral: '', done: '', font: '' }

/** Where the row numbers are written. The image is 400 x 400, so its grid ends at 360. */
function rowLabels(x: number) {
  const labels: number[] = []
  const ctx = new Proxy({} as CanvasRenderingContext2D, {
    get: (_, name) => (name === 'fillText' ? (text: string, at: number) => /[←→]/.test(text) && labels.push(at) : () => {}),
    set: () => true,
  })
  const size = { width: 600, height: 400 }
  drawAxes(ctx, { scale: 1, x, y: 0 }, size, progress, chart, gridTransform(chart.crop, { width: 400, height: 400 }), colours)
  expect(labels).toHaveLength(10)
  return new Set(labels.map(Math.round))
}

it('writes row numbers right next to the grid', () => {
  expect(rowLabels(0)).toEqual(new Set([368]))
  expect(rowLabels(100)).toEqual(new Set([468]))
})
it('keeps row numbers on the screen when the grid continues past it', () => {
  expect(rowLabels(400)).toEqual(new Set([600 - AXES.right + 8]))
})
