import { formulaAge } from '../../domain/calc/yarn'
import { useI18n } from '../../i18n'
import './calculators.css'

/** Says if a calculation was saved with other formulas than the ones of this app. */
export function FormulaNote({ version, current }: { version: number; current?: number }) {
  const { t } = useI18n()
  const age = formulaAge(version, current)
  if (age === 'current') return null
  return <p className="note">{t(age === 'older' ? 'formulasOlder' : 'formulasNewer')}</p>
}
