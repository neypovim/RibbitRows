import { averageCells, type Averaged } from '../domain/convert/average'
import { convert, type Converted, type ConvertSettings } from '../domain/convert/convert'
import { analyse, convertIllustration, flatten, suggestMode, type Analysed, type Flattened } from '../domain/convert/illustration'
import type { WorkerReply, WorkerRequest } from './converter'

const scope = self as unknown as {
  onmessage: ((e: MessageEvent<WorkerRequest>) => void) | null
  postMessage(reply: WorkerReply, transfer?: Transferable[]): void
}

let picture: Analysed | null = null
/** Kept while only the colors change. */
let averaged: Averaged | null = null
/** Kept while only the grid changes. */
const flattened = new Map<number, Flattened>()

function run(source: Analysed, settings: ConvertSettings): Converted {
  if (settings.mode === 'illustration')
    return convertIllustration((count) => {
      const result = flattened.get(count) ?? flatten(source, count)
      flattened.set(count, result)
      return result
    }, settings)
  if (averaged?.stitches !== settings.stitches || averaged.rows !== settings.rows)
    averaged = averageCells(source.pixels, settings.stitches, settings.rows)
  return convert(averaged, settings)
}

scope.onmessage = ({ data }) => {
  if (data.kind === 'picture') {
    picture = analyse(data.pixels)
    averaged = null
    flattened.clear()
    scope.postMessage({ suggested: suggestMode(picture) })
    return
  }
  if (!picture) return
  const result = run(picture, data.settings)
  scope.postMessage({ id: data.id, result }, [result.data.buffer])
}
