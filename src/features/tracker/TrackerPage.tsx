import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { paths } from '../../app/router'
import { db } from '../../db/db'
import { changeProgress } from '../../db/repository'
import { rowDirection } from '../../domain/grid/layout'
import { cellAt, cropRect, gridArea, gridTransform } from '../../domain/grid/mapping'
import { marksAt, openMarks, passedRows } from '../../domain/progress/marks'
import { addStitch, finishRow, isFinished, jumpTo, nextStitch, removeStitch } from '../../domain/progress/progress'
import { chartFraction } from '../../domain/progress/summary'
import type { Chart, Craft, Point, Progress } from '../../domain/types'
import { useI18n } from '../../i18n'
import { useWakeLock } from '../../platform/useWakeLock'
import { Icon } from '../../ui/Icon'
import { useNotify } from '../../ui/Notice'
import { ProgressLine } from '../../ui/ProgressLine'
import { cellsPicture } from '../../ui/cellsPicture'
import { imagePicture, type Picture } from '../../ui/picture'
import { ZoomCanvas, type ZoomCanvasHandle } from '../../ui/ZoomCanvas'
import { useBitmap } from '../../ui/useBitmap'
import { AXES, drawAxes, drawProgress, nextStitchCentre, readColours } from './drawProgress'
import { bannerState, dismissBanner, moveBanner } from './banners'
import { MarkBanner } from './MarkBanner'
import { MarksDialog } from './MarksDialog'
import { MovePanel } from './MovePanel'
import './tracker.css'
import './compact.css'
import { canUndo, remember, takeLast } from './undo'
import { useCardSpace } from './useCardSpace'
import { useCompact, useDock, useTurned } from './useDock'

/** Height of a strip with one line, as in the styles. */
const STRIP_HEIGHT = 48

/** Comfortable width of a cell on screen when a chart is opened. */
const CELL_WIDTH = 28

export function TrackerPage({ chartId }: { chartId: string }) {
  const { t } = useI18n()
  const data = useLiveQuery(async () => {
    const chart = await db.charts.get(chartId)
    const progress = await db.progress.get(chartId)
    const project = chart && (await db.projects.get(chart.projectId))
    return chart && progress && project ? { chart, progress, craft: project.craft, projectName: project.name } : null
  }, [chartId])
  // A separate query, so that a tap does not read the image again.
  const imageId = data?.chart.source === 'image' ? data.chart.imageId : undefined
  const image = useLiveQuery(async () => (imageId ? ((await db.images.get(imageId)) ?? null) : undefined), [imageId])
  const { bitmap, failed } = useBitmap(image?.blob)
  const cellsChart = data?.chart.source === 'cells' ? data.chart : undefined
  const hasCells = cellsChart !== undefined
  const cells = useLiveQuery(async () => (hasCells ? ((await db.cells.get(chartId)) ?? null) : undefined), [hasCells, chartId])
  const picture = useMemo(
    () => (cellsChart && cells ? cellsPicture(cellsChart, cells) : bitmap && imagePicture(bitmap)),
    // Every tap loads the chart again, but only these change what it looks like.
    [bitmap, cells, cellsChart?.cellRatio, cellsChart?.firstRowEdge, cellsChart?.stitchNumberingSide],
  )

  if (data === null || image === null || cells === null)
    return <p className="page">{t('notFound')} <a href={paths.home}>{t('projects')}</a></p>
  if (failed) return <p className="page error">{t('imageFailed')}</p>
  if (!data || !picture) return <p className="page">{t('loading')}</p>
  return <Tracker {...data} picture={picture} />
}

interface TrackerProps {
  chart: Chart
  progress: Progress
  craft: Craft
  projectName: string
  picture: Picture
}

