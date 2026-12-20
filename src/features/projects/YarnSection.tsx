import { paths } from '../../app/router'
import { deleteCalculation, duplicateCalculation, renameCalculation } from '../../db/repository'
import { evaluate } from '../../domain/calc/form'
import { MAX_CALCULATION_NAME, type Project, type SavedCalculation } from '../../domain/types'
import { useI18n } from '../../i18n'
import { FormulaNote } from '../calculators/FormulaNote'
import { MissingList, PartialNote } from '../calculators/MissingList'

interface Props {
  project: Project
  calculations: SavedCalculation[]
  /** Runs a change, and tells the user if it failed. */
  attempt: (action: () => Promise<unknown>) => Promise<void>
}

/** The saved yarn calculations of a project. Their results are calculated anew, with the formulas of this app. */
export function YarnSection({ project, calculations, attempt }: Props) {
  const { t } = useI18n()
  // Embroidery is not calculated here, but nothing that was saved may be hidden.
  if (project.craft === 'embroidery' && calculations.length === 0) return null

  const rename = ({ id, name }: SavedCalculation) => {
    const next = prompt(t('calculationName'), name)?.trim().slice(0, MAX_CALCULATION_NAME)
    if (next && next !== name) void attempt(() => renameCalculation(id, next))
  }
  const remove = ({ id, name }: SavedCalculation) => {
    if (confirm(t('confirmDeleteCalculation', { name }))) void attempt(() => deleteCalculation(id))
  }

  return (
    <>
      <h2>{t('yarnSection')}</h2>
      {calculations.length === 0 && <p className="muted">{t('noCalculations')}</p>}
      {calculations.map((calculation) => (
        <article key={calculation.id} className="card calculation">
          <a href={paths.calculation(calculation.id)}>{calculation.name}</a>
          <Summary calculation={calculation} />
          <FormulaNote version={calculation.formulaVersion} />
          <div className="bar">
            <a className="button" href={paths.calculation(calculation.id)}>{t('openChart')}</a>
            <button onClick={() => void attempt(() => duplicateCalculation(calculation.id, t('copyOf', { name: calculation.name })))}>{t('duplicate')}</button>
            <button onClick={() => rename(calculation)}>{t('rename')}</button>
            <button className="danger" onClick={() => remove(calculation)}>{t('delete')}</button>
          </div>
        </article>
      ))}
      <a className="button" href={paths.projectYarn(project.id)}>{t('calculateYarn')}</a>
    </>
  )
}

function Summary({ calculation }: { calculation: SavedCalculation }) {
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
