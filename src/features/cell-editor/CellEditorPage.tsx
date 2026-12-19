import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { paths } from '../../app/router'
import { db } from '../../db/db'
import { updateCells } from '../../db/repository'
import { ensureThumbnail } from '../../db/thumbnails'
import { CellsEditor, countCells, MAX_EDITOR_COLOURS, type Cell } from '../../domain/cells/editor'
import { hexToRgb } from '../../domain/cells/pixels'
import { screenToImage } from '../../domain/grid/mapping'
import type { CellsChart, ChartCells, Craft, PaletteEntry, Point } from '../../domain/types'
import { useI18n } from '../../i18n'
import { cellsPicture } from '../../ui/cellsPicture'
import { Icon } from '../../ui/Icon'
import { useNotify } from '../../ui/Notice'
import { ZoomCanvas, type ZoomCanvasHandle } from '../../ui/ZoomCanvas'
import './editor.css'
import { createSaver } from './saver'

const TOOLS = ['hand', 'paint', 'fill', 'pick'] as const
type Tool = (typeof TOOLS)[number]

/** Offered one after another when a color is added. */
const NEW_COLOURS = ['#f6d55c', '#d1495b', '#3b6fb6', '#8e5ea2', '#f4faea', '#1d2a1f', '#ff8a5c', '#5f9e6e']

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

