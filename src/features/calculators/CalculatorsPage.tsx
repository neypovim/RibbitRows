import { paths } from '../../app/router'
import { useI18n } from '../../i18n'

export function CalculatorsPage() {
  const { t } = useI18n()
  return (
    <main className="page">
      <div className="bar">
        <a className="button" href={paths.home}>{t('back')}</a>
        <h1>{t('calculators')}</h1>
      </div>
      <article className="card">
        <a href={paths.yarnCalculator}>{t('yarnCalculator')}</a>
        <p>{t('yarnCalculatorHint')}</p>
        <a className="button" href={paths.yarnCalculator}>{t('openChart')}</a>
      </article>
      <article className="card">
        <h2>{t('crossStitch')}</h2>
        <p>{t('crossStitchHint')}</p>
        <a className="button" href={paths.home}>{t('projects')}</a>
      </article>
    </main>
  )
}
