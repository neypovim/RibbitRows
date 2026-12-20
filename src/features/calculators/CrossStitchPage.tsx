import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useState } from 'react'
import { paths } from '../../app/router'
import { db } from '../../db/db'
import { countLines } from '../../domain/calc/crossStitch'
import type { Chart, ChartCells } from '../../domain/types'
import { useI18n } from '../../i18n'
import { loadCrossStitchForm, saveCrossStitchForm } from '../../platform/crossStitchForm'
import { ThreadLinesDialog } from '../threads/ThreadLinesDialog'
import { CrossStitchCalculator } from './CrossStitchCalculator'

/** Estimates the thread for one embroidery chart, from the crosses that it has now. */
export function CrossStitchPage({ chartId }: { chartId: string }) {
  const { t } = useI18n()
  const data = useLiveQuery(async () => {
    const chart = await db.charts.get(chartId)
    const project = chart && (await db.projects.get(chart.projectId))
    return chart && project?.craft === 'embroidery' ? { chart, cells: await db.cells.get(chartId) } : null
  }, [chartId])
  if (data === undefined) return <p className="page">{t('loading')}</p>
  if (data === null) return <p className="page">{t('notFound')} <a href={paths.home}>{t('projects')}</a></p>
  return <Page {...data} />
}

function Page({ chart, cells }: { chart: Chart; cells?: ChartCells }) {
  const { t } = useI18n()
  const [form, setForm] = useState(loadCrossStitchForm)
  const [typing, setTyping] = useState(false)
  useEffect(() => saveCrossStitchForm(form), [form])
  const lines = countLines(chart, cells)
  const typeThreads = chart.source === 'image' && <button type="button" onClick={() => setTyping(true)}>{t('threads')}</button>

  return (
    <>
      <CrossStitchCalculator
        form={form}
        setForm={setForm}
        lines={lines}
        header={
          <>
            <div className="bar">
              <a className="button" href={paths.project(chart.projectId)}>{t('back')}</a>
              <h1>{t('crossStitch')}</h1>
            </div>
            <p className="muted project-name">{t('forChart', { name: chart.name })}</p>
          </>
        }
        actions={lines.length > 0 && typeThreads}
        empty={chart.source === 'image' ? <><p>{t('noThreadLines')}</p>{typeThreads}</> : <p>{t('noCrosses')}</p>}
      />
      {typing && chart.source === 'image' && <ThreadLinesDialog chart={chart} onClose={() => setTyping(false)} />}
    </>
  )
}
