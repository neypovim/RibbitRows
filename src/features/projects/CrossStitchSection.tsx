import { CROSS_STITCH_VERSION, evaluateCrossStitch, sameLines } from '../../domain/calc/crossStitch'
import type { CrossStitchCalculation } from '../../domain/types'
import { useI18n } from '../../i18n'
import { FormulaNote } from '../calculators/FormulaNote'
import { useChartLines } from '../calculators/useChartLines'
import { CalculationCard, type Attempt } from './CalculationCard'

/** The saved thread calculations of a project. New ones are started from a chart. */
export function CrossStitchSection({ calculations, attempt }: { calculations: CrossStitchCalculation[]; attempt: Attempt }) {
  const { t } = useI18n()
  if (calculations.length === 0) return null
  return (
    <>
      <h2>{t('savedThreadSection')}</h2>
      {calculations.map((calculation) => (
        <CalculationCard key={calculation.id} calculation={calculation} attempt={attempt}>
          <Summary calculation={calculation} />
          <FormulaNote version={calculation.formulaVersion} current={CROSS_STITCH_VERSION} />
        </CalculationCard>
      ))}
    </>
  )
}

function Summary({ calculation }: { calculation: CrossStitchCalculation }) {
  const { t, language } = useI18n()
  const current = useChartLines(calculation)
  const { threads, total } = evaluateCrossStitch(calculation.inputs, calculation.lines)
  const number = (n: number) => n.toLocaleString(language)
  return (
    <>
      {threads ? (
        <>
          <p><strong className="rough">{t('roughEstimate')}</strong></p>
          <p>
            <strong>{t('skeins', { n: number(total.upper) })}</strong>
            {` · ${t('threadsAndCrosses', { threads: threads.length, crosses: number(threads.reduce((sum, x) => sum + x.crosses, 0)) })}`}
          </p>
        </>
      ) : <p>{t('checkField')}</p>}
      {current && !sameLines(current, calculation.lines) && <p className="note">{t('countsChanged')}</p>}
    </>
  )
}
