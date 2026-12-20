import { useState } from 'react'
import { useI18n } from '../i18n'
import { installUpdate } from '../platform/update'
import { Frog } from '../ui/Frog'

/** Instead of every page, once a newer version of the app has upgraded the database. */
export function OutdatedPage() {
  const { t } = useI18n()
  const [state, setState] = useState<'idle' | 'busy' | 'failed'>('idle')
  const update = async () => {
    setState('busy')
    if (!(await installUpdate())) setState('failed')
  }
  return (
    <main className="page outdated">
      <Frog size={72} />
      <div role="alert">
        <h1>{t('outdatedTitle')}</h1>
        <p>{t('outdatedHint')}</p>
      </div>
      <button className="primary" disabled={state === 'busy'} onClick={() => void update()}>{t('outdatedUpdate')}</button>
      {state === 'failed' && <p className="error" role="alert">{t('outdatedFailed')}</p>}
    </main>
  )
}
