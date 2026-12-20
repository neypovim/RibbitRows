import { useState, useSyncExternalStore } from 'react'

export const DOCKS = ['top', 'left', 'right', 'bottom'] as const
export type Dock = (typeof DOCKS)[number]
const SIZES = ['full', 'compact'] as const
type PanelSize = (typeof SIZES)[number]

const wide = matchMedia('(min-width: 600px)')
/** A phone on its side, as in the styles. There, a panel along the top or bottom leaves only a few rows of the chart. */
const landscape = matchMedia('(orientation: landscape) and (max-height: 560px)')

function useMedia(query: MediaQueryList): boolean {
  return useSyncExternalStore(
    (onChange) => {
      query.addEventListener('change', onChange)
      return () => query.removeEventListener('change', onChange)
    },
    () => query.matches,
  )
}

/** Whether this is a phone on its side. */
export const useTurned = () => useMedia(landscape)

/**
 * What the user chose for the panel, or null. Phones on their side have a choice of their own.
 * Belongs to this device, so it is kept out of the projects and their backups.
 */
function useChoice<T extends string>(name: string, options: readonly T[]): [T | null, (value: T) => void] {
  const read = (key: string) => {
    try {
      const saved = localStorage.getItem(key)
      return options.find((option) => option === saved) ?? null
    } catch {
      return null
    }
  }
  const key = useTurned() ? `${name}-landscape` : name
  const [chosen, setChosen] = useState<Record<string, T | null>>(() => Object.fromEntries([name, `${name}-landscape`].map((k) => [k, read(k)])))
  const choose = (value: T) => {
    setChosen({ ...chosen, [key]: value })
    try {
      localStorage.setItem(key, value)
    } catch {
      // Storage may be blocked. The panel still changes, but only until the page is closed.
    }
  }
  return [chosen[key] ?? null, choose]
}

/** Where the counter panel is. Until the user moves it, that depends on the screen. */
export function useDock(): [Dock, (dock: Dock) => void] {
  const [chosen, choose] = useChoice('tracker-dock', DOCKS)
  const isWide = useMedia(wide)
  const isTurned = useTurned()
  return [chosen ?? (isTurned || isWide ? 'left' : 'bottom'), choose]
}

/** Whether the panel is small, so that more of the chart can be seen. */
export function useCompact(): [boolean, (compact: boolean) => void] {
  const [chosen, choose] = useChoice<PanelSize>('tracker-size', SIZES)
  return [chosen === 'compact', (compact) => choose(compact ? 'compact' : 'full')]
}
