import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { goTo, paths } from '../../app/router'
import { db } from '../../db/db'
import { addCellsChart, createProjectWithCells } from '../../db/repository'
import { ensureThumbnail } from '../../db/thumbnails'
import { MAX_COLOURS, MIN_COLOURS, type Mode } from '../../domain/convert/convert'
import { DEFAULT_DETAIL, MAX_DETAIL, threshold } from '../../domain/convert/illustration'
import { defaultRatio, fitsLimits, gaugeRatio, MIN_CELLS_SIDE, rowsFor, startSize, stitchesFor } from '../../domain/convert/size'
import type { Pixels } from '../../domain/grid/warp'
import { DEFAULT_LAYOUT, MAX_CELLS, MAX_CELLS_SIDE, type Craft, type Project } from '../../domain/types'
import { useI18n } from '../../i18n'
import { parseDecimal } from '../../domain/decimal'
import { readPixels } from '../../platform/pixels'
import { requestPersistence } from '../../platform/storage'
import { cellsPicture } from '../../ui/cellsPicture'
import { useNotify } from '../../ui/Notice'
import { ZoomCanvas, type ZoomCanvasHandle } from '../../ui/ZoomCanvas'
import { NumberField, parseWhole } from '../grid-fit/LayoutFields'
import { CraftField } from '../projects/CraftField'
import { usePreview } from './usePreview'

const MODES: Mode[] = ['illustration', 'photo']

export function CreateChartPage({ projectId }: { projectId?: string }) {
  const { t } = useI18n()
  const project = useLiveQuery(async () => (projectId ? ((await db.projects.get(projectId)) ?? null) : 'new'), [projectId])
  if (project === undefined) return <p className="page">{t('loading')}</p>
  if (project === null) return <p className="page">{t('notFound')} <a href={paths.home}>{t('projects')}</a></p>
  return <CreateForm project={project === 'new' ? undefined : project} />
}

