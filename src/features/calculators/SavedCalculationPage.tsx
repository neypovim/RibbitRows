import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useState } from 'react'
import { goTo, paths } from '../../app/router'
import { db } from '../../db/db'
import { updateCalculation } from '../../db/repository'
import { sameInputs, swatchBasis } from '../../domain/calc/form'
import { formulaAge } from '../../domain/calc/yarn'
import type { Project, YarnCalculation } from '../../domain/types'
import { useI18n } from '../../i18n'
import { loadDraft, loadDraftBasis, removeDrafts, saveDraft } from '../../platform/calculatorForms'
import { useNotify } from '../../ui/Notice'
import { Calculator } from './Calculator'
import { FormulaNote } from './FormulaNote'
import { SaveDialog } from './SaveDialog'
import { SavedCrossStitch } from './SavedCrossStitch'

export function SavedCalculationPage({ id }: { id: string }) {
  const { t } = useI18n()
  const data = useLiveQuery(async () => {
    const calculation = await db.calculations.get(id)
    const project = calculation && (await db.projects.get(calculation.projectId))
    return calculation && project ? { calculation, project } : null
  }, [id])
  if (data === undefined) return <p className="page">{t('loading')}</p>
  if (data === null) return <p className="page">{t('notFound')} <a href={paths.home}>{t('projects')}</a></p>
  const { calculation, project } = data
  return calculation.kind ? <SavedCrossStitch calculation={calculation} project={project} /> : <Editor calculation={calculation} project={project} />
}

function Editor({ calculation, project }: { calculation: YarnCalculation; project: Project }) {
  const { t } = useI18n()
  const notify = useNotify()
  const { id, inputs, formulaVersion } = calculation
  const [draft] = useState(() => loadDraft(id, inputs.pieces))
  const [form, setForm] = useState(draft ?? inputs)
  const [basis, setBasis] = useState(() => (draft ? loadDraftBasis(id) : swatchBasis(inputs)))
  const [restored, setRestored] = useState(draft !== null)
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState(false)
  const [copying, setCopying] = useState(false)
  const changed = !sameInputs(form, inputs)

  // Saved in another window. Without changes of our own, there is nothing to keep.
  const [known, setKnown] = useState(inputs)
  if (!sameInputs(known, inputs)) {
    setKnown(inputs)
    if (sameInputs(form, known)) {
      setForm(inputs)
      setBasis(swatchBasis(inputs))
    }
  }

  // Only when something is typed: the draft must not come back after it was removed together with the calculation.
  useEffect(() => {
    if (changed) saveDraft(id, form, basis)
    else removeDrafts([id])
  }, [form, basis])

  const save = async () => {
    setBusy(true)
    try {
      await updateCalculation(id, form)
      setRestored(false)
      setSaved(true)
    } catch {
      notify(t('saveFailed'))
    } finally {
      setBusy(false)
    }
  }
  const discard = () => {
    if (!confirm(t('confirmDiscard'))) return
    setForm(inputs)
    setBasis(swatchBasis(inputs))
    setRestored(false)
  }
  const discardButton = <button type="button" className="danger" disabled={busy} onClick={discard}>{t('discardChanges')}</button>

  return (
    <>
      <Calculator
        form={form}
        setForm={setForm}
        basis={basis}
        setBasis={setBasis}
        header={
          <>
            <div className="bar">
              <a className="button" href={paths.project(project.id)}>{t('back')}</a>
              <h1>{calculation.name}</h1>
            </div>
            <p className="muted project-name">{t('inProject', { name: project.name })}</p>
            <FormulaNote version={formulaVersion} />
            {restored && changed && (
              <div className="note">
                <p>{t('draftRestored')}</p>
                {discardButton}
              </div>
            )}
          </>
        }
        actions={
          <>
            {/* Saving an older calculation again brings it up to date, even if nothing was typed. */}
            <button type="button" className="primary" disabled={busy || !(changed || formulaAge(formulaVersion) === 'older')} onClick={() => void save()}>{t('save')}</button>
            <button type="button" disabled={busy} onClick={() => setCopying(true)}>{t('saveAsCopy')}</button>
            {changed && discardButton}
            {/* Not a message at the top: that would cover the way back. */}
            <p role="status">{saved && !changed && t('calculationSaved')}</p>
          </>
        }
      />
      {copying && (
        <SaveDialog
          title={t('saveAsCopy')}
          inputs={form}
          initialName={t('copyOf', { name: calculation.name })}
          projectId={project.id}
          onClose={() => setCopying(false)}
          onSaved={(copyId) => {
            // The changes are in the copy now, and the original stays as it was saved.
            removeDrafts([id])
            goTo(paths.calculation(copyId))
          }}
        />
      )}
    </>
  )
}
