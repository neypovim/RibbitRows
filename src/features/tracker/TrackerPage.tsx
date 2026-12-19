import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useRef, useState } from 'react'
import { paths } from '../../app/router'
import { db } from '../../db/db'
import { changeProgress } from '../../db/repository'
import { rowDirection, stitchAt } from '../../domain/grid/layout'
import { cellAt, cropRect, gridTransform } from '../../domain/grid/mapping'
import { addStitch, finishRow, isFinished, jumpTo, removeStitch } from '../../domain/progress/progress'
import type { Chart, Craft, Point, Progress } from '../../domain/types'
import { useI18n } from '../../i18n'
import { useWakeLock } from '../../platform/useWakeLock'
import { useNotify } from '../../ui/Notice'
import { ZoomCanvas, type ZoomCanvasHandle } from '../../ui/ZoomCanvas'
import { useBitmap } from '../../ui/useBitmap'
import { drawProgress, nextStitchCentre } from './drawProgress'
import { canUndo, remember, takeLast } from './undo'

/** Comfortable width of a cell on screen when a chart is opened. */
const CELL_WIDTH = 28

export function TrackerPage({ chartId }: { chartId: string }) {
  const { t } = useI18n()
  const data = useLiveQuery(async () => {
    const chart = await db.charts.get(chartId)
    const progress = await db.progress.get(chartId)
    const project = chart && (await db.projects.get(chart.projectId))
    return chart && progress && project ? { chart, progress, craft: project.craft } : null
  }, [chartId])
  // A separate query, so that a tap does not read the image again.
  const imageId = data?.chart.imageId
  const image = useLiveQuery(async () => (imageId ? ((await db.images.get(imageId)) ?? null) : undefined), [imageId])
  const { bitmap, failed } = useBitmap(image?.blob)

  if (data === null || image === null)
    return <p className="page">{t('notFound')} <a href={paths.home}>{t('projects')}</a></p>
  if (failed) return <p className="page error">{t('imageFailed')}</p>
  if (!data || !bitmap) return <p className="page">{t('loading')}</p>
  return <Tracker {...data} bitmap={bitmap} />
}

interface TrackerProps {
  chart: Chart
  progress: Progress
  craft: Craft
  bitmap: ImageBitmap
}

function Tracker({ chart, progress, craft, bitmap }: TrackerProps) {
  const { forCraft } = useI18n()
  const t = forCraft(craft)
  const notify = useNotify()
  const canvas = useRef<ZoomCanvasHandle>(null)
  const [undoable, setUndoable] = useState(() => canUndo(chart.id))
  useWakeLock()

  const grid = gridTransform(chart.crop, bitmap)
  const next = nextStitchCentre(progress, chart, grid)
  const minScale = CELL_WIDTH / (cropRect(chart.crop, bitmap).width / chart.stitches)
  const finished = isFinished(progress, chart)

  useEffect(() => canvas.current?.reveal(next), [next.x, next.y])

  const change = async (action: (p: Progress, c: Chart) => Progress) => {
    try {
      const before = await changeProgress(chart.id, action)
      if (before) remember(before)
      setUndoable(canUndo(chart.id))
    } catch {
      notify(t('saveFailed'))
    }
  }
  const undo = async () => {
    const previous = takeLast(chart.id)
    if (!previous) return
    try {
      await changeProgress(chart.id, () => previous)
    } catch {
      remember(previous)
      notify(t('saveFailed'))
    }
    setUndoable(canUndo(chart.id))
  }
  const tap = (p: Point) => {
    const cell = cellAt(p, chart, grid)
    if (cell) void change((current, c) => jumpTo(current, c, cell))
  }

  const stitch = stitchAt(chart, progress.currentRow, Math.min(progress.stitchesDone + 1, chart.stitches))
  const arrow = rowDirection(chart, progress.currentRow) === 'rtl' ? '←' : '→'
  return (
    <main className="tracker">
      <div className="bar">
        <a className="button" href={paths.project(chart.projectId)}>{t('back')}</a>
        <h1>{chart.name}</h1>
        <button onClick={() => void undo()} disabled={!undoable}>{t('undo')}</button>
      </div>
      <div className="tracker-canvas">
        <ZoomCanvas
          ref={canvas}
          bitmap={bitmap}
          label={t('chartCanvas')}
          start={{ point: next, minScale }}
          draw={(ctx, view) => drawProgress(ctx, view, progress, chart, grid)}
          onTap={tap}
        />
        <div className="zoom-buttons">
          <button aria-label={t('zoomIn')} title={t('zoomIn')} onClick={() => canvas.current?.zoomBy(1.5)}>+</button>
          <button aria-label={t('zoomOut')} title={t('zoomOut')} onClick={() => canvas.current?.zoomBy(1 / 1.5)}>−</button>
          <button aria-label={t('showAll')} title={t('showAll')} onClick={() => canvas.current?.fit()}>⤢</button>
          <button aria-label={t('showCurrent')} title={t('showCurrent')} onClick={() => canvas.current?.centre(next, minScale)}>◎</button>
        </div>
      </div>
      <div className="status" aria-live="polite">
        {finished ? (
          <strong>{t('chartFinished')}</strong>
        ) : (
          <>
            <strong>{arrow} {t('position', { row: progress.currentRow, done: progress.stitchesDone, total: chart.stitches })}</strong>
            <span className="muted">
              {t('nextStitch', { stitch })}
              {chart.stitchOffset !== 0 && ` (${t('garmentStitch', { stitch: stitch + chart.stitchOffset })})`}
              {chart.rowOffset !== 0 && ` · ${t('garmentRow', { row: progress.currentRow + chart.rowOffset })}`}
            </span>
          </>
        )}
      </div>
      <div className="controls">
        <button onClick={() => void change(removeStitch)}>{t('removeStitch')}</button>
        <button onClick={() => void change(finishRow)} disabled={finished}>{t('finishRow')}</button>
        <button className="primary" onClick={() => void change(addStitch)} disabled={finished}>{t('addStitch')}</button>
      </div>
    </main>
  )
}
