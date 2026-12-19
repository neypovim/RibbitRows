import { useSyncExternalStore } from 'react'

/** Hash routes need no server rewrites, so they work on GitHub Pages and offline. */
export const paths = {
  home: '#/',
  project: (id: string) => `#/project/${id}`,
  newChart: (projectId: string) => `#/project/${projectId}/new-chart`,
  chart: (id: string) => `#/chart/${id}`,
  grid: (chartId: string) => `#/chart/${chartId}/grid`,
}

export function goTo(path: string): void {
  location.hash = path
}

function subscribe(onChange: () => void) {
  addEventListener('hashchange', onChange)
  return () => removeEventListener('hashchange', onChange)
}

export function useRoute(): string[] {
  return useSyncExternalStore(subscribe, () => location.hash).split('/').slice(1).filter(Boolean)
}
