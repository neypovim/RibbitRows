import { expect, it, vi } from 'vitest'
import type { ConvertSettings } from '../domain/convert/convert'
import { Converter, type WorkerRequest } from './converter'

function setup() {
  const sent: WorkerRequest[] = []
  const worker = {
    postMessage: (m: WorkerRequest) => void sent.push(m),
    terminate: vi.fn(),
    onmessage: null as ((e: MessageEvent) => void) | null,
    onerror: null as ((e: ErrorEvent) => void) | null,
  }
  const results: string[] = []
  const failed = vi.fn()
  const converter = new Converter((r) => results.push(r.colours[0]!), failed, () => worker as never)
  const reply = (id: number) => worker.onmessage?.({ data: { id, result: { colours: [`result ${id}`], data: new Uint8Array() } } } as MessageEvent)
  const ids = () => sent.flatMap((m) => (m.kind === 'convert' ? [m.id] : []))
  return { converter, worker, results, failed, reply, ids }
}
const settings = (colours: number): ConvertSettings => ({ stitches: 10, rows: 10, colours, dither: false, emptyBackground: false })

it('runs one conversion at a time, and only the newest waits', () => {
  const { converter, results, reply, ids } = setup()
  for (const n of [2, 3, 4]) converter.convert(settings(n))
  expect(ids()).toEqual([1])
  reply(1)
  expect(ids()).toEqual([1, 3])
  expect(results).toEqual([])
  reply(3)
  expect(results).toEqual(['result 3'])
})

it('drops results of the previous picture', () => {
  const { converter, results, reply, ids } = setup()
  converter.convert(settings(2))
  converter.setPicture({ data: new Uint8ClampedArray(4), width: 1, height: 1 })
  reply(1)
  expect(results).toEqual([])
  converter.convert(settings(2))
  reply(ids().at(-1)!)
  expect(results).toHaveLength(1)
})

it('can be used again after an error', () => {
  const { converter, worker, failed, reply, results } = setup()
  converter.convert(settings(2))
  worker.onerror?.({} as ErrorEvent)
  expect(failed).toHaveBeenCalledTimes(1)
  converter.convert(settings(3))
  reply(2)
  expect(results).toEqual(['result 2'])
})
