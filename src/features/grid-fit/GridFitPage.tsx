import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useState, type FormEvent } from 'react'
import { goTo, paths } from '../../app/router'
import { db } from '../../db/db'
import { addChart, updateChart, type NewChart, type NewImage } from '../../db/repository'
import { ensureThumbnail } from '../../db/thumbnails'
import { rectToQuad } from '../../domain/grid/mapping'
import { fitProgress } from '../../domain/progress/progress'
import { MAX_GRID, type Chart, type ChartImage, type Craft, type ImageChart, type Progress } from '../../domain/types'
import { useI18n } from '../../i18n'
import { guessKind, prepareImage, type ImageKind } from '../../platform/images'
import { useNotify } from '../../ui/Notice'
import { useBitmap } from '../../ui/useBitmap'
import { clearHistory } from '../tracker/undo'
import { GridAdjuster } from './GridAdjuster'

export function NewChartPage({ projectId }: { projectId: string }) {
  const { t } = useI18n()
  const project = useLiveQuery(async () => (await db.projects.get(projectId)) ?? null, [projectId])
  if (project === undefined) return <p className="page">{t('loading')}</p>
  if (project === null) return <p className="page">{t('notFound')} <a href={paths.home}>{t('projects')}</a></p>
  return <GridForm projectId={projectId} craft={project.craft} />
}

export function EditGridPage({ chartId }: { chartId: string }) {
  const { t } = useI18n()
  const data = useLiveQuery(async () => {
    const chart = await db.charts.get(chartId)
    if (chart?.source !== 'image') return null
    const image = await db.images.get(chart.imageId)
    const progress = await db.progress.get(chartId)
    const project = await db.projects.get(chart.projectId)
    return image && progress && project ? { chart, image, progress, project } : null
  }, [chartId])
  if (data === undefined) return <p className="page">{t('loading')}</p>
  if (data === null) return <p className="page">{t('notFound')} <a href={paths.home}>{t('projects')}</a></p>
  return <GridForm projectId={data.chart.projectId} craft={data.project.craft} existing={data} />
}

interface FormProps {
  projectId: string
  craft: Craft
  existing?: { chart: ImageChart; image: ChartImage; progress: Progress }
}

const DEFAULTS: NewChart = {
  name: '',
  rows: 50,
  stitches: 50,
  crop: rectToQuad({ x: 0.05, y: 0.05, width: 0.9, height: 0.9 }),
  firstRowEdge: 'bottom',
  stitchNumberingSide: 'right',
  firstRowDirection: 'rtl',
  alternating: true,
  rowOffset: 0,
  stitchOffset: 0,
}

