import { useRegisterSW } from 'virtual:pwa-register/react'

/** Asks before switching to a new version, so an update never interrupts a row. */
export function UpdatePrompt() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW()

  if (!needRefresh) return null
  return (
    <div className="toast" role="alert">
      <span>A new version is available.</span>
      <button className="primary" onClick={() => void updateServiceWorker()}>Update</button>
      <button onClick={() => setNeedRefresh(false)}>Later</button>
    </div>
  )
}
