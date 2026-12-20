import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { paths } from '../../app/router'
import { db } from '../../db/db'
import { rowDirection } from '../../domain/grid/layout'
import { cellAt, cropRect, gridArea, gridTransform } from '../../domain/grid/mapping'
import { openMarks } from '../../domain/progress/marks'
import { isFinished, jumpTo, nextStitch } from '../../domain/progress/progress'
import { chartFraction } from '../../domain/progress/summary'
import type { Chart, Craft, Point, Progress } from '../../domain/types'
import { useI18n } from '../../i18n'
import { useWakeLock } from '../../platform/useWakeLock'
import { Icon } from '../../ui/Icon'
import { ProgressLine } from '../../ui/ProgressLine'
import { cellsPicture } from '../../ui/cellsPicture'
import { imagePicture, type Picture } from '../../ui/picture'
import { ZoomCanvas, type ZoomCanvasHandle } from '../../ui/ZoomCanvas'
import { useBitmap } from '../../ui/useBitmap'
import { AXES, drawAxes, drawProgress, nextStitchCentre, readColours } from './drawProgress'
import { Controls } from './Controls'
import { MarkBanner } from './MarkBanner'
import { MarksDialog } from './MarksDialog'
import { MovePanel } from './MovePanel'
import { NumberBlock } from './NumberBlock'
import { ToolsMenu } from './ToolsMenu'
import './tracker.css'
import './compact.css'
import './mini.css'
import { useCardSpace } from './useCardSpace'
import { useDock, usePanelSize, useTurned, type PanelSize } from './useDock'
import { useSteps } from './useSteps'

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
  const canvas = useRef<ZoomCanvasHandle>(null)
  const panel = useRef<HTMLDivElement>(null)
  const chartBox = useRef<HTMLDivElement>(null)
  const [dock, setDock] = useDock()
  const turned = useTurned()
  const [size, setSize] = usePanelSize()
  const [showMarks, setShowMarks] = useState(false)
  const banner = useRef<HTMLDivElement>(null)
  const [colours] = useState(readColours)
  useWakeLock()

  const grid = gridTransform(gridArea(chart), picture)
  const next = nextStitchCentre(progress, chart, grid)
  const minScale = CELL_WIDTH / (cropRect(gridArea(chart), picture).width / chart.stitches)
  const finished = isFinished(progress, chart)

  const marks = chart.marks ?? []
  const steps = useSteps(chart.id, marks)
  const { change, dismissed, passed } = steps
  const open = finished ? [] : openMarks(marks, dismissed, progress.currentRow)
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
  useLayoutEffect(() => canvas.current?.revealAfterResize(), [dock, size, turned])
  // The strip must not hide the current row. Nothing moves when the strip goes away.
  useEffect(() => {
    if (strip > 0) canvas.current?.reveal(next)
  }, [strip])

  const tap = (p: Point) => {
    const cell = cellAt(p, chart, grid)
    if (cell) void change((current, g) => jumpTo(current, g, cell))
  }

  const stitch = nextStitch(progress, chart)
  const direction = rowDirection(chart, progress.currentRow)
  const arrow = direction === 'rtl' ? '←' : '→'
  // In flat knitting, right-side rows are worked from right to left.
  const side = craft === 'knitting' && chart.alternating ? ` · ${t(direction === 'rtl' ? 'rightSide' : 'wrongSide')}` : ''
  const reminder = showBanner && (
    <MarkBanner
      // Other marks start with one line again.
      key={`${progress.currentRow} ${open.map((m) => m.id).join()} ${passed.join()}`}
      ref={card ? undefined : banner}
      card={card}
      cover={card ? panel : chartBox}
      t={t}
      row={progress.currentRow}
      open={open}
      marks={marks}
      passed={passed}
      onDismiss={() => steps.dismiss(progress.currentRow)}
    />
  )
  const tools = [
    { name: 'zoomIn', icon: 'plus', className: 'zoom', run: () => canvas.current?.zoomBy(1.5) },
    { name: 'zoomOut', icon: 'minus', className: 'zoom', run: () => canvas.current?.zoomBy(1 / 1.5) },
    { name: 'showAll', icon: 'fit', className: 'fit', run: () => canvas.current?.fit() },
    { name: 'showCurrent', icon: 'target', className: undefined, run: () => canvas.current?.centre(next, minScale) },
  ] as const
  const smaller = size === 'full' ? ({ size: 'compact', name: 'compactPanel' } as const) : ({ size: 'mini', name: 'miniPanel' } as const)
  const resize = (to: PanelSize) => {
    flushSync(() => setSize(to))
    // The button that was tapped may be gone.
    panel.current?.querySelector<HTMLElement>('.size, .open-tools')?.focus()
  }
  // A phone on its side is not tall enough for the counters and one column of buttons.
  const inHeader = turned && size === 'mini'
  const beside = inHeader && (dock === 'left' || dock === 'right')
  const counters = (
    <div className={size === 'full' ? 'counters' : 'counters small'}>
      <NumberBlock tone="lime" arrow={finished ? '✓' : arrow} label={t('counterRow')} value={progress.currentRow} total={t('ofTotal', { total: chart.rows })}
        garment={chart.rowOffset !== 0 && t('garmentStitch', { stitch: progress.currentRow + chart.rowOffset })} />
      <NumberBlock tone="cream" label={t('counterStitch')} value={finished ? chart.stitches : stitch} total={t('ofTotal', { total: chart.stitches })}
        garment={chart.stitchOffset !== 0 && t('garmentStitch', { stitch: (finished ? chart.stitches : stitch) + chart.stitchOffset })} />
    </div>
  )
  return (
    <main className={beside ? 'tracker beside' : 'tracker'} data-side={beside ? dock : undefined}>
      <header className="tracker-head">
        <a className="round" href={paths.project(chart.projectId)} aria-label={t('back')} title={t('back')}><Icon name="back" /></a>
        <div>
          <h1>{projectName}</h1>
          <p>{chart.name} · {t(craft).toLocaleLowerCase(language)}</p>
        </div>
        {inHeader && counters}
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

      <div className={size === 'full' ? 'workspace' : `workspace ${size}`} data-dock={dock}>
        <div ref={panel} className="panel">
          {!inHeader && counters}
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
          {size === 'mini' ? (
            <ToolsMenu>
              {(close) => (
                <>
                  {tools.map((tool) => (
                    <button key={tool.name} onClick={() => {
                      tool.run()
                      // Zooming often takes more than one tap.
                      if (tool.className !== 'zoom') close()
                    }}><Icon name={tool.icon} /><span>{t(tool.name)}</span></button>
                  ))}
                  <button onClick={() => resize('compact')}><Icon name="grow" /><span>{t('compactPanel')}</span></button>
                  <button onClick={() => resize('full')}><Icon name="grow" /><span>{t('fullPanel')}</span></button>
                  <MovePanel panel={panel} dock={dock} labelled onDock={(next) => {
                    setDock(next)
                    close()
                  }} />
                </>
              )}
            </ToolsMenu>
          ) : (
            <div className="tools">
              {tools.map((tool) => (
                <button key={tool.name} className={tool.className} aria-label={t(tool.name)} title={t(tool.name)} onClick={tool.run}><Icon name={tool.icon} /></button>
              ))}
              <button className="size" aria-label={t(smaller.name)} title={t(smaller.name)} onClick={() => resize(smaller.size)}><Icon name="shrink" /></button>
              <MovePanel panel={panel} dock={dock} onDock={setDock} />
            </div>
          )}
          <div className="panel-rest">
            <div className="card-space">
              <div ref={space} aria-live="polite">{card && reminder}</div>
            </div>
            <Controls t={t} steps={steps} finished={finished} />
          </div>
        </div>
        <div ref={chartBox} className="tracker-canvas">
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