function GridForm({ projectId, craft, existing }: FormProps) {
  const { forCraft, formatSize } = useI18n()
  const t = forCraft(craft)
  const notify = useNotify()
  // Edited separately from the stored chart, which may update while the form is open.
  const [form, setForm] = useState<NewChart>(() => existing?.chart ?? DEFAULTS)
  const [numbers, setNumbers] = useState(() => ({
    rows: String(form.rows),
    stitches: String(form.stitches),
    rowOffset: String(form.rowOffset),
    stitchOffset: String(form.stitchOffset),
  }))
  const [original] = useState(() => ({ crop: form.crop, rows: numbers.rows, stitches: numbers.stitches }))
  const [file, setFile] = useState<File | null>(null)
  const [kind, setKind] = useState<ImageKind>('chart')
  const [prepared, setPrepared] = useState<NewImage>()
  const [status, setStatus] = useState<'idle' | 'processing' | 'failed'>('idle')
  const [saving, setSaving] = useState(false)
  // Until a replacement is ready, or if it cannot be read, the stored image stays in use.
  const [stored] = useState(() => existing?.image)
  const image = prepared ?? stored
  const { bitmap, failed } = useBitmap(image?.blob)

  useEffect(() => {
    if (!file) return
    let active = true
    setPrepared(undefined)
    setStatus('processing')
    prepareImage(file, kind).then(
      (result) => {
        if (!active) return
        setPrepared(result)
        setStatus('idle')
      },
      () => active && setStatus('failed'),
    )
    return () => {
      active = false
    }
  }, [file, kind])

  const set = (changes: Partial<NewChart>) => setForm((f) => ({ ...f, ...changes }))
  const parse = (s: string) => (/^[-−]?\d{1,6}$/.test(s.trim()) ? Number(s.trim().replace('−', '-')) : NaN)
  const rows = parse(numbers.rows)
  const stitches = parse(numbers.stitches)
  const rowOffset = parse(numbers.rowOffset)
  const stitchOffset = parse(numbers.stitchOffset)
  const gridValid = [rows, stitches].every((n) => n >= 1 && n <= MAX_GRID)
  const offsetsValid = !Number.isNaN(rowOffset) && !Number.isNaN(stitchOffset)
  const sameCrop = form.crop.every((p, i) => p.x === original.crop[i]!.x && p.y === original.crop[i]!.y)
  const sameCounts = numbers.rows === original.rows && numbers.stitches === original.stitches
  const resetGrid = () => {
    set({ crop: original.crop })
    // A new chart has no original counts, only placeholders, so typed ones are kept.
    if (existing) setNumbers((n) => ({ ...n, rows: original.rows, stitches: original.stitches }))
  }
  const back = paths.project(projectId)

  const save = async (e: FormEvent) => {
    e.preventDefault()
    if (!image || !gridValid || !offsetsValid) return
    const { name, crop, firstRowEdge, stitchNumberingSide, firstRowDirection, alternating } = form
    const chart: NewChart = {
      name: name.trim(), crop, firstRowEdge, stitchNumberingSide, firstRowDirection, alternating,
      rows, stitches, rowOffset, stitchOffset,
    }
    if (existing) {
      const before = existing.progress
      const after = fitProgress(before, chart)
      const loses =
        after.completedRows.length < before.completedRows.length ||
        (!after.completedRows.includes(before.currentRow) &&
          (after.currentRow !== before.currentRow || after.stitchesDone < before.stitchesDone))
      if (loses && !confirm(t('shrinkWarning'))) return
    }
    setSaving(true)
    try {
      if (existing) {
        await updateChart(existing.chart.id, chart, prepared)
        void ensureThumbnail(existing.chart.id)
        // Undo steps from a different grid size may not fit any more.
        if (rows !== existing.chart.rows || stitches !== existing.chart.stitches) clearHistory(existing.chart.id)
        goTo(paths.chart(existing.chart.id))
      } else {
        const id = await addChart(projectId, chart, image)
        // Not awaited: it is only needed later, in the list.
        void ensureThumbnail(id)
        goTo(paths.chart(id))
      }
    } catch {
      setSaving(false)
      notify(t('saveFailed'))
    }
  }

  const numberField = (key: keyof typeof numbers, invalid: boolean) => (
    <label className="field">
      {t(key)}
      <input
        // Offsets may be negative, and numeric phone keypads often have no minus.
        inputMode={key === 'rows' || key === 'stitches' ? 'numeric' : 'text'}
        value={numbers[key]}
        aria-invalid={invalid}
        onChange={(e) => setNumbers((n) => ({ ...n, [key]: e.target.value }))}
      />
    </label>
  )

  return (
    <form className="page" onSubmit={save}>
      <div className="bar">
        <a className="button" href={back}>{t('back')}</a>
        <h1>{existing ? t('editGrid') : t('addChart')}</h1>
      </div>

      <div className="fields">
        <label className="field">
          {t(existing ? 'replaceImage' : 'chooseImage')}
          <input
            type="file"
            accept="image/*"
            onChange={(e) => {
              const chosen = e.target.files?.[0]
              if (!chosen) return
              setKind(guessKind(chosen))
              setFile(chosen)
              if (!form.name) set({ name: chosen.name.replace(/\.[^.]+$/, '') })
            }}
          />
        </label>
        {(!existing || file) && (
          <label className="field">
            {t('imageKind')}
            <select value={kind} onChange={(e) => setKind(e.target.value as ImageKind)}>
              <option value="chart">{t('kindChart')}</option>
              <option value="photo">{t('kindPhoto')}</option>
            </select>
          </label>
        )}
      </div>
      {existing && prepared && <p>{t('replaceHint')}</p>}
      {status === 'processing' && <p role="status">{t('processing')}</p>}
      {(status === 'failed' || failed) && <p className="error" role="alert">{t('imageFailed')}</p>}

      {image && bitmap && (
        <>
          <p className="muted">
            {t('storedSize', { size: formatSize(image.blob.size), width: image.width, height: image.height })}
          </p>
          <p>{t('cropHint')}</p>
          <GridAdjuster
            bitmap={bitmap}
            crop={form.crop}
            rows={gridValid ? rows : 0}
            stitches={gridValid ? stitches : 0}
            firstRowEdge={form.firstRowEdge}
            stitchNumberingSide={form.stitchNumberingSide}
            t={t}
            onChange={(crop) => set({ crop })}
            originalCrop={original.crop}
            changed={!sameCrop || (existing !== undefined && !sameCounts)}
            onReset={resetGrid}
          />

          <label className="field">
            {t('chartName')}
            <input value={form.name} maxLength={100} onChange={(e) => set({ name: e.target.value })} />
          </label>
          <div className="fields">
            {numberField('stitches', !gridValid)}
            {numberField('rows', !gridValid)}
          </div>
          {!gridValid && <p className="error" role="alert">{t('numberRange', { max: MAX_GRID })}</p>}

          <div className="fields">
            <label className="field">
              {t('firstRow')}
              <select value={form.firstRowEdge} onChange={(e) => set({ firstRowEdge: e.target.value as Chart['firstRowEdge'] })}>
                <option value="bottom">{t('bottom')}</option>
                <option value="top">{t('top')}</option>
              </select>
            </label>
            <label className="field">
              {t('firstStitch')}
              <select value={form.stitchNumberingSide} onChange={(e) => set({ stitchNumberingSide: e.target.value as Chart['stitchNumberingSide'] })}>
                <option value="right">{t('right')}</option>
                <option value="left">{t('left')}</option>
              </select>
            </label>
            <label className="field">
              {t('firstDirection')}
              <select value={form.firstRowDirection} onChange={(e) => set({ firstRowDirection: e.target.value as Chart['firstRowDirection'] })}>
                <option value="rtl">{t('rtl')}</option>
                <option value="ltr">{t('ltr')}</option>
              </select>
            </label>
          </div>
          <label className="check">
            <input type="checkbox" checked={form.alternating} onChange={(e) => set({ alternating: e.target.checked })} />
            {t('alternating')}
          </label>
          <div className="fields">
            {numberField('rowOffset', !offsetsValid)}
            {numberField('stitchOffset', !offsetsValid)}
          </div>
          {!offsetsValid && <p className="error" role="alert">{t('offsetRange')}</p>}

          <button className="primary" disabled={saving || status === 'processing' || !gridValid || !offsetsValid || !form.name.trim()}>{t('save')}</button>
        </>
      )}
    </form>
  )
}
