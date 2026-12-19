import { pushUndo } from '../../domain/progress/history'
import type { Progress } from '../../domain/types'

/** Kept in memory only: it survives moving between pages, but not closing the app. */
const histories = new Map<string, Progress[]>()

export function remember(before: Progress): void {
  histories.set(before.chartId, pushUndo(histories.get(before.chartId) ?? [], before))
}

export function takeLast(chartId: string): Progress | undefined {
  return histories.get(chartId)?.pop()
}

export function canUndo(chartId: string): boolean {
  return (histories.get(chartId)?.length ?? 0) > 0
}

export function clearHistory(chartId: string): void {
  histories.delete(chartId)
}
