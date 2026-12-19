import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useState, type FormEvent } from 'react'
import { goTo, paths } from '../../app/router'
import { db } from '../../db/db'
import { createProject } from '../../db/repository'
import type { Craft } from '../../domain/types'
import { useI18n, type Language } from '../../i18n'
import { isPersisted, requestPersistence } from '../../platform/storage'
import { useNotify } from '../../ui/Notice'
import { BackupReminder } from '../backup/BackupReminder'
import { ImportButton } from '../backup/ImportButton'

export function ProjectsPage() {
  const { t, language, setLanguage, formatDate } = useI18n()
  const notify = useNotify()
  const projects = useLiveQuery(() => db.projects.orderBy('updatedAt').reverse().toArray())
  const [persisted, setPersisted] = useState<boolean | null>(null)
  const [name, setName] = useState('')
  const [craft, setCraft] = useState<Craft>('knitting')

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

  return (
    <main className="page">
      <div className="bar">
        <h1>Ribbit Rows</h1>
        <select aria-label={t('language')} value={language} onChange={(e) => setLanguage(e.target.value as Language)}>
          <option value="uk">Українська</option>
          <option value="en">English</option>
        </select>
      </div>
      <BackupReminder />

      <h2>{t('projects')}</h2>
      {projects?.length === 0 && <p className="muted">{t('noProjects')}</p>}
      {projects?.map((p) => (
        <article key={p.id} className="card">
          <a href={paths.project(p.id)}>{p.name}</a>
          <p className="muted">{t(p.craft)} · {formatDate(p.updatedAt)}</p>
        </article>
      ))}

      <form className="card" onSubmit={create}>
        <h2>{t('newProject')}</h2>
        <div className="fields">
          <label className="field">
            {t('projectName')}
            <input value={name} maxLength={100} onChange={(e) => setName(e.target.value)} />
          </label>
          <label className="field">
            {t('craft')}
            <select value={craft} onChange={(e) => setCraft(e.target.value as Craft)}>
              <option value="knitting">{t('knitting')}</option>
              <option value="embroidery">{t('embroidery')}</option>
            </select>
          </label>
        </div>
        <button className="primary" disabled={!name.trim()}>{t('create')}</button>
      </form>

      <ImportButton onImported={checkStorage} />
      {projects && projects.length > 0 && persisted !== null && (
        <p className="muted">{t(persisted ? 'storageProtected' : 'storageUnprotected')}</p>
      )}
    </main>
  )
}
