import { useEffect, useState } from 'react'
import { goTo, paths } from '../../app/router'
import type { CalculatorForm } from '../../domain/calc/form'
import { useI18n } from '../../i18n'
import { loadForm, loadFormBasis, saveForm } from '../../platform/calculatorForms'
import { Calculator } from './Calculator'
import { SaveDialog } from './SaveDialog'

/** Belongs to no project, and remembers its last inputs. If it was opened from a project, it suggests saving there. */
export function YarnCalculatorPage({ projectId }: { projectId?: string }) {
  const { t } = useI18n()
  const [form, setForm] = useState<CalculatorForm>(loadForm)
  const [saving, setSaving] = useState(false)
  const [basis, setBasis] = useState(loadFormBasis)
  useEffect(() => saveForm(form, basis), [form, basis])

  return (
    <>
      <Calculator
        form={form}
        setForm={setForm}
        basis={basis}
        setBasis={setBasis}
        clearable
        header={
          <div className="bar">
            <a className="button" href={projectId ? paths.project(projectId) : paths.calculators}>{t('back')}</a>
            <h1>{t('yarnCalculator')}</h1>
          </div>
        }
        actions={<button type="button" className="primary" onClick={() => setSaving(true)}>{t('saveToProject')}</button>}
      />
      {saving && (
        <SaveDialog
          title={t('saveToProject')}
          inputs={form}
          initialName={t('defaultCalculationName')}
          projectId={projectId}
          onClose={() => setSaving(false)}
          onSaved={(id) => goTo(paths.calculation(id))}
        />
      )}
    </>
  )
}
