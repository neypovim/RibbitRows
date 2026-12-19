import { useRegisterSW } from 'virtual:pwa-register/react'
import { useI18n } from '../i18n'

/** Asks before switching to a new version, so an update never interrupts a row. */
export function UpdatePrompt() {
  const { t } = useI18n()
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW()

  if (!needRefresh) return null
  return (
    <div className="toast" role="alert">
      <span>{t('updateAvailable')}</span>
      <button className="primary" onClick={() => void updateServiceWorker()}>{t('updateNow')}</button>
      <button onClick={() => setNeedRefresh(false)}>{t('later')}</button>
    </div>
  )
}
