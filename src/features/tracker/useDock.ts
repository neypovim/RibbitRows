import { useState, useSyncExternalStore } from 'react'

export const DOCKS = ['top', 'left', 'right', 'bottom'] as const
export type Dock = (typeof DOCKS)[number]

/** Belong to this device, so they are kept out of the projects and their backups. */
const STORAGE_KEY = 'tracker-dock'
const LANDSCAPE_KEY = 'tracker-dock-landscape'
const wide = matchMedia('(min-width: 600px)')
/** A phone on its side, as in the styles. There, a panel along the top or bottom leaves only a few rows of the chart. */
const landscape = matchMedia('(orientation: landscape) and (max-height: 560px)')

function read(key: string): Dock | null {
  try {
    const saved = localStorage.getItem(key)
    return DOCKS.find((dock) => dock === saved) ?? null
  } catch {
    return null
  }
}

function useMedia(query: MediaQueryList): boolean {
  return useSyncExternalStore(
    (onChange) => {
      query.addEventListener('change', onChange)
      return () => query.removeEventListener('change', onChange)
    },
    () => query.matches,
  )
}

/** Where the counter panel is. Phones on their side have a choice of their own. Until the user moves the panel, it depends on the screen. */
export function useDock(): [Dock, (dock: Dock) => void] {
  const isWide = useMedia(wide)
  const key = useMedia(landscape) ? LANDSCAPE_KEY : STORAGE_KEY
  const [chosen, setChosen] = useState(() => ({ [STORAGE_KEY]: read(STORAGE_KEY), [LANDSCAPE_KEY]: read(LANDSCAPE_KEY) }))
  const choose = (dock: Dock) => {
    setChosen({ ...chosen, [key]: dock })
    try {
      localStorage.setItem(key, dock)
    } catch {
      // Storage may be blocked. The panel still moves, but only until the page is closed.
    }
  }
  return [chosen[key] ?? (key === LANDSCAPE_KEY || isWide ? 'left' : 'bottom'), choose]
}
