import { averageCells, type Averaged } from '../domain/convert/average'
import { convert } from '../domain/convert/convert'
import type { Pixels } from '../domain/grid/warp'
import type { WorkerReply, WorkerRequest } from './converter'

const scope = self as unknown as {
  onmessage: ((e: MessageEvent<WorkerRequest>) => void) | null
  postMessage(reply: WorkerReply, transfer: Transferable[]): void
}

let picture: Pixels | null = null
/** Kept while only the colors change. */
let averaged: Averaged | null = null

scope.onmessage = ({ data }) => {
  if (data.kind === 'picture') {
    picture = data.pixels
    averaged = null
    return
  }
  if (!picture) return
  const { id, settings } = data
  if (averaged?.stitches !== settings.stitches || averaged.rows !== settings.rows)
    averaged = averageCells(picture, settings.stitches, settings.rows)
  const result = convert(averaged, settings)
  scope.postMessage({ id, result }, [result.data.buffer])
}
