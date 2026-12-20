import { useState } from 'react'
import { paths } from '../../app/router'
import { deleteCounter } from '../../db/repository'
import { findPart } from '../../domain/calc/parts'
import type { Counter, Progress, Project, SavedCalculation } from '../../domain/types'
import { useI18n } from '../../i18n'
import { CounterDialog } from '../counter/CounterDialog'
import { PartNote } from '../counter/PartNote'
import { clearHistory } from '../tracker/undo'
import type { Attempt } from './CalculationCard'

interface Props {
  project: Project
  counters: { counter: Counter; progress: Progress }[]
  calculations: SavedCalculation[]
  attempt: Attempt
}

/** The counters of a project, which count rows without a chart. */
export function CountersSection({ project, counters, calculations, attempt }: Props) {
  const { t } = useI18n()
  const [editing, setEditing] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  // Embroidery is not counted without a chart, but nothing that came with a backup may be hidden.
  const embroidery = project.craft === 'embroidery'
  if (embroidery && counters.length === 0) return null

  const edited = counters.find(({ counter }) => counter.id === editing)
  const remove = ({ id, name }: Counter) => {
    if (!confirm(t('confirmDeleteCounter', { name }))) return
    void attempt(async () => {
      await deleteCounter(id)
      clearHistory(id)
    })
  }
  return (
    <>
      <h2>{t('counters')}</h2>
      {counters.length === 0 && <p className="muted">{t('noCounters')}</p>}
      {counters.map(({ counter, progress }) => {
        const done = progress.completedRows.length
        const from = calculations.find((c) => c.id === counter.source?.calculationId)
        return (
          <article key={counter.id} className="card">
            <a href={paths.counter(counter.id)}>{counter.name}</a>
            <div>
              <p className="muted">{counter.rows === undefined ? t('rowsDone', { done }) : t('rowsProgress', { done, total: counter.rows })}</p>
              {counter.rows !== undefined && <progress value={Math.min(done, counter.rows)} max={counter.rows} aria-label={counter.name} />}
            </div>
            {from && <p className="muted origin">{t('counterFrom', { name: from.name })}</p>}
            {from && !from.kind && counter.source && <PartNote counter={counter} progress={progress} part={findPart(from.inputs, counter.source)} />}
            <div className="chart-actions">
              <a className="button primary" href={paths.counter(counter.id)}>{t('openChart')}</a>
              <button onClick={() => setEditing(counter.id)}>{t('editCounter')}</button>
            </div>
            <button className="danger quiet" onClick={() => remove(counter)}>{t('delete')}</button>
          </article>
        )
      })}
      {!embroidery && <button onClick={() => setAdding(true)}>{t('addCounter')}</button>}
      {adding && <CounterDialog projectId={project.id} onClose={() => setAdding(false)} />}
      {edited && <CounterDialog projectId={project.id} edited={edited} onClose={() => setEditing(null)} />}
    </>
  )
}
