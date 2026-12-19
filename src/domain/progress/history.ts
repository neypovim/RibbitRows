import type { Progress } from '../types'

export const UNDO_LIMIT = 100

/** Adds the state before a tap; the oldest steps drop off. */
export function pushUndo(history: Progress[], before: Progress): Progress[] {
  return [...history, before].slice(-UNDO_LIMIT)
}
