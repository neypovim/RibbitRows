import { useLiveQuery } from 'dexie-react-hooks'
import { paths } from '../../app/router'
import { db } from '../../db/db'
import { snoozeReminder } from '../../db/repository'
import { needsBackup } from '../../domain/transfer/reminder'
import { useI18n } from '../../i18n'

export function BackupReminder() {
  const { t } = useI18n()
  const due = useLiveQuery(async () => {
    const states = new Map((await db.localState.toArray()).map((s) => [s.projectId, s]))
    const now = Date.now()
    return (await db.projects.toArray()).filter((p) => {
      const state = states.get(p.id)
      return state !== undefined && needsBackup(p, state, now)
    })
  })

  return due?.map((project) => (
    <section key={project.id} className="card" role="status">
      <p>{t('reminder', { name: project.name })}</p>
      <div className="bar">
        <a className="button" href={paths.project(project.id)}>{t('backup')}</a>
        <button onClick={() => void snoozeReminder(project.id)}>{t('remindLater')}</button>
      </div>
    </section>
  ))
}
