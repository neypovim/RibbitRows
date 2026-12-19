import { useState, useSyncExternalStore } from 'react'

export const DOCKS = ['top', 'left', 'right', 'bottom'] as const
export type Dock = (typeof DOCKS)[number]

/** Belongs to this device, so it is kept out of the projects and their backups. */
const STORAGE_KEY = 'tracker-dock'
const wide = matchMedia('(min-width: 600px)')

function readDock(): Dock | null {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    return DOCKS.find((dock) => dock === saved) ?? null
  } catch {
    return null
  }
}

const subscribe = (onChange: () => void) => {
  wide.addEventListener('change', onChange)
  return () => wide.removeEventListener('change', onChange)
}

/** Where the counter panel is. Until the user moves it, that depends on the width of the screen. */
export function useDock(): [Dock, (dock: Dock) => void] {
  const isWide = useSyncExternalStore(subscribe, () => wide.matches)
  const [chosen, setChosen] = useState(readDock)
  const choose = (dock: Dock) => {
    setChosen(dock)
    try {
      localStorage.setItem(STORAGE_KEY, dock)
    } catch {
      // Storage may be blocked. The panel still moves, but only until the page is closed.
    }
  }
  return [chosen ?? (isWide ? 'left' : 'bottom'), choose]
}
