import { useState, type FormEvent } from 'react'
import { goTo, paths } from '../../app/router'
import { updateCellsLayout, type CellsLayout } from '../../db/repository'
import type { CellsChart, Craft } from '../../domain/types'
import { useI18n } from '../../i18n'
import { useNotify } from '../../ui/Notice'
import { DirectionFields, NumberField, parseWhole } from './LayoutFields'

/** Grid settings of a chart made of cells. There is no image to fit, and the size of the grid is fixed. */
export function CellsSettings({ chart, craft }: { chart: CellsChart; craft: Craft }) {
  const { forCraft } = useI18n()
  const t = forCraft(craft)
  const notify = useNotify()
  const [form, setForm] = useState<Omit<CellsLayout, 'rowOffset' | 'stitchOffset'>>(() => {
    const { name, firstRowEdge, stitchNumberingSide, firstRowDirection, alternating } = chart
    return { name, firstRowEdge, stitchNumberingSide, firstRowDirection, alternating }
  })
  const [offsets, setOffsets] = useState({ row: String(chart.rowOffset), stitch: String(chart.stitchOffset) })
  const [saving, setSaving] = useState(false)
  const rowOffset = parseWhole(offsets.row)
  const stitchOffset = parseWhole(offsets.stitch)
  const valid = !Number.isNaN(rowOffset) && !Number.isNaN(stitchOffset)

  const save = async (e: FormEvent) => {
    e.preventDefault()
    if (!valid || !form.name.trim()) return
    setSaving(true)
    try {
      await updateCellsLayout(chart.id, { ...form, name: form.name.trim(), rowOffset, stitchOffset })
      goTo(paths.chart(chart.id))
    } catch {
      setSaving(false)
      notify(t('saveFailed'))
    }
  }

  return (
    <form className="page" onSubmit={save}>
      <div className="bar">
        <a className="button" href={paths.project(chart.projectId)}>{t('back')}</a>
        <h1>{t('editGrid')}</h1>
      </div>
      <p className="muted">{t('gridSize', { stitches: chart.stitches, rows: chart.rows })}</p>
      <label className="field">
        {t('chartName')}
        <input value={form.name} maxLength={100} onChange={(e) => setForm({ ...form, name: e.target.value })} />
      </label>
      <DirectionFields t={t} value={form} onChange={(changes) => setForm((f) => ({ ...f, ...changes }))} />
      <div className="fields">
        <NumberField negative label={t('rowOffset')} value={offsets.row} invalid={!valid} onChange={(row) => setOffsets({ ...offsets, row })} />
        <NumberField negative label={t('stitchOffset')} value={offsets.stitch} invalid={!valid} onChange={(stitch) => setOffsets({ ...offsets, stitch })} />
      </div>
      {!valid && <p className="error" role="alert">{t('offsetRange')}</p>}
      <button className="primary" disabled={saving || !valid || !form.name.trim()}>{t('save')}</button>
    </form>
  )
}
