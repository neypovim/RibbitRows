import { useState } from 'react'
import { changeProgress } from '../../db/repository'
import { marksAt, passedRows } from '../../domain/progress/marks'
import type { GridLayout, Progress, RowMark } from '../../domain/types'
import { useI18n } from '../../i18n'
import { useNotify } from '../../ui/Notice'
import { bannerState, dismissBanner, moveBanner } from './banners'
import { canUndo, remember, takeLast } from './undo'

/** Counting in a chart or a counter: every step can be undone, and moves on which marks are shown. */
export function useSteps(id: string, marks: RowMark[]) {
  const { t } = useI18n()
  const notify = useNotify()
  const [undoable, setUndoable] = useState(() => canUndo(id))
  const [{ dismissed, ...banners }, setBanner] = useState(() => bannerState(id))

  const change = async (action: (p: Progress, g: GridLayout) => Progress) => {
    try {
      const step = await changeProgress(id, action)
      if (step) {
        remember(step.before)
        const gone = passedRows(marks, step.before, step.after)
        // Another stitch in the same row keeps what is shown.
        const stays = gone.length === 0 && step.before.currentRow === step.after.currentRow
        moveBanner(id, step.after.currentRow, stays ? 'keep' : gone)
        setBanner(bannerState(id))
      }
      setUndoable(canUndo(id))
    } catch {
      notify(t('saveFailed'))
    }
  }
  const undo = async () => {
    const previous = takeLast(id)
    if (!previous) return
    try {
      const step = await changeProgress(id, () => previous)
      if (step) {
        // Undoing a stitch keeps what is shown, and undoing a jump does not.
        const { before, after } = step
        const stays = before.currentRow === after.currentRow && before.completedRows.length === after.completedRows.length
        moveBanner(id, after.currentRow, stays ? 'keep' : [])
        setBanner(bannerState(id))
      }
    } catch {
      remember(previous)
      notify(t('saveFailed'))
    }
    setUndoable(canUndo(id))
  }
  return {
    change,
    undo,
    undoable,
    dismissed,
    // Without those that were deleted in the meantime.
    passed: banners.passed.filter((row) => marksAt(marks, row).length > 0),
    dismiss: (row: number) => {
      dismissBanner(id, row, marks)
      setBanner(bannerState(id))
    },
  }
}
