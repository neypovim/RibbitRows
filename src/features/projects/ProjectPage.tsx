import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { goTo, paths } from '../../app/router'
import { db } from '../../db/db'
import { deleteChart, deleteProject, renameProject } from '../../db/repository'
import type { Chart } from '../../domain/types'
import { useI18n } from '../../i18n'
import { useNotify } from '../../ui/Notice'
import { ExportPanel } from '../backup/ExportPanel'
import { ThreadLinesDialog } from '../threads/ThreadLinesDialog'
import { CountersSection } from './CountersSection'
import { CrossStitchSection } from './CrossStitchSection'
import { YarnSection } from './YarnSection'
import './projects.css'

export function ProjectPage({ projectId }: { projectId: string }) {
  const { t } = useI18n()
  const notify = useNotify()
  const [threadsOf, setThreadsOf] = useState<string | null>(null)
  const data = useLiveQuery(async () => {
    const project = await db.projects.get(projectId)
    if (!project) return null
    const charts = await db.charts.where('projectId').equals(projectId).sortBy('order')
    const progress = await db.progress.bulkGet(charts.map((c) => c.id))
    const calculations = await db.calculations.where('projectId').equals(projectId).sortBy('order')
    const counters = await db.counters.where('projectId').equals(projectId).sortBy('order')
    const counted = await db.progress.bulkGet(counters.map((c) => c.id))
    return { project, calculations, counters: counters.flatMap((counter, i) => (counted[i] ? [{ counter, progress: counted[i] }] : [])), charts: charts.map((chart, i) => ({ chart, done: progress[i]?.completedRows.length ?? 0 })) }
  }, [projectId])

  if (data === undefined) return <p className="page">{t('loading')}</p>
  if (data === null) return <p className="page">{t('notFound')} <a href={paths.home}>{t('projects')}</a></p>
  const { project, charts, counters, calculations } = data
  const open = charts.find(({ chart }) => chart.id === threadsOf)?.chart

  const attempt = async (action: () => Promise<unknown>) => {
    try {
      await action()
    } catch {
      notify(t('saveFailed'))
    }
  }
  const rename = () => {
    const name = prompt(t('projectName'), project.name)?.trim()
    if (name && name !== project.name) void attempt(() => renameProject(project.id, name.slice(0, 100)))
  }
  const removeProject = () => {
    if (!confirm(t('confirmDeleteProject', { name: project.name }))) return
    void attempt(async () => {
      await deleteProject(project.id)
      goTo(paths.home)
    })
  }
  const removeChart = (chart: Chart) => {
    if (confirm(t('confirmDeleteChart', { name: chart.name }))) void attempt(() => deleteChart(chart.id))
  }

  return (
    <main className="page">
      <div className="bar">
        <a className="button" href={paths.home}>{t('back')}</a>
        <h1>{project.name}</h1>
      </div>

      <h2>{t('charts')}</h2>
      {charts.length === 0 && counters.length === 0 && <p className="muted">{t('noCharts')}</p>}
      {charts.map(({ chart, done }) => (
        <article key={chart.id} className="card">
          <a href={paths.chart(chart.id)}>{chart.name}</a>
          <div>
            <p className="muted">{t('rowsProgress', { done, total: chart.rows })}</p>
            <progress value={done} max={chart.rows} aria-label={chart.name} />
          </div>
          <div className="chart-actions">
            <a className="button primary" href={paths.chart(chart.id)}>{t('openChart')}</a>
            {chart.source === 'cells' && <a className="button" href={paths.cells(chart.id)}>{t('editCells')}</a>}
            <a className="button" href={paths.grid(chart.id)}>{t('editGrid')}</a>
            {/* Charts made of cells have their threads in the cell editor. */}
            {project.craft === 'embroidery' && chart.source === 'image' && <button onClick={() => setThreadsOf(chart.id)}>{t('threads')}</button>}
            {project.craft === 'embroidery' && <a className="button" href={paths.thread(chart.id)}>{t('calculateThread')}</a>}
          </div>
          <button className="danger quiet" onClick={() => removeChart(chart)}>{t('delete')}</button>
        </article>
      ))}
      <div className="fields">
        <a className="button" href={paths.newChart(project.id)}>{t('addChart')}</a>
        <a className="button" href={paths.fromPicture(project.id)}>{t('createFromPicture')}</a>
      </div>

      <CountersSection project={project} counters={counters} calculations={calculations} attempt={attempt} />
      <YarnSection project={project} calculations={calculations.filter((c) => !c.kind)} counters={counters.map((c) => c.counter)} attempt={attempt} />
      <CrossStitchSection calculations={calculations.filter((c) => c.kind === 'cross-stitch')} attempt={attempt} />

      <ExportPanel project={project} />
      <div className="bar">
        <button onClick={rename}>{t('rename')}</button>
        <button className="danger" onClick={removeProject}>{t('delete')}</button>
      </div>
      {open?.source === 'image' && <ThreadLinesDialog chart={open} onClose={() => setThreadsOf(null)} />}
    </main>
  )
}
