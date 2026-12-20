import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { goTo, paths } from '../../app/router'
import { db } from '../../db/db'
import { createProject } from '../../db/repository'
import type { ChartState, CountedState } from '../../domain/progress/summary'
import type { Craft } from '../../domain/types'
import { useI18n, type Language, type MessageKey } from '../../i18n'
import { getAppInfo } from '../../platform/appInfo'
import { isPersisted, requestPersistence } from '../../platform/storage'
import { Frog } from '../../ui/Frog'
import { Icon } from '../../ui/Icon'
import { useNotify } from '../../ui/Notice'
import { BackupReminder } from '../backup/BackupReminder'
import { ImportButton } from '../backup/ImportButton'
import { CraftField } from './CraftField'
import { ProjectCard } from './ProjectCard'
import './projects.css'

async function loadProjects() {
  const projects = await db.projects.orderBy('updatedAt').reverse().toArray()
  const charts = await db.charts.toArray()
  const counters = await db.counters.toArray()
  const progress = new Map((await db.progress.toArray()).map((p) => [p.chartId, p]))
  return projects.map((project) => ({
    project,
    states: charts
      .filter((c) => c.projectId === project.id)
      .sort((a, b) => a.order - b.order)
      .flatMap((chart): ChartState[] => {
        const p = progress.get(chart.id)
        return p ? [{ chart, progress: p }] : []
      }),
    counters: counters
      .filter((c) => c.projectId === project.id)
      .sort((a, b) => a.order - b.order)
      .flatMap((counter): CountedState[] => {
        const p = progress.get(counter.id)
        return p ? [{ counter, progress: p }] : []
      }),
  }))
}

export function ProjectsPage() {
  const { t, language, setLanguage } = useI18n()
  const notify = useNotify()
  const projects = useLiveQuery(loadProjects)
  const [persisted, setPersisted] = useState<boolean | null>(null)
  const [name, setName] = useState('')
  const [craft, setCraft] = useState<Craft>('knitting')
  const nameInput = useRef<HTMLInputElement>(null)

  const checkStorage = () => void isPersisted().then(setPersisted)
  useEffect(checkStorage, [])

  const create = async (e: FormEvent) => {
    e.preventDefault()
    if (!name.trim()) return
    try {
      const project = await createProject(name.trim(), craft)
      // Not awaited: some browsers ask the user, and that must not block the app.
      void requestPersistence()
      goTo(paths.project(project.id))
    } catch {
      notify(t('saveFailed'))
    }
  }
  const count = (n: number) => t(`projectCount_${new Intl.PluralRules(language).select(n)}` as MessageKey, { n })

  return (
    <main>
      <header className="hero">
        <svg className="hero-rings" viewBox="0 0 440 440" aria-hidden="true">
          {[70, 120, 170, 218].map((r) => <circle key={r} cx="220" cy="220" r={r} />)}
        </svg>
        <div className="projects-inner">
          <div className="hero-top">
            <Frog size={44} />
            <h1>Ribbit Rows</h1>
            <select aria-label={t('language')} value={language} onChange={(e) => setLanguage(e.target.value as Language)}>
              <option value="uk">Українська</option>
              <option value="en">English</option>
            </select>
          </div>
          <div className="hero-main">
            <div>
              <h2>{t('projects')}</h2>
              <p>{projects && `${count(projects.length)} · `}{t('onlyHere')}</p>
            </div>
            <div className="hero-actions">
              <ImportButton onImported={checkStorage} />
              <button className="primary" onClick={() => nameInput.current?.focus()}><Icon name="plus" />{t('newProject')}</button>
              <a className="button outline" href={paths.fromPicture()}><Icon name="picture" />{t('createFromPicture')}</a>
              <a className="button outline" href={paths.calculators}><Icon name="calculator" />{t('calculators')}</a>
            </div>
          </div>
        </div>
      </header>

      <div className="projects-inner projects-body">
        <div className="reminders"><BackupReminder /></div>
        {projects?.length === 0 && <p className="card">{t('noProjects')}</p>}
        <div className="project-grid">
          {projects?.map(({ project, states, counters }) => <ProjectCard key={project.id} project={project} states={states} counters={counters} />)}

          <form className="new-project" onSubmit={create}>
            <h3>{t('newProject')}</h3>
            <label className="field">
              {t('projectName')}
              <input ref={nameInput} value={name} maxLength={100} placeholder={t('projectNameExample')} onChange={(e) => setName(e.target.value)} />
            </label>
            <CraftField value={craft} onChange={setCraft} />
            <button className="primary" disabled={!name.trim()}>{t('create')}</button>
          </form>
        </div>

        {projects && projects.length > 0 && persisted !== null && (
          <p className="storage"><Icon name={persisted ? 'shield' : 'clock'} size={18} />{t(persisted ? 'storageProtected' : 'storageUnprotected')}</p>
        )}
        {projects && <p className="app-version">{t('appVersion', { version: getAppInfo().version })}</p>}
      </div>
    </main>
  )
}
