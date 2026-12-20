import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useMemo, useRef, useState } from 'react'
import { paths } from '../../app/router'
import { db } from '../../db/db'
import { updateCells } from '../../db/repository'
import { ensureThumbnail } from '../../db/thumbnails'
import { CellsEditor, countCells, MAX_EDITOR_COLOURS, type Cell } from '../../domain/cells/editor'
import { showCode } from '../../domain/cells/threads'
import { columnToStitch, lineToRow } from '../../domain/grid/layout'
import { screenToImage, type View } from '../../domain/grid/mapping'
import type { CellsChart, ChartCells, Craft, PaletteEntry, Point, Thread } from '../../domain/types'
import { useI18n } from '../../i18n'
import { cellsPicture } from '../../ui/cellsPicture'
import { Icon } from '../../ui/Icon'
import { useNotify } from '../../ui/Notice'
import { ZoomCanvas, type ZoomCanvasHandle } from '../../ui/ZoomCanvas'
import './editor.css'
import { COMFORTABLE_CELL, paintDrag } from './paintDrag'
import { createSaver } from './saver'
import { Swatch } from './Swatch'
import { ThreadsDialog } from './ThreadsDialog'

const TOOLS = ['hand', 'paint', 'fill', 'pick'] as const
type Tool = (typeof TOOLS)[number]

export function CellEditorPage({ chartId }: { chartId: string }) {
  const { t } = useI18n()
  const [data, setData] = useState<{ chart: CellsChart; cells: ChartCells; craft: Craft } | null>()
  // Read once: from here on, the editor has the latest version, and writes it back.
  useEffect(() => {
    let active = true
    void db
      .transaction('r', db.charts, db.cells, db.projects, async () => {
        const chart = await db.charts.get(chartId)
        const cells = await db.cells.get(chartId)
        const project = chart && (await db.projects.get(chart.projectId))
        return chart?.source === 'cells' && cells && project ? { chart, cells, craft: project.craft } : null
      })
      .then((found) => active && setData(found), () => active && setData(null))
    return () => {
      active = false
    }
  }, [chartId])
  // Deleted in another window.
  const exists = useLiveQuery(async () => (await db.charts.where('id').equals(chartId).count()) > 0, [chartId])

  if (data === null || exists === false) return <p className="page">{t('notFound')} <a href={paths.home}>{t('projects')}</a></p>
  if (!data) return <p className="page">{t('loading')}</p>
  return <Editor {...data} />
}

