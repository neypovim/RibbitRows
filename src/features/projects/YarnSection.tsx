import { paths } from '../../app/router'
import { evaluate } from '../../domain/calc/form'
import type { Counter, Project, YarnCalculation } from '../../domain/types'
import { useI18n } from '../../i18n'
import { FormulaNote } from '../calculators/FormulaNote'
import { MissingList, PartialNote } from '../calculators/MissingList'
import { CalculationCard, type Attempt } from './CalculationCard'
import { PartsList } from './PartsList'

interface Props {
  project: Project
  calculations: YarnCalculation[]
  counters: Counter[]
  attempt: Attempt
}

/** The saved yarn calculations of a project. Their results are calculated anew, with the formulas of this app. */
export function YarnSection({ project, calculations, counters, attempt }: Props) {
  const { t } = useI18n()
  // Embroidery is not calculated here, but nothing that was saved may be hidden.
  if (project.craft === 'embroidery' && calculations.length === 0) return null

  return (
    <>
      <h2>{t('yarnSection')}</h2>
      {calculations.length === 0 && <p className="muted">{t('noCalculations')}</p>}
      {calculations.map((calculation) => (
        <CalculationCard key={calculation.id} calculation={calculation} attempt={attempt}>
          <Summary calculation={calculation} />
          <FormulaNote version={calculation.formulaVersion} />
          {project.craft === 'knitting' && <PartsList calculation={calculation} counters={counters} attempt={attempt} />}
        </CalculationCard>
      ))}
      <a className="button" href={paths.projectYarn(project.id)}>{t('calculateYarn')}</a>
    </>
  )
}

function Summary({ calculation }: { calculation: YarnCalculation }) {
  const { t, language } = useI18n()
  const evaluation = evaluate(calculation.inputs)
  const { result, partial, swatchUsed } = evaluation
  if (!result)
    return (
      <div>
        <p>{t('stillMissing')}</p>
        <MissingList form={calculation.inputs} evaluation={evaluation} />
      </div>
    )
  const { minimum, enough } = result
  // One number if both ends are the same, as they are with a swatch.
  const range = (from: number, to: number) => {
    const ends = [from, to].map((n) => Math.round(n).toLocaleString(language))
    return ends[0] === ends[1] ? ends[0]! : ends.join('–')
  }
  return (
    <>
      {partial && <PartialNote form={calculation.inputs} evaluation={evaluation} />}
      <p><strong className={swatchUsed ? 'measured' : 'rough'}>{t(swatchUsed ? 'fromSwatch' : 'roughEstimate')}</strong></p>
      <p>
        <strong>{t('skeins', { n: range(minimum.skeins, enough.skeins) })}</strong>
        {` · ${t('metersValue', { n: range(minimum.meters, enough.meters) })} · ${t('gramsValue', { n: range(minimum.grams, enough.grams) })}`}
      </p>
    </>
  )
}
