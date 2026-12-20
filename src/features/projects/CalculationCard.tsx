import type { ReactNode } from 'react'
import { paths } from '../../app/router'
import { deleteCalculation, duplicateCalculation, renameCalculation } from '../../db/repository'
import { MAX_CALCULATION_NAME, type SavedCalculation } from '../../domain/types'
import { useI18n } from '../../i18n'

/** Runs a change, and tells the user if it failed. */
export type Attempt = (action: () => Promise<unknown>) => Promise<void>

/** A saved calculation of any kind. Its result is up to the section. */
export function CalculationCard({ calculation: { id, name }, attempt, children }: { calculation: SavedCalculation; attempt: Attempt; children: ReactNode }) {
  const { t } = useI18n()
  const rename = () => {
    const next = prompt(t('calculationName'), name)?.trim().slice(0, MAX_CALCULATION_NAME)
    if (next && next !== name) void attempt(() => renameCalculation(id, next))
  }
  const remove = () => {
    if (confirm(t('confirmDeleteCalculation', { name }))) void attempt(() => deleteCalculation(id))
  }
  return (
    <article className="card calculation">
      <a href={paths.calculation(id)}>{name}</a>
      {children}
      <div className="bar">
        <a className="button" href={paths.calculation(id)}>{t('openChart')}</a>
        <button onClick={() => void attempt(() => duplicateCalculation(id, t('copyOf', { name })))}>{t('duplicate')}</button>
        <button onClick={rename}>{t('rename')}</button>
        <button className="danger" onClick={remove}>{t('delete')}</button>
      </div>
    </article>
  )
}
