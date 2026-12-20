/** Long enough to download the app on a slow connection. */
const TIMEOUT = 60_000

/** Switches to the newest version of the app and reloads the page. Returns false if there is none, or it cannot be loaded. */
export async function installUpdate(): Promise<boolean> {
  try {
    const registration = await navigator.serviceWorker?.getRegistration()
    // Nothing is cached, so loading the page again is enough.
    if (!registration) {
      location.reload()
      return true
    }
    if (!registration.waiting) await registration.update()
    const worker = registration.installing ?? registration.waiting
    if (!worker) return false
    return await new Promise<boolean>((resolve) => {
      const timer = setTimeout(() => resolve(false), TIMEOUT)
      const done = (updated: boolean) => {
        clearTimeout(timer)
        resolve(updated)
      }
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        done(true)
        location.reload()
      }, { once: true })
      const activate = () => {
        if (worker.state === 'installed') worker.postMessage({ type: 'SKIP_WAITING' })
        else if (worker.state === 'redundant') done(false)
      }
      worker.addEventListener('statechange', activate)
      activate()
    })
  } catch {
    return false
  }
}