/** Without a project, a new one is created together with the chart. */
function CreateForm({ project }: { project?: Project }) {
  const { forCraft, language } = useI18n()
  const notify = useNotify()
  const canvas = useRef<ZoomCanvasHandle>(null)
  const [projectName, setProjectName] = useState('')
  const [newCraft, setNewCraft] = useState<Craft>('knitting')
  const craft = project?.craft ?? newCraft
  const t = forCraft(craft)

  const [file, setFile] = useState<File | null>(null)
  const [pixels, setPixels] = useState<Pixels | null>(null)
  const [status, setStatus] = useState<'idle' | 'processing' | 'failed'>('idle')
  const [name, setName] = useState('')
  /** As typed. With the proportions locked, only the side changed last counts, and the other follows. */
  const [size, setSize] = useState({ stitches: '', rows: '', last: 'stitches' as 'stitches' | 'rows' })
  const [locked, setLocked] = useState(true)
  const [gauge, setGauge] = useState({ stitches: '', rows: '' })
  /** Until the user chooses, the mode that suits the picture is used. */
  const [chosenMode, setChosenMode] = useState<Mode | null>(null)
  const [detail, setDetail] = useState(DEFAULT_DETAIL)
  const [chosenColours, setColours] = useState(6)
  // The craft may change after the number was chosen.
  const colours = Math.min(chosenColours, MAX_COLOURS[craft])
  const [dither, setDither] = useState(false)
  const [emptyBackground, setEmptyBackground] = useState(false)
  const [saving, setSaving] = useState(false)

  const gaugeNumbers = { stitches: parseDecimal(gauge.stitches), rows: parseDecimal(gauge.rows) }
  const gaugeFilled = gauge.stitches.trim() !== '' && gauge.rows.trim() !== ''
  const fromGauge = gaugeFilled ? gaugeRatio(gaugeNumbers.stitches, gaugeNumbers.rows) : null
  const gaugeValid = gaugeFilled ? fromGauge !== null : [gauge.stitches, gauge.rows].every((s) => s.trim() === '' || parseDecimal(s) > 0)
  const ratio = fromGauge ?? defaultRatio(craft)

  const shown = { stitches: size.stitches, rows: size.rows }
  if (locked && pixels) {
    const follow = (n: number) => (Number.isNaN(n) ? '' : String(n))
    if (size.last === 'stitches') shown.rows = follow(rowsFor(parseWhole(size.stitches), pixels, ratio))
    else shown.stitches = follow(stitchesFor(parseWhole(size.rows), pixels, ratio))
  }
  const stitches = parseWhole(shown.stitches)
  const rows = parseWhole(shown.rows)
  const sizeValid = fitsLimits(stitches, rows)
  const { preview, failed, current, suggested } = usePreview(pixels, (suggestion) =>
    sizeValid ? { mode: chosenMode ?? suggestion, stitches, rows, colours, dither, detail, emptyBackground } : null,
  )
  const mode = chosenMode ?? suggested

  const picture = useMemo(
    () =>
      preview &&
      cellsPicture(
        { ...DEFAULT_LAYOUT, rows: preview.settings.rows, stitches: preview.settings.stitches, cellRatio: ratio },
        { palette: preview.colours.map((color) => ({ id: color, name: '', color })), data: preview.data },
      ),
    [preview, ratio],
  )
  // A different grid is a different shape, so the old position makes no sense.
  useEffect(() => {
    canvas.current?.fit()
  }, [picture?.width, picture?.height])

  useEffect(() => {
    if (!file) return
    let active = true
    setStatus('processing')
    readPixels(file).then(
      (result) => {
        if (!active) return
        const start = startSize(result, ratio)
        setSize({ stitches: String(start.stitches), rows: String(start.rows), last: 'stitches' })
        setLocked(start.keeps)
        setChosenMode(null)
        setPixels(result)
        setStatus('idle')
      },
      () => {
        if (!active) return
        setPixels(null)
        setStatus('failed')
      },
    )
    return () => {
      active = false
    }
    // The shape of the cells only matters for the size to start with.
  }, [file])

  const nothingLeft = preview !== null && preview.colours.length === 0
  const ready = current && !nothingLeft && !failed && status === 'idle' && gaugeValid && name.trim() !== '' && (project !== undefined || projectName.trim() !== '')

  const save = async (e: FormEvent) => {
    e.preventDefault()
    if (!ready || !preview) return
    setSaving(true)
    const chart = { ...DEFAULT_LAYOUT, name: name.trim(), rows: preview.settings.rows, stitches: preview.settings.stitches, cellRatio: ratio }
    const cells = { palette: preview.colours.map((color) => ({ id: crypto.randomUUID(), name: '', color })), data: preview.data }
    try {
      const id = project
        ? await addCellsChart(project.id, chart, cells)
        : await createProjectWithCells(projectName.trim(), craft, chart, cells)
      // Not awaited: some browsers ask the user, and that must not block the app.
      if (!project) void requestPersistence()
      void ensureThumbnail(id)
      goTo(paths.cells(id))
    } catch {
      setSaving(false)
      notify(t('saveFailed'))
    }
  }

  return (
    <form className="page" onSubmit={save}>
      <div className="bar">
        <a className="button" href={project ? paths.project(project.id) : paths.home}>{t('back')}</a>
        <h1>{t('createFromPicture')}</h1>
      </div>

      <label className="field">
        {t('picture')}
        <input
          type="file"
          accept="image/*"
          onChange={(e) => {
            const chosen = e.target.files?.[0]
            if (!chosen) return
            setFile(chosen)
            if (!name) setName(chosen.name.replace(/\.[^.]+$/, '').slice(0, 100))
          }}
        />
      </label>
      <p className="muted">{t('pictureNotKept')}</p>
      {status === 'processing' && <p role="status">{t('processing')}</p>}
      {status === 'failed' && <p className="error" role="alert">{t('imageFailed')}</p>}

      {pixels && status !== 'failed' && (
        <>
          <section className="adjuster">
            <div className="crop-area preview">
              {picture && <ZoomCanvas ref={canvas} picture={picture} label={t('previewCanvas')} draw={() => {}} />}
            </div>
            <div className="bar">
              <button type="button" aria-label={t('zoomIn')} onClick={() => canvas.current?.zoomBy(1.5)}>+</button>
              <button type="button" aria-label={t('zoomOut')} onClick={() => canvas.current?.zoomBy(1 / 1.5)}>−</button>
              <button type="button" onClick={() => canvas.current?.fit()}>{t('showAll')}</button>
              <p className="muted" role="status">
                {!failed && sizeValid && (current && preview ? t('previewColours', { n: preview.colours.length }) : t('converting'))}
              </p>
            </div>
            {failed && <p className="error" role="alert">{t('convertFailed')}</p>}
            {nothingLeft && <p className="error" role="alert">{t('nothingLeft')}</p>}

            <div className="fields">
              {(['stitches', 'rows'] as const).map((side) => (
                <NumberField key={side} label={t(side)} value={shown[side]} invalid={!sizeValid} onChange={(value) => setSize({ ...shown, [side]: value, last: side })} />
              ))}
            </div>
            {!sizeValid && <p className="error" role="alert">{t('cellsRange', { min: MIN_CELLS_SIDE, max: MAX_CELLS_SIDE, cells: MAX_CELLS.toLocaleString(language) })}</p>}
            <label className="check">
              <input
                type="checkbox"
                checked={locked}
                onChange={(e) => {
                  // What is shown stays, until one side is changed.
                  setSize({ ...shown, last: size.last })
                  setLocked(e.target.checked)
                }}
              />
              {t('keepProportions')}
            </label>
            <fieldset className="segments">
              <legend>{t('mode')}</legend>
              {MODES.map((m) => (
                <label key={m}>
                  <input type="radio" name="mode" checked={mode === m} onChange={() => setChosenMode(m)} />
                  {t(`mode_${m}`)}
                </label>
              ))}
            </fieldset>
            <p className="muted">{t(mode === 'photo' ? 'modeHint_photo' : 'modeHint_illustration')}</p>
            <label className="field">
              {t('colourCount', { n: colours })}
              <input type="range" min={MIN_COLOURS} max={MAX_COLOURS[craft]} value={colours} onChange={(e) => setColours(Number(e.target.value))} />
            </label>
            {mode === 'photo' ? (
              <label className="check">
                <input type="checkbox" checked={dither} onChange={(e) => setDither(e.target.checked)} />
                {t('dither')}
              </label>
            ) : (
              <label className="field">
                {t('detail', { percent: Math.round(threshold(detail) * 100) })}
                <input type="range" min={0} max={MAX_DETAIL} step={10} value={detail} onChange={(e) => setDetail(Number(e.target.value))} />
              </label>
            )}
            <label className="check">
              <input type="checkbox" checked={emptyBackground} onChange={(e) => setEmptyBackground(e.target.checked)} />
              {t('emptyBackground')}
            </label>

            <h2>{t('gauge')}</h2>
            <p className="muted">{t('gaugeHint', { ratio: ratio.toLocaleString(language, { maximumFractionDigits: 2 }) })}</p>
            <div className="fields">
              {(['stitches', 'rows'] as const).map((side) => (
                <label key={side} className="field">
                  {t(`gauge_${side}`)}
                  <input inputMode="decimal" value={gauge[side]} aria-invalid={!gaugeValid} onChange={(e) => setGauge({ ...gauge, [side]: e.target.value })} />
                </label>
              ))}
            </div>
            {!gaugeValid && <p className="error" role="alert">{t('gaugeRange')}</p>}
          </section>

          {!project && (
            <>
              <label className="field">
                {t('projectName')}
                <input value={projectName} maxLength={100} placeholder={t('projectNameExample')} onChange={(e) => setProjectName(e.target.value)} />
              </label>
              <CraftField value={newCraft} onChange={setNewCraft} />
            </>
          )}
          <label className="field">
            {t('chartName')}
            <input value={name} maxLength={100} onChange={(e) => setName(e.target.value)} />
          </label>
          <button className="primary" disabled={saving || !ready}>{t('createChart')}</button>
        </>
      )}
    </form>
  )
}
