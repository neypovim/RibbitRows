/** Saves one version at a time. Changes made meanwhile are saved together afterwards. */
export function createSaver(write: () => Promise<void>, onError: () => void, onSaving: (saving: boolean) => void) {
  let waiting = false
  let running: Promise<void> | null = null
  const run = async () => {
    onSaving(true)
    while (waiting) {
      waiting = false
      try {
        await write()
      } catch {
        onError()
      }
    }
    running = null
    onSaving(false)
  }
  return {
    request: () => {
      waiting = true
      running ??= run()
    },
    /** Resolves when nothing is left to save. */
    idle: () => running ?? Promise.resolve(),
  }
}
