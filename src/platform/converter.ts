import type { Converted, ConvertSettings, Mode } from '../domain/convert/convert'
import type { Pixels } from '../domain/grid/warp'

export type WorkerRequest = { kind: 'picture'; pixels: Pixels } | { kind: 'convert'; id: number; settings: ConvertSettings }
export type WorkerReply = { id: number; result: Converted } | { suggested: Mode }

type WorkerLike = Pick<Worker, 'postMessage' | 'terminate' | 'onmessage' | 'onerror'>

const startWorker = (): WorkerLike => new Worker(new URL('./convert.worker.ts', import.meta.url), { type: 'module' })

/**
 * Converts a picture in the background. While one conversion runs, only the newest request waits,
 * and results that are no longer wanted are dropped.
 */
export class Converter {
  private worker: WorkerLike
  private latest = 0
  private running = false
  private waiting: WorkerRequest | null = null

  constructor(onResult: (result: Converted) => void, onError: () => void, start = startWorker, onSuggestion?: (mode: Mode) => void) {
    this.worker = start()
    this.worker.onmessage = ({ data }: MessageEvent<WorkerReply>) => {
      if ('suggested' in data) return onSuggestion?.(data.suggested)
      this.running = false
      const next = this.waiting
      this.waiting = null
      if (next) this.send(next)
      else if (data.id === this.latest) onResult(data.result)
    }
    this.worker.onerror = () => {
      this.running = false
      this.waiting = null
      onError()
    }
  }

  setPicture(pixels: Pixels): void {
    // Results for the old picture are not wanted any more.
    this.latest++
    this.waiting = null
    this.worker.postMessage({ kind: 'picture', pixels } satisfies WorkerRequest)
  }

  convert(settings: ConvertSettings): void {
    const request: WorkerRequest = { kind: 'convert', id: ++this.latest, settings }
    if (this.running) this.waiting = request
    else this.send(request)
  }

  close(): void {
    this.worker.onmessage = null
    this.worker.terminate()
  }

  private send(request: WorkerRequest): void {
    this.running = true
    this.worker.postMessage(request)
  }
}
