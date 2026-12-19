import { useEffect, useRef } from 'react'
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
  const { local, localRows, importedRows, bundle } = conflict
  const imported = bundle.project

  useEffect(() => {
    const element = dialog.current
    element?.showModal()
    return () => element?.close()
  }, [])

  const version = (title: string, updatedAt: number, rows: number, newer: boolean) => (
    <div className="version">
      <strong>{title}{newer && <span className="badge">{t('newer')}</span>}</strong>
      <span>{t('lastChanged', { date: formatDate(updatedAt) })}</span>
      <span>{t('rowsDone', { done: rows })}</span>
    </div>
  )

  return (
    <dialog
      ref={dialog}
      aria-labelledby="conflict-title"
      // Escape and the Android back gesture take the safe option.
      onCancel={(e) => {
        e.preventDefault()
        if (!busy) onChoose('mine')
      }}
    >
      <h2 id="conflict-title">{t('conflictTitle', { name: local.name })}</h2>
      {version(t('onDevice'), local.updatedAt, localRows, local.updatedAt > imported.updatedAt)}
      {version(t('inBackup'), imported.updatedAt, importedRows, imported.updatedAt > local.updatedAt)}
      <button disabled={busy} onClick={() => onChoose('mine')}>{t('keepMine')}</button>
      <button disabled={busy} onClick={() => onChoose('both')}>{t('keepBoth')}</button>
      <button className="danger" disabled={busy} onClick={() => onChoose('imported')}>{t('takeImported')}</button>
      <p className="muted">{t('takeImportedHint')}</p>
    </dialog>
  )
}
