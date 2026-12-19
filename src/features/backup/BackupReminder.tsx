import { useLiveQuery } from 'dexie-react-hooks'
import { paths } from '../../app/router'
import { db } from '../../db/db'
import { snoozeReminder } from '../../db/repository'
import { needsBackup } from '../../domain/transfer/reminder'
import { useI18n } from '../../i18n'
import { Icon } from '../../ui/Icon'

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
    <section key={project.id} className="reminder" role="status">
      <Icon name="clock" size={26} />
      <p><strong>{t('reminder', { name: project.name })}</strong> {t('reminderHint')}</p>
      <div>
        <a className="button" href={paths.project(project.id)}>{t('exportProject')}</a>
        <button onClick={() => void snoozeReminder(project.id)}>{t('remindLater')}</button>
      </div>
    </section>
  ))
}
