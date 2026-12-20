import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import type { ImportConflict } from '../../db/transfer'
import { useI18n } from '../../i18n'

export type ConflictChoice = 'mine' | 'imported' | 'both'

interface Props {
  conflict: ImportConflict
  busy: boolean
  onChoose: (choice: ConflictChoice) => void
}

export function ConflictDialog({ conflict, busy, onChoose }: Props) {
  const { t, formatDate } = useI18n()
  const dialog = useRef<HTMLDialogElement>(null)
  const { local, localRows, importedRows, localCalculations, localMarks, importedMarks, localThreads, importedThreads, localCounters, bundle } = conflict
  const imported = bundle.project

  useEffect(() => {
    const element = dialog.current
    element?.showModal()
    return () => element?.close()
  }, [])

  const version = (title: string, updatedAt: number, rows: number, calculations: number, marks: number, threads: number, counters: number, newer: boolean) => (
    <div className="version">
      <strong>{title}{newer && <span className="badge">{t('newer')}</span>}</strong>
      <span>{t('lastChanged', { date: formatDate(updatedAt) })}</span>
      <span className="counts">
        <span>{t('rowsDone', { done: rows })}</span>
        <span>{t('markCount', { n: marks })}</span>
        {/* Only if there are any, as most projects have none. */}
        {localCounters + bundle.counters.length > 0 && <span>{t('counterCount', { n: counters })}</span>}
        {local.craft === 'embroidery' && <span>{t('threadCount', { n: threads })}</span>}
        <span>{t(local.craft === 'embroidery' ? 'allCalculationCount' : 'calculationCount', { n: calculations })}</span>
      </span>
    </div>
  )

  // Outside the page, so it does not pick up the styles of the place that opened it.
  return createPortal(
    <dialog
      ref={dialog}
      className="conflict"
      aria-labelledby="conflict-title"
      // Escape and the Android back gesture take the safe option.
      onCancel={(e) => {
        e.preventDefault()
        if (!busy) onChoose('mine')
      }}
    >
      <h2 id="conflict-title">{t('conflictTitle', { name: local.name })}</h2>
      {version(t('onDevice'), local.updatedAt, localRows, localCalculations, localMarks, localThreads, localCounters, local.updatedAt > imported.updatedAt)}
      {version(t('inBackup'), imported.updatedAt, importedRows, bundle.calculations.length, importedMarks, importedThreads, bundle.counters.length, imported.updatedAt > local.updatedAt)}
      {/* Also made by version 0.4.0, which does not know the counters that are there. It may be the newer one. */}
      {localCounters > 0 && bundle.counters.length === 0
        ? <p className="error" role="alert">{t('withoutCounters', { n: localCounters })}</p>
        : <p className="muted">{t('takeImportedHint')}</p>}
      <button disabled={busy} onClick={() => onChoose('mine')}>{t('keepMine')}</button>
      <button disabled={busy} onClick={() => onChoose('both')}>{t('keepBoth')}</button>
      <button className="danger" disabled={busy} onClick={() => onChoose('imported')}>{t('takeImported')}</button>
    </dialog>,
    document.body,
  )
}