function Editor({ chart, cells, craft }: { chart: CellsChart; cells: ChartCells; craft: Craft }) {
  const { forCraft, language } = useI18n()
  const t = forCraft(craft)
  const notify = useNotify()
  const canvas = useRef<ZoomCanvasHandle>(null)
  const [editor] = useState(() => new CellsEditor(cells, chart.stitches, chart.rows))
  // The editor is not React state: cells change many times during a stroke, without a render.
  const [, setVersion] = useState(0)
  const [tool, setTool] = useState<Tool>('hand')
  const [selected, setSelected] = useState(Math.min(1, cells.palette.length))
  /** Waits for the color that replaces the selected one. */
  const [replacing, setReplacing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [failed, setFailed] = useState(false)
  const [showThreads, setShowThreads] = useState(false)
  /** Where the last tap or stroke ended. */
  const [last, setLast] = useState<Cell | null>(null)
  /** Until then, a hint says how to do it. */
  const [painted, setPainted] = useState(false)
  /** A tap has zoomed in instead of painting. */
  const [zoomed, setZoomed] = useState(false)
  const [saver] = useState(() =>
    createSaver(
      () => updateCells(chart.id, { palette: editor.palette, data: editor.data.slice() }),
      () => {
        setFailed(true)
        notify(t('saveFailed'))
      },
      setSaving,
    ),
  )
  useEffect(() => () => void saver.idle().then(() => ensureThumbnail(chart.id)), [saver, chart.id])

  /** Takes the offer to undo a replacement away. */
  const dismiss = useRef(() => {})
  useEffect(() => () => dismiss.current(), [])

  const { palette } = editor
  const picture = useMemo(() => cellsPicture(chart, { palette, data: editor.data }), [chart, palette, editor])
  const counts = countCells(editor.data, palette.length)
  const number = (n: number) => n.toLocaleString(language)

  const show = (changed: number[]) => {
    picture.refresh(changed)
    canvas.current?.redraw()
  }
  const changed = () => {
    // It would undo this change instead.
    dismiss.current()
    setVersion((v) => v + 1)
    setFailed(false)
    saver.request()
  }
  const cellAt = (p: Point): Cell => ({
    column: Math.floor((p.x / picture.width) * chart.stitches),
    line: Math.floor((p.y / picture.height) * chart.rows),
  })
  const cellSize = { width: picture.width / chart.stitches, height: picture.height / chart.rows }
  const shorterSide = Math.min(cellSize.width, cellSize.height)
  const drawLast = (ctx: CanvasRenderingContext2D, view: View) => {
    if (!last) return
    const [w, h] = [cellSize.width * view.scale, cellSize.height * view.scale]
    // Light on dark, so that it can be seen on every color.
    for (const [style, width] of [['#ffffff', 5], ['#000000', 2]] as const) {
      ctx.strokeStyle = style
      ctx.lineWidth = width
      ctx.strokeRect(view.x + last.column * w, view.y + last.line * h, w, h)
    }
  }

  const travel = (direction: 'undo' | 'redo') => {
    if (direction === 'undo' ? !editor.canUndo : !editor.canRedo) return
    show(editor[direction]())
    // The selected color may not exist at that point.
    setSelected((n) => Math.min(n, editor.palette.length))
    setReplacing(false)
    setLast(null)
    changed()
  }
  const keys = useRef(travel)
  useEffect(() => {
    keys.current = travel
  })
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return
      // There, it belongs to the text that is being typed.
      if (e.target instanceof Element && e.target.closest('dialog')) return
      const key = e.key.toLowerCase()
      if (key !== 'z' && key !== 'y') return
      e.preventDefault()
      keys.current(key === 'y' || e.shiftKey ? 'redo' : 'undo')
    }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [])

  const tap = (p: Point) => {
    const cell = cellAt(p)
    const value = editor.valueAt(cell)
    if (value === null) return
    if (tool === 'fill') {
      const filled = editor.fill(cell, selected)
      if (filled.length === 0) return
      show(filled)
      changed()
    } else if (tool === 'pick') {
      setSelected(value)
      setTool('paint')
    }
  }
  const choose = (n: number) => {
    if (replacing && n !== selected) replaced(editor.merge(selected, n))
    else setSelected(n)
    setReplacing(false)
  }
  const replaceWith = (color: string) => {
    const { thread } = editor.palette[selected - 1]!
    replaced(editor.replace(selected, color), color, thread)
    setReplacing(false)
  }
  /** After the selected color was replaced. `color` is set if it was not chosen from the palette. `thread` is the one it had. */
  const replaced = (into: number | null, color?: string, thread?: Thread) => {
    if (into === null) return
    const from = selected
    const name = entryName(into)
    setSelected(into)
    changed()
    const text = t('colourReplaced', { name: color ? `${name} (${color})` : name, count: number(counts[from]!) })
    // With a color of the chart, the thread of that one counts.
    const lost = thread && !editor.palette[into - 1]?.thread
    dismiss.current = notify(lost ? `${text} ${t('threadRemoved', { code: showCode(thread) })}` : text, {
      label: t('undo'),
      run: () => {
        keys.current('undo')
        setSelected(from)
      },
    })
  }
  const add = (color: string) => {
    const existing = editor.find(color)
    const n = existing ?? editor.addColour({ id: crypto.randomUUID(), name: '', color })
    if (n === null) return
    setSelected(n)
    setTool('paint')
    if (existing === null) changed()
    else notify(t('colourExists', { name: entryName(n) }))
  }

  const entryName = (n: number) => (n === 0 ? t('emptyCells') : editor.palette[n - 1]!.name || t('colourName', { n }))
  const codeOf = (n: number) => {
    const thread = craft === 'embroidery' ? palette[n - 1]?.thread : undefined
    return thread && showCode(thread)
  }
  const legendName = (n: number) => [entryName(n), ...(codeOf(n) ? [t('threadWithCode', { code: codeOf(n)! })] : [])].join(', ')
  const status = replacing
    ? t('replaceColourHint', { name: entryName(selected) })
    : `${last ? t('cellPosition', { row: lineToRow(chart, last.line), stitch: columnToStitch(chart, last.column) }) : t('gridSize', { stitches: chart.stitches, rows: chart.rows })} · ${t(saving ? 'savingChanges' : 'savedChanges')}`
  const hint = zoomed ? t('zoomedHint') : painted ? '' : tool === 'hand' ? t('choosePaintHint') : tool === 'paint' ? t('paintHint') : ''

  return (
    <main className="editor">
      <header>
        <a className="round" href={paths.project(chart.projectId)} aria-label={t('back')} title={t('back')}><Icon name="back" /></a>
        <div>
          <h1>{chart.name}</h1>
          <p role="status" className={replacing ? 'hint' : ''}>{status}</p>
        </div>
        <a className="button" href={paths.chart(chart.id)}>{t('doneEditing')}</a>
      </header>

      <div className="editor-canvas">
        <ZoomCanvas
          ref={canvas}
          picture={picture}
          label={t('editorCanvas')}
          draw={drawLast}
          onTap={tap}
          onGrab={(p, view, _, touch) => {
            if (tool !== 'paint') return null
            return paintDrag({ start: screenToImage(p, view), scale: view.scale, cell: shorterSide * view.scale, touch }, {
              begin: (q) => show(editor.startStroke(cellAt(q), selected)),
              move: (q) => show(editor.continueStroke(cellAt(q))),
              end: (q) => {
                const cell = cellAt(q)
                setLast(editor.valueAt(cell) === null ? null : cell)
                setZoomed(false)
                if (!editor.endStroke()) return
                setPainted(true)
                changed()
              },
              cancel: () => show(editor.cancelStroke()),
              tooSmall: (q) => {
                canvas.current?.centre(q, COMFORTABLE_CELL / shorterSide)
                setZoomed(true)
              },
            })
          }}
        />
        <p className="editor-hint" aria-live="polite">{hint}</p>
      </div>

      <div className="editor-panel">
        <div className="editor-tools">
          {TOOLS.map((name) => (
            <button key={name} aria-pressed={tool === name} aria-label={t(`tool_${name}`)} title={t(`tool_${name}`)} onClick={() => { setTool(name); setZoomed(false) }}><Icon name={name} /><span>{t(`toolLabel_${name}`)}</span></button>
          ))}
        </div>

        <div className="legend" role="group" aria-label={t('legend')}>
          {[0, ...palette.map((_, i) => i + 1)].map((n) => (
            <LegendButton
              key={n === 0 ? 'empty' : palette[n - 1]!.id}
              n={n}
              entry={palette[n - 1]}
              pressed={selected === n}
              count={number(counts[n]!)}
              label={t('legendEntry', { name: legendName(n), count: number(counts[n]!) })}
              code={codeOf(n)}
              onClick={() => choose(n)}
            />
          ))}
        </div>

        <div className={craft === 'embroidery' && !replacing ? 'editor-colours with-threads' : 'editor-colours'}>
          {replacing ? (
            <>
              <ColourButton key="other" label={t('otherColour')} value={palette[selected - 1]?.color ?? '#888888'} onChange={replaceWith} />
              <button onClick={() => setReplacing(false)}>{t('cancel')}</button>
            </>
          ) : (
            <>
              <button disabled={selected === 0} onClick={() => setReplacing(true)}>{t('replaceColour')}</button>
              {/* Starts at a color that is there already, because choosing the same one is not reported by the browser. */}
              <ColourButton key="add" label={t('addColour')} value={palette[selected - 1]?.color ?? palette[0]?.color ?? '#888888'} disabled={palette.length >= MAX_EDITOR_COLOURS} onChange={add} />
              {craft === 'embroidery' && <button disabled={palette.length === 0} onClick={() => setShowThreads(true)}>{t('threads')}</button>}
            </>
          )}
        </div>

        <div className="editor-view">
          <button aria-label={t('undo')} title={t('undo')} disabled={!editor.canUndo} onClick={() => travel('undo')}><Icon name="undo" /></button>
          <button aria-label={t('redo')} title={t('redo')} disabled={!editor.canRedo} onClick={() => travel('redo')}><Icon name="redo" /></button>
          <button aria-label={t('zoomIn')} title={t('zoomIn')} onClick={() => canvas.current?.zoomBy(1.5)}><Icon name="plus" /></button>
          <button aria-label={t('zoomOut')} title={t('zoomOut')} onClick={() => canvas.current?.zoomBy(1 / 1.5)}><Icon name="minus" /></button>
          <button aria-label={t('showAll')} title={t('showAll')} onClick={() => canvas.current?.fit()}><Icon name="fit" /></button>
        </div>
      </div>
      {showThreads && (
        <ThreadsDialog
          palette={palette}
          counts={counts}
          failed={failed}
          entryName={entryName}
          onChange={(n, thread) => editor.setThread(n, thread) && changed()}
          onClose={() => setShowThreads(false)}
        />
      )}
    </main>
  )
}

