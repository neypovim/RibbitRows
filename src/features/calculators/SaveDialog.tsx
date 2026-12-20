import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { createPortal } from 'react-dom'
import { db } from '../../db/db'
import { addCalculation, createProjectWithCalculation } from '../../db/repository'
import type { CalculatorForm } from '../../domain/calc/form'
import { MAX_CALCULATION_NAME, type Craft } from '../../domain/types'
import { useI18n } from '../../i18n'
import { requestPersistence } from '../../platform/storage'
import { useNotify } from '../../ui/Notice'
import { CraftField } from '../projects/CraftField'
import { SelectField } from './fields'

/** Not the id of any project. */
const NEW = 'new'

interface Props {
  title: string
  inputs: CalculatorForm
  initialName: string
  /** The project to suggest. Otherwise it is the one that was changed last. */
  projectId?: string
  onClose: () => void
  onSaved: (calculationId: string) => void
}

export function SaveDialog({ title, inputs, initialName, projectId, onClose, onSaved }: Props) {
  const { t } = useI18n()
  const notify = useNotify()
  const dialog = useRef<HTMLDialogElement>(null)
  const projects = useLiveQuery(() => db.projects.orderBy('updatedAt').reverse().toArray())
  const [name, setName] = useState(initialName.slice(0, MAX_CALCULATION_NAME))
  const [chosen, setChosen] = useState(projectId)
  const [projectName, setProjectName] = useState('')
  const [craft, setCraft] = useState<Craft>('knitting')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const element = dialog.current
    element?.showModal()
    return () => element?.close()
  }, [])

  const target = chosen === NEW || projects?.some((p) => p.id === chosen) ? chosen! : (projects?.[0]?.id ?? NEW)
  const ready = projects !== undefined && name.trim() !== '' && (target !== NEW || projectName.trim() !== '')

  const save = async (e: FormEvent) => {
    e.preventDefault()
    if (!ready || busy) return
    setBusy(true)
    try {
      const id = target === NEW
        ? await createProjectWithCalculation(projectName.trim(), craft, name, inputs)
        : await addCalculation(target, name, inputs)
      // Not awaited: some browsers ask the user, and that must not block the app.
      if (target === NEW) void requestPersistence()
      notify(t('calculationSaved'))
      onSaved(id)
    } catch {
      setBusy(false)
      notify(t('saveFailed'))
    }
  }

  return createPortal(
    <dialog
      ref={dialog}
      aria-labelledby="save-title"
      onCancel={(e) => {
        e.preventDefault()
        if (!busy) onClose()
      }}
    >
      <form className="save-form" onSubmit={save}>
        <h2 id="save-title">{title}</h2>
        <label className="field">
          {t('calculationName')}
          <input value={name} maxLength={MAX_CALCULATION_NAME} onChange={(e) => setName(e.target.value)} />
        </label>
        {projects && (
          <SelectField
            label={t('project')}
            value={target}
            onChange={setChosen}
            options={[...projects.map((p) => ({ value: p.id, label: p.name })), { value: NEW, label: t('newProject') }]}
          />
        )}
        {projects && target === NEW && (
          <>
            <label className="field">
              {t('projectName')}
              <input value={projectName} maxLength={100} placeholder={t('projectNameExample')} onChange={(e) => setProjectName(e.target.value)} />
            </label>
            <CraftField value={craft} onChange={setCraft} />
          </>
        )}
        <button className="primary" disabled={!ready || busy}>{t('save')}</button>
        <button type="button" disabled={busy} onClick={onClose}>{t('cancel')}</button>
      </form>
    </dialog>,
    document.body,
  )
}
