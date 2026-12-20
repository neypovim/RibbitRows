import { useId } from 'react'
import { paths } from '../../app/router'
import { counterState } from '../../domain/progress/counter'
import { nextStitch } from '../../domain/progress/progress'
import { summarize, type ChartState, type CountedState } from '../../domain/progress/summary'
import type { Project } from '../../domain/types'
import { useI18n } from '../../i18n'
import { Icon } from '../../ui/Icon'
import { ProgressLine } from '../../ui/ProgressLine'
import { ChartPicture } from './ChartPicture'
import { yarnOf } from './yarn'

/** Rows of V-shaped stitches. */
function KnitTexture() {
  const id = useId()
  return (
    <svg className="knit" width="100%" height="100%" aria-hidden="true">
      <defs>
        <pattern id={id} width="14" height="10" patternUnits="userSpaceOnUse">
          <path d="M2.5 2L7 7.500 11.500 2" />
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill={`url(#${id})`} />
    </svg>
  )
}

/** Where to go on in a counter. Always with its name: no picture shows what it is for. */
function CounterPosition({ counter, progress }: CountedState) {
  const { t } = useI18n()
  const { row, rows, stitches } = counterState(counter, progress)
  return (
    <p>
      {`${counter.name}: `}
      <strong>{rows === undefined ? t('markRow', { row }) : t('cardRow', { row, total: rows })}</strong>
      {stitches && ` · ${t('cardStitch', { stitch: stitches.next })}`}
    </p>
  )
}

interface Props {
  project: Project
  states: ChartState[]
  counters: CountedState[]
}

export function ProjectCard({ project, states, counters }: Props) {
  const { t: plain, forCraft, formatDate } = useI18n()
  const t = forCraft(project.craft)
  const { fraction, percent, finished, current } = summarize(states, counters)
  const count = states.length + counters.length

  return (
    <article className={`project-card yarn-${yarnOf(project.id)}`}>
      <div className="project-yarn">
        {states[0] ? <ChartPicture {...states[0]} dimmed={!finished} fallback={<KnitTexture />} /> : <KnitTexture />}
        <span className="chip">{plain(project.craft)}</span>
        {percent !== null && (
          <span className="percent">{finished ? <Icon name="check" size={28} /> : `${percent}%`}</span>
        )}
      </div>
      <div className="project-body">
        <h3><a href={paths.project(project.id)}>{project.name}</a></h3>
        {fraction !== null && <ProgressLine fraction={fraction} label={project.name} />}
        <div>
          {count === 0 && <p>{t('noCharts')}</p>}
          {finished && <p><strong>{t('chartFinished')}</strong></p>}
          {current && 'counter' in current && <CounterPosition {...current} />}
          {current && 'chart' in current && (
            <p>
              {count > 1 && `${current.chart.name}: `}
              <strong>{t('cardRow', { row: current.progress.currentRow, total: current.chart.rows })}</strong>
              {' · '}
              {t('cardStitch', { stitch: nextStitch(current.progress, current.chart) })}
            </p>
          )}
          <p className="muted">{t('updatedOn', { date: formatDate(project.updatedAt) })}</p>
        </div>
      </div>
    </article>
  )
}
