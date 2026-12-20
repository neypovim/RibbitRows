import { dismiss, dismissedAfterMove, type Dismissed } from '../../domain/progress/marks'
import type { RowMark } from '../../domain/types'

export interface BannerState {
  dismissed: Dismissed
  /** Rows with marks that the last jump went past. */
  passed: number[]
}

const NOTHING: BannerState = { dismissed: new Map(), passed: [] }

/** Kept in memory only, like the undo history. */
const states = new Map<string, BannerState>()

export const bannerState = (chartId: string): BannerState => states.get(chartId) ?? NOTHING

/** After every change of progress, also an undone one. */
export function moveBanner(chartId: string, row: number, passed: number[] | 'keep'): void {
  const state = bannerState(chartId)
  states.set(chartId, { dismissed: dismissedAfterMove(state.dismissed, row), passed: passed === 'keep' ? state.passed : passed })
}

export function dismissBanner(chartId: string, row: number, marks: RowMark[]): void {
  states.set(chartId, { dismissed: dismiss(bannerState(chartId).dismissed, row, marks), passed: [] })
}

export function forgetBanner(chartId: string): void {
  states.delete(chartId)
}