function Tracker({ chart, progress, craft, projectName, picture }: TrackerProps) {
  const { forCraft, language } = useI18n()
  const t = forCraft(craft)
  const notify = useNotify()
  const canvas = useRef<ZoomCanvasHandle>(null)
  const panel = useRef<HTMLDivElement>(null)
  const [dock, setDock] = useDock()
  const turned = useTurned()
  const [wantsCompact, setCompact] = useCompact()
  // Not for a panel at the side yet.
  const canCompact = !turned && (dock === 'top' || dock === 'bottom')
  const compact = canCompact && wantsCompact
  const [undoable, setUndoable] = useState(() => canUndo(chart.id))
  const [showMarks, setShowMarks] = useState(false)
  const [{ dismissed, ...banners }, setBanner] = useState(() => bannerState(chart.id))
  const banner = useRef<HTMLDivElement>(null)
  const [colours] = useState(readColours)
  useWakeLock()

  const grid = gridTransform(gridArea(chart), picture)
  const next = nextStitchCentre(progress, chart, grid)
  const minScale = CELL_WIDTH / (cropRect(gridArea(chart), picture).width / chart.stitches)
  const finished = isFinished(progress, chart)

  const marks = chart.marks ?? []
  const open = finished ? [] : openMarks(marks, dismissed, progress.currentRow)
  // Without those that were deleted in the meantime.
  const passed = banners.passed.filter((row) => marksAt(marks, row).length > 0)
  const showBanner = open.length > 0 || passed.length > 0

  const [stripHeight, setStripHeight] = useState(0)
  const space = useRef<HTMLDivElement>(null)
  const card = useCardSpace(space)
  const strip = showBanner && !card ? stripHeight : 0

  useEffect(() => canvas.current?.reveal(next), [next.x, next.y])
  useLayoutEffect(() => {
    const element = banner.current
    if (!element) return
    const measure = () => setStripHeight(element.offsetHeight)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [showBanner, card])
  // Another panel leaves the chart another size, and the current row may be outside.
  useLayoutEffect(() => canvas.current?.revealAfterResize(), [dock, compact, turned])
  // The strip must not hide the current row. Nothing moves when the strip goes away.
  useEffect(() => {
    if (strip > 0) canvas.current?.reveal(next)
  }, [strip])

  const change = async (action: (p: Progress, c: Chart) => Progress) => {
    try {
      const step = await changeProgress(chart.id, action)
      if (step) {
        remember(step.before)
        const gone = passedRows(marks, step.before, step.after)
        // Another stitch in the same row keeps what is shown.
        const stays = gone.length === 0 && step.before.currentRow === step.after.currentRow
        moveBanner(chart.id, step.after.currentRow, stays ? 'keep' : gone)
        setBanner(bannerState(chart.id))
      }
      setUndoable(canUndo(chart.id))
    } catch {
      notify(t('saveFailed'))
    }
  }
  const undo = async () => {
    const previous = takeLast(chart.id)
    if (!previous) return
    try {
      const step = await changeProgress(chart.id, () => previous)
      if (step) {
        // Undoing a stitch keeps what is shown, and undoing a jump does not.
        const { before, after } = step
        const stays = before.currentRow === after.currentRow && before.completedRows.length === after.completedRows.length
        moveBanner(chart.id, after.currentRow, stays ? 'keep' : [])
        setBanner(bannerState(chart.id))
      }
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

  const stitch = nextStitch(progress, chart)
  const direction = rowDirection(chart, progress.currentRow)
  const arrow = direction === 'rtl' ? '←' : '→'
  // In flat knitting, right-side rows are worked from right to left.
  const side = craft === 'knitting' && chart.alternating ? ` · ${t(direction === 'rtl' ? 'rightSide' : 'wrongSide')}` : ''
  const reminder = showBanner && (
    <MarkBanner
      ref={card ? undefined : banner}
      card={card}
      t={t}
      row={progress.currentRow}
      open={open}
      marks={marks}
      passed={passed}
      onDismiss={() => {
        dismissBanner(chart.id, progress.currentRow, marks)
        setBanner(bannerState(chart.id))
      }}
    />
  )
  return (
    <main className="tracker">
      <header className="tracker-head">
        <a className="round" href={paths.project(chart.projectId)} aria-label={t('back')} title={t('back')}><Icon name="back" /></a>
        <div>
          <h1>{projectName}</h1>
          <p>{chart.name} · {t(craft).toLocaleLowerCase(language)}</p>
        </div>
        <button className="round labelled" onClick={() => setShowMarks(true)}><Icon name="flag" />{t('marks')}</button>
        <a className="round" href={paths.grid(chart.id)} aria-label={t('editGrid')} title={t('editGrid')}><Icon name="sliders" /></a>
      </header>

      <p className="status sr-only" aria-live="polite">
        {finished ? t('chartFinished') : (
          <>
            {arrow} {t('position', { row: progress.currentRow, done: progress.stitchesDone, total: chart.stitches })}{' '}
            {t('nextStitch', { stitch })}
            {chart.stitchOffset !== 0 && ` (${t('garmentStitch', { stitch: stitch + chart.stitchOffset })})`}
            {chart.rowOffset !== 0 && ` · ${t('garmentRow', { row: progress.currentRow + chart.rowOffset })}`}
          </>
        )}
      </p>

      <div className={compact ? 'workspace compact' : 'workspace'} data-dock={dock}>
        <div ref={panel} className="panel">
          <div className="counters">
            <Counter tone="lime" arrow={finished ? '✓' : arrow} label={t('counterRow')} value={progress.currentRow} total={t('ofTotal', { total: chart.rows })}
              garment={chart.rowOffset !== 0 && t('garmentStitch', { stitch: progress.currentRow + chart.rowOffset })} />
            <Counter tone="cream" label={t('counterStitch')} value={finished ? chart.stitches : stitch} total={t('ofTotal', { total: chart.stitches })}
              garment={chart.stitchOffset !== 0 && t('garmentStitch', { stitch: (finished ? chart.stitches : stitch) + chart.stitchOffset })} />
          </div>
          <div className="tracker-line">
            <p aria-hidden="true">
              {finished ? <strong>{t('chartFinished')}</strong> : (
                <>
                  <span>{arrow} <span className="direction">{t(direction)}{side}</span></span>
                  <span>{t('doneInRow', { done: progress.stitchesDone, total: chart.stitches })}</span>
                </>
              )}
            </p>
            <ProgressLine fraction={chartFraction(progress, chart)} label={t('chartProgress')} />
          </div>
          <div className="tools">
            <button aria-label={t('zoomIn')} title={t('zoomIn')} onClick={() => canvas.current?.zoomBy(1.5)}><Icon name="plus" /></button>
            <button aria-label={t('zoomOut')} title={t('zoomOut')} onClick={() => canvas.current?.zoomBy(1 / 1.5)}><Icon name="minus" /></button>
            <button aria-label={t('showAll')} title={t('showAll')} onClick={() => canvas.current?.fit()}><Icon name="fit" /></button>
            <button aria-label={t('showCurrent')} title={t('showCurrent')} onClick={() => canvas.current?.centre(next, minScale)}><Icon name="target" /></button>
            {canCompact && <button aria-label={t('compactPanel')} title={t('compactPanel')} aria-pressed={compact} onClick={() => setCompact(!compact)}><Icon name={compact ? 'grow' : 'shrink'} /></button>}
            <MovePanel panel={panel} dock={dock} onDock={setDock} />
          </div>
          <div className="panel-rest">
            <div className="card-space">
              <div ref={space} aria-live="polite">{card && reminder}</div>
            </div>
            <div className="controls">
              <button className="add" aria-label={t('addStitch')} onClick={() => void change(addStitch)} disabled={finished}><StitchLabel text={t('addStitch')} /></button>
              <button className="undo" aria-label={t('undo')} title={t('undo')} onClick={() => void undo()} disabled={!undoable}><Icon name="undo" size={28} /></button>
              <button className="remove" aria-label={t('removeStitch')} onClick={() => void change(removeStitch)}><StitchLabel text={t('removeStitch')} /></button>
              <button className="finish" onClick={() => void change(finishRow)} disabled={finished}><Icon name="check" />{t('finishRow')}</button>
            </div>
          </div>
        </div>
        <div className="tracker-canvas">
          <div className="strip" style={{ top: AXES.top }} aria-live="polite">
            {!card && reminder}
          </div>
          <ZoomCanvas
            ref={canvas}
            picture={picture}
            label={t('chartCanvas')}
            insets={AXES}
            strip={strip}
            reserve={marks.length > 0 && !finished && !card ? STRIP_HEIGHT : 0}
            start={{ point: next, minScale }}
            draw={(ctx, view, size) => {
              drawProgress(ctx, view, progress, chart, grid, colours)
              drawAxes(ctx, view, size, progress, chart, grid, colours)
            }}
            onTap={tap}
          />
        </div>
      </div>
      {showMarks && <MarksDialog chart={chart} currentRow={progress.currentRow} onClose={() => setShowMarks(false)} />}
    </main>
  )
}

/** “+1 stitch”. The small panel may only have room for the number. */
function StitchLabel({ text }: { text: string }) {
  const [number, ...unit] = text.split(' ')
  return <span>{number}<span className="unit"> {unit.join(' ')}</span></span>
}

interface CounterProps {
  tone: 'lime' | 'cream'
  label: string
  value: number
  total: string
  garment: string | false
  /** Which way the row goes. Only in the small panel, which has no line for it. */
  arrow?: string
}

function Counter({ tone, label, value, total, garment, arrow }: CounterProps) {
  return (
    // Screen readers get the full sentence in .status instead.
    <div className={`counter ${tone}`} aria-hidden="true">
      <span className="counter-label">{label}</span>
      {arrow && <span className="counter-arrow">{arrow}</span>}
      {/* Long numbers shrink to fit the block. */}
      <span className="counter-value" style={{ '--digits': String(value).length } as CSSProperties}><span>{value}</span></span>
      <span className="counter-total"><span>{total}</span>{garment && <span>{garment}</span>}</span>
    </div>
  )
}