/** Black or white, whichever is easier to read on a color. */
function readableOn(color: string): string {
  const [r, g, b] = hexToRgb(color)
  return r * 0.299 + g * 0.587 + b * 0.114 > 140 ? '#000000' : '#ffffff'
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
  const [merging, setMerging] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saver] = useState(() =>
    createSaver(
      () => updateCells(chart.id, { palette: editor.palette, data: editor.data.slice() }),
      () => notify(t('saveFailed')),
      setSaving,
    ),
  )
  useEffect(() => () => void saver.idle().then(() => ensureThumbnail(chart.id)), [saver, chart.id])

  const { palette } = editor
  const picture = useMemo(() => cellsPicture(chart, { palette, data: editor.data }), [chart, palette, editor])
  const counts = countCells(editor.data, palette.length)
  const number = (n: number) => n.toLocaleString(language)

  const show = (changed: number[]) => {
    picture.refresh(changed)
    canvas.current?.redraw()
  }
  const changed = () => {
    setVersion((v) => v + 1)
    saver.request()
  }
  const cellAt = (p: Point): Cell => ({
    column: Math.floor((p.x / picture.width) * chart.stitches),
    line: Math.floor((p.y / picture.height) * chart.rows),
  })

  const travel = (direction: 'undo' | 'redo') => {
    if (direction === 'undo' ? !editor.canUndo : !editor.canRedo) return
    show(editor[direction]())
    // The selected color may not exist at that point.
    setSelected((n) => Math.min(n, editor.palette.length))
    setMerging(false)
    changed()
  }
  const keys = useRef(travel)
  useEffect(() => {
    keys.current = travel
  })
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return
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
    if (merging && n !== selected) {
      const into = editor.merge(selected, n)
      if (into !== null) {
        setSelected(into)
        changed()
      }
    } else {
      setSelected(n)
    }
    setMerging(false)
  }
  const add = () => {
    const color = NEW_COLOURS.find((c) => palette.every((e) => e.color !== c)) ?? '#888888'
    const n = editor.addColour({ id: crypto.randomUUID(), name: '', color })
    if (n === null) return
    setSelected(n)
    setMerging(false)
    changed()
  }
  const recolour = (color: string) => {
    if (editor.recolour(selected, color)) changed()
  }

  const entryName = (n: number) => (n === 0 ? t('emptyCells') : palette[n - 1]!.name || t('colourName', { n }))
  const status = merging
    ? t('mergeHint', { name: entryName(selected) })
    : `${t('gridSize', { stitches: chart.stitches, rows: chart.rows })} · ${t(saving ? 'savingChanges' : 'savedChanges')}`

  return (
    <main className="editor">
      <header>
        <a className="round" href={paths.project(chart.projectId)} aria-label={t('back')} title={t('back')}><Icon name="back" /></a>
        <div>
          <h1>{chart.name}</h1>
          <p role="status" className={merging ? 'hint' : ''}>{status}</p>
        </div>
        <a className="button" href={paths.chart(chart.id)}>{t('doneEditing')}</a>
      </header>

      <div className="editor-canvas">
        <ZoomCanvas
          ref={canvas}
          picture={picture}
          label={t('editorCanvas')}
          draw={() => {}}
          onTap={tap}
          onGrab={(p, view) => {
            if (tool !== 'paint') return null
            show(editor.startStroke(cellAt(screenToImage(p, view)), selected))
            return {
              move: (q) => show(editor.continueStroke(cellAt(q))),
              end: () => {
                if (editor.endStroke()) changed()
              },
              cancel: () => show(editor.cancelStroke()),
            }
          }}
        />
      </div>

      <div className="editor-panel">
        <div className="editor-tools">
          {TOOLS.map((name) => (
            <button key={name} aria-pressed={tool === name} aria-label={t(`tool_${name}`)} title={t(`tool_${name}`)} onClick={() => setTool(name)}><Icon name={name} /></button>
          ))}
          <button aria-label={t('undo')} title={t('undo')} disabled={!editor.canUndo} onClick={() => travel('undo')}><Icon name="undo" /></button>
          <button aria-label={t('redo')} title={t('redo')} disabled={!editor.canRedo} onClick={() => travel('redo')}><Icon name="redo" /></button>
        </div>

        <div className="legend" role="group" aria-label={t('legend')}>
          {[0, ...palette.map((_, i) => i + 1)].map((n) => (
            <Swatch
              key={n === 0 ? 'empty' : palette[n - 1]!.id}
              n={n}
              entry={palette[n - 1]}
              pressed={selected === n}
              count={number(counts[n]!)}
              label={t('legendEntry', { name: entryName(n), count: number(counts[n]!) })}
              onClick={() => choose(n)}
            />
          ))}
        </div>

        <div className="editor-colours">
          <ColourButton label={t('changeColour')} value={palette[selected - 1]?.color} onChange={recolour} />
          <button aria-pressed={merging} disabled={selected === 0} onClick={() => setMerging(!merging)}>{t('mergeColour')}</button>
          <button disabled={palette.length >= MAX_EDITOR_COLOURS} onClick={add}>{t('addColour')}</button>
        </div>

        <div className="editor-view">
          <button aria-label={t('zoomIn')} title={t('zoomIn')} onClick={() => canvas.current?.zoomBy(1.5)}><Icon name="plus" /></button>
          <button aria-label={t('zoomOut')} title={t('zoomOut')} onClick={() => canvas.current?.zoomBy(1 / 1.5)}><Icon name="minus" /></button>
          <button aria-label={t('showAll')} title={t('showAll')} onClick={() => canvas.current?.fit()}><Icon name="fit" /></button>
        </div>
      </div>
    </main>
  )
}

interface SwatchProps {
  n: number
  entry?: PaletteEntry
  pressed: boolean
  count: string
  label: string
  onClick: () => void
}

function Swatch({ n, entry, pressed, count, label, onClick }: SwatchProps) {
  const style = entry?.color ? ({ background: entry.color, color: readableOn(entry.color) } as CSSProperties) : undefined
  return (
    <button aria-pressed={pressed} aria-label={label} title={label} onClick={onClick}>
      <span className="swatch" style={style}>{n === 0 ? '·' : (entry?.symbol ?? n)}</span>
      <span>{count}</span>
    </button>
  )
}

function ColourButton({ label, value, onChange }: { label: string; value?: string; onChange: (color: string) => void }) {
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
    if (input.current) input.current.value = value ?? '#888888'
  }, [value])
  return (
    <label className="button colour-button" aria-disabled={value === undefined}>
      {label}
      <input ref={input} type="color" disabled={value === undefined} />
    </label>
  )
}