interface LegendButtonProps {
  n: number
  entry?: PaletteEntry
  pressed: boolean
  count: string
  label: string
  /** Of its thread. */
  code?: string
  onClick: () => void
}

function LegendButton({ n, entry, pressed, count, label, code, onClick }: LegendButtonProps) {
  return (
    <button aria-pressed={pressed} aria-label={label} title={label} onClick={onClick}>
      <Swatch n={n} entry={entry} />
      <span>{code && <strong>{code}</strong>}{count}</span>
    </button>
  )
}

interface ColourButtonProps {
  label: string
  /** Where the color picker starts. */
  value: string
  disabled?: boolean
  onChange: (color: string) => void
}

function ColourButton({ label, value, disabled = false, onChange }: ColourButtonProps) {
  const input = useRef<HTMLInputElement>(null)
  const latest = useRef(onChange)
  useEffect(() => {
    latest.current = onChange
  })
  useEffect(() => {
    const element = input.current
    if (!element) return
    // React's onChange fires for every movement in the color picker. This one fires once, at the end.
    const commit = () => latest.current(element.value)
    element.addEventListener('change', commit)
    return () => element.removeEventListener('change', commit)
  }, [])
  useEffect(() => {
    if (input.current) input.current.value = value
  }, [value])
  return (
    <label className="button colour-button" aria-disabled={disabled}>
      {label}
      <input ref={input} type="color" disabled={disabled} />
    </label>
  )
}
