import { useState } from 'react'
import { paths } from '../../app/router'
import { updateCrossStitch } from '../../db/repository'
import { CROSS_STITCH_VERSION, sameForm, sameLines } from '../../domain/calc/crossStitch'
import { formulaAge } from '../../domain/calc/yarn'
import type { CrossStitchCalculation, Project } from '../../domain/types'
import { useI18n } from '../../i18n'
import { useNotify } from '../../ui/Notice'
import { CrossStitchCalculator } from './CrossStitchCalculator'
import { FormulaNote } from './FormulaNote'
import { useChartLines } from './useChartLines'

/** A saved thread calculation. It keeps its own crosses, and says if the chart has others now. */
export function SavedCrossStitch({ calculation, project }: { calculation: CrossStitchCalculation; project: Project }) {
  const { t } = useI18n()
  const notify = useNotify()
  const { id, inputs, lines: savedLines, formulaVersion } = calculation
  const [form, setForm] = useState(inputs)
  const [lines, setLines] = useState(savedLines)
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState(false)
  const current = useChartLines(calculation)
  const changed = !sameForm(form, inputs) || !sameLines(lines, savedLines)

  // Saved in another window. Without changes of our own, there is nothing to keep.
  const [known, setKnown] = useState({ inputs, lines: savedLines })
  if (!sameForm(known.inputs, inputs) || !sameLines(known.lines, savedLines)) {
    setKnown({ inputs, lines: savedLines })
    if (sameForm(form, known.inputs) && sameLines(lines, known.lines)) {
      setForm(inputs)
      setLines(savedLines)
    }
  }

  const save = async () => {
    setBusy(true)
    try {
      await updateCrossStitch(id, { inputs: form, lines })
      setSaved(true)
    } catch {
      notify(t('saveFailed'))
    } finally {
      setBusy(false)
    }
  }
  const discard = () => {
    setForm(inputs)
    setLines(savedLines)
  }

  return (
    <CrossStitchCalculator
      form={form}
      setForm={setForm}
      lines={lines}
      header={
        <>
          <div className="bar">
            <a className="button" href={paths.project(project.id)}>{t('back')}</a>
            <h1>{calculation.name}</h1>
          </div>
          <p className="muted project-name">{t('crossStitch')}. {t('inEmbroideryProject', { name: project.name })}</p>
          <FormulaNote version={formulaVersion} current={CROSS_STITCH_VERSION} />
          {current === null && <p className="muted">{t('chartGone')}</p>}
          {current && !sameLines(current, lines) && (
            <div className="note">
              <p role="status">{t('countsChanged')}</p>
              <button type="button" onClick={() => setLines(current)}>{t('takeNewCounts')}</button>
            </div>
          )}
        </>
      }
      empty={<p>{t('noCrosses')}</p>}
      actions={
        <>
          {/* Saving an older calculation again brings it up to date, even if nothing was typed. */}
          <button type="button" className="primary" disabled={busy || !(changed || formulaAge(formulaVersion, CROSS_STITCH_VERSION) === 'older')} onClick={() => void save()}>{t('save')}</button>
          {changed && <button type="button" className="danger" disabled={busy} onClick={discard}>{t('discardChanges')}</button>}
          <p role="status">{changed ? t('unsavedChanges') : saved && t('calculationSaved')}</p>
        </>
      }
    />
  )
}
